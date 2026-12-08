/* Fond animé WebGL : bruit fractal à déformation de domaine (domain warping),
   réactif à la souris et au défilement. Rendu en demi-résolution pour rester léger. */

const VERT = `
attribute vec2 p;
void main(){ gl_Position = vec4(p, 0.0, 1.0); }
`;

const FRAG = `
precision mediump float;
uniform vec2  u_res;
uniform float u_time;
uniform vec2  u_mouse;
uniform float u_scroll;

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 4; i++){ v += a * noise(p); p = r * p * 2.02; a *= 0.5; }
  return v;
}

void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / u_res.y;
  vec2 m  = (u_mouse - 0.5 * u_res) / u_res.y;
  float t = u_time * 0.03;

  vec2 p = uv * 1.1 + vec2(0.0, u_scroll * 0.5);
  vec2 q = vec2(fbm(p + t), fbm(p - t + vec2(5.2, 1.3)));
  float f = fbm(p + 2.2 * q + vec2(t * 0.6, -t * 0.4));

  // Papier crème, éclairé par des taches de lumière chaude.
  vec3 cream   = vec3(0.969, 0.945, 0.910);
  vec3 peach   = vec3(0.976, 0.800, 0.659);
  vec3 apricot = vec3(0.965, 0.718, 0.478);
  vec3 rose    = vec3(0.925, 0.690, 0.655);
  vec3 sage    = vec3(0.780, 0.835, 0.745);

  float k = 1.0 - 0.55 * clamp(u_scroll, 0.0, 1.0);
  vec3 col = cream;
  col = mix(col, peach,   smoothstep(0.42, 0.78, f) * 0.55 * k);
  col = mix(col, rose,    smoothstep(0.45, 0.85, q.x) * 0.30 * k);
  col = mix(col, apricot, smoothstep(0.55, 0.90, q.y * f * 1.6) * 0.40 * k);
  col = mix(col, sage,    smoothstep(0.62, 0.92, 1.0 - q.y) * 0.18 * k);

  // Lumière douce qui suit le curseur.
  col += vec3(0.06, 0.035, 0.0) * exp(-length(uv - m) * 2.6) * k;

  // Grain de papier.
  col -= (hash(gl_FragCoord.xy) - 0.5) * 0.035;
  gl_FragColor = vec4(col, 1.0);
}
`;

export function initShader(canvas, { reducedMotion = false } = {}) {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) { canvas.classList.add('no-webgl'); return; }

  const compile = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram();
  try {
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
  } catch (e) { console.warn('[shader]', e); canvas.classList.add('no-webgl'); return; }
  gl.linkProgram(prog);
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const U = {
    res: gl.getUniformLocation(prog, 'u_res'),
    time: gl.getUniformLocation(prog, 'u_time'),
    mouse: gl.getUniformLocation(prog, 'u_mouse'),
    scroll: gl.getUniformLocation(prog, 'u_scroll'),
  };

  // Résolution de rendu : 0.5 par défaut (le bruit est flou, la différence est invisible),
  // abaissée automatiquement si la machine peine à tenir la cadence.
  let SCALE = 0.5;
  let w = 0, h = 0;
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  let scroll = 0;

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.25); // le bruit est flou : inutile de suivre un écran Retina
    w = Math.max(1, Math.floor(innerWidth * dpr * SCALE));
    h = Math.max(1, Math.floor(innerHeight * dpr * SCALE));
    canvas.width = w; canvas.height = h;
    gl.viewport(0, 0, w, h);
    if (!mouse.tx) { mouse.tx = mouse.x = w * 0.7; mouse.ty = mouse.y = h * 0.6; }
  };
  resize();
  addEventListener('resize', resize);
  addEventListener('pointermove', (e) => {
    mouse.tx = (e.clientX / innerWidth) * w;
    mouse.ty = (1 - e.clientY / innerHeight) * h;
  }, { passive: true });
  const onScroll = () => { scroll = Math.min(1, scrollY / (innerHeight * 1.2)); };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const t0 = performance.now();
  let raf = 0;
  let prev = 0, samples = 0, acc = 0;
  const body = document.body;
  const frame = (now) => {
    // Une surcouche (chat, modale, visionneuse) recouvre la page : inutile de
    // redessiner le fond, et cela libère le GPU pour les flous d'arrière-plan.
    if (body.classList.contains('chat-open') || body.classList.contains('no-scroll')) {
      prev = 0;
      raf = requestAnimationFrame(frame);
      return;
    }
    if (prev) {
      acc += now - prev; samples++;
      if (samples === 40) {
        if (acc / samples > 26 && SCALE > 0.26) { SCALE = SCALE > 0.4 ? 0.35 : 0.25; resize(); }
        samples = 0; acc = 0;
      }
    }
    prev = now;
    mouse.x += (mouse.tx - mouse.x) * 0.05;
    mouse.y += (mouse.ty - mouse.y) * 0.05;
    gl.uniform2f(U.res, w, h);
    gl.uniform1f(U.time, (now - t0) / 1000 + 40);
    gl.uniform2f(U.mouse, mouse.x, mouse.y);
    gl.uniform1f(U.scroll, scroll);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!reducedMotion) raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(raf);
    if (!document.hidden) raf = requestAnimationFrame(frame);
  });
  if (reducedMotion) addEventListener('scroll', () => requestAnimationFrame(frame), { passive: true });
}
