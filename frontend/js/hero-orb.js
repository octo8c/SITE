/* Sphère neuronale du hero : ~240 neurones sur une sphère déformée, reliés à
   leurs plus proches voisins, en rotation. Des influx parcourent les synapses
   de proche en proche ; les neurones proches du curseur s'activent. */

const TAU = Math.PI * 2;

export function initHeroOrb(canvas, { reducedMotion = false } = {}) {
  const ctx = canvas.getContext('2d');
  const N = 240, K = 3;
  const pts = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < N; i++) {
    const y = 1 - ((i + 0.5) / N) * 2, r = Math.sqrt(1 - y * y), th = i * golden;
    let x = Math.cos(th) * r, z = Math.sin(th) * r;
    // Déformation organique de la surface.
    const d = 1 + 0.09 * Math.sin(x * 4.1 + y * 2.3) * Math.cos(z * 3.7 - y * 1.9) + (Math.random() - 0.5) * 0.06;
    pts.push({ x: x * d, y: y * d, z: z * d, nb: [], act: 0, sx: 0, sy: 0, sz: 0, s: 1 });
  }
  // k plus proches voisins → arêtes uniques.
  const edges = [];
  const seen = new Set();
  pts.forEach((p, i) => {
    const ds = pts.map((q, j) => [j, (p.x - q.x) ** 2 + (p.y - q.y) ** 2 + (p.z - q.z) ** 2]).filter(([j]) => j !== i).sort((a, b) => a[1] - b[1]).slice(0, K);
    ds.forEach(([j]) => {
      const key = i < j ? i + ':' + j : j + ':' + i;
      if (seen.has(key)) return;
      seen.add(key);
      edges.push([i, j]);
      p.nb.push(j); pts[j].nb.push(i);
    });
  });

  // Quelques neurones « hub » plus gros.
  for (let i = 0; i < 14; i++) pts[(Math.random() * N) | 0].hub = true;

  let w = 0, h = 0, dpr = 1, R = 0, cx = 0, cy = 0;
  let rotY = 0.6, rotX = -0.25, tRotX = -0.25, tRotY = 0;
  const mouse = { x: -1e4, y: -1e4, nx: 0, ny: 0 };
  let pulses = [];
  let running = false, raf = 0, last = 0, lastSpawn = 0;

  const resize = () => {
    const r = canvas.getBoundingClientRect();
    w = r.width; h = r.height;
    dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    R = Math.min(w, h) * 0.34;
    cx = w * 0.52; cy = h * 0.5;
  };
  new ResizeObserver(resize).observe(canvas);
  resize();

  addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top;
    mouse.nx = e.clientX / innerWidth - 0.5; mouse.ny = e.clientY / innerHeight - 0.5;
  }, { passive: true });

  const color = (p, a) => {
    // Dégradé terracotta → ambre → rose argile selon la hauteur.
    const t = (p.y + 1) / 2;
    const c = t < 0.5
      ? [217 + (233 - 217) * t * 2, 96 + (155 - 96) * t * 2, 59 + (52 - 59) * t * 2]
      : [233 + (229 - 233) * (t - 0.5) * 2, 155 + (143 - 155) * (t - 0.5) * 2, 52 + (123 - 52) * (t - 0.5) * 2];
    return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  };

  const spawn = (from) => {
    const p = pts[from];
    if (!p.nb.length || pulses.length > 70) return;
    pulses.push({ a: from, b: p.nb[(Math.random() * p.nb.length) | 0], t: 0, v: 0.03 + Math.random() * 0.03, life: 5 + ((Math.random() * 6) | 0) });
  };

  function frame(now) {
    const dt = Math.min(2.5, (now - last) / 16.667 || 1);
    last = now;
    if (!reducedMotion) tRotY += 0.0018 * dt;
    rotY += (tRotY + mouse.nx * 0.6 - rotY) * 0.04 * dt;
    rotX += (tRotX + mouse.ny * 0.4 - rotX) * 0.04 * dt;
    const t = now / 1000;

    const cY = Math.cos(rotY), sY = Math.sin(rotY), cX = Math.cos(rotX), sX = Math.sin(rotX);
    const F = 3.2;
    const breathe = 1 + Math.sin(t * 0.8) * 0.015;
    for (const p of pts) {
      const x1 = p.x * cY + p.z * sY, z1 = -p.x * sY + p.z * cY;
      const y1 = p.y * cX - z1 * sX, z2 = p.y * sX + z1 * cX;
      const s = F / (F + z2);
      p.sx = cx + x1 * R * s * breathe; p.sy = cy + y1 * R * s * breathe; p.sz = z2; p.s = s;
      const md = Math.hypot(p.sx - mouse.x, p.sy - mouse.y);
      if (md < 90) p.act = Math.max(p.act, (1 - md / 90) * 0.9);
      p.act *= Math.pow(0.95, dt);
    }

    if (now - lastSpawn > (reducedMotion ? 600 : 120)) { lastSpawn = now; spawn((Math.random() * N) | 0); }
    const keep = [];
    for (const q of pulses) {
      q.t += q.v * dt;
      if (q.t >= 1) {
        pts[q.b].act = Math.min(1, pts[q.b].act + 0.7);
        if (--q.life > 0) {
          const nb = pts[q.b].nb.filter((n) => n !== q.a);
          if (nb.length) { q.a = q.b; q.b = nb[(Math.random() * nb.length) | 0]; q.t = 0; keep.push(q); }
        }
      } else keep.push(q);
    }
    pulses = keep;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Halo central
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.5);
    g.addColorStop(0, 'rgba(250,200,150,0.45)');
    g.addColorStop(0.55, 'rgba(245,190,160,0.15)');
    g.addColorStop(1, 'rgba(255,250,243,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Anneaux orbitaux
    ctx.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      const rr = R * (1.28 + i * 0.16), tilt = 0.28 + i * 0.12, rot = -0.4 + i * 0.5 + t * 0.05 * (i % 2 ? -1 : 1);
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(rot);
      ctx.strokeStyle = `rgba(170,90,55,${0.2 - i * 0.045})`;
      ctx.setLineDash(i === 1 ? [2, 7] : []);
      ctx.beginPath(); ctx.ellipse(0, 0, rr, rr * tilt, 0, 0, TAU); ctx.stroke();
      const a = t * (0.4 + i * 0.15) + i * 2;
      ctx.fillStyle = i === 0 ? 'rgba(42,110,94,.9)' : 'rgba(217,96,59,.85)';
      ctx.beginPath(); ctx.arc(Math.cos(a) * rr, Math.sin(a) * rr * tilt, 2.2, 0, TAU); ctx.fill();
      ctx.restore();
    }
    ctx.setLineDash([]);

    // Synapses, regroupées par niveau d'opacité pour limiter les appels de rendu
    const buckets = Array.from({ length: 6 }, () => []);
    for (const [i, j] of edges) {
      const a = pts[i], b = pts[j];
      const depth = ((a.sz + b.sz) / 2 + 1) / 2; // 0 devant, 1 derrière
      const lvl = Math.max(0, Math.min(5, Math.floor((1 - depth) * 5.5 + Math.max(a.act, b.act) * 2)));
      buckets[lvl].push(a, b);
    }
    buckets.forEach((list, lvl) => {
      if (!list.length) return;
      ctx.strokeStyle = `rgba(160,85,50,${0.05 + lvl * 0.05})`;
      ctx.lineWidth = 0.6 + lvl * 0.12;
      ctx.beginPath();
      for (let k = 0; k < list.length; k += 2) { ctx.moveTo(list[k].sx, list[k].sy); ctx.lineTo(list[k + 1].sx, list[k + 1].sy); }
      ctx.stroke();
    });

    // Influx
    for (const q of pulses) {
      const a = pts[q.a], b = pts[q.b];
      const x = a.sx + (b.sx - a.sx) * q.t, y = a.sy + (b.sy - a.sy) * q.t;
      const front = Math.max(0, Math.min(1, 1 - ((a.sz + b.sz) / 2 + 1) / 2));
      const rg = ctx.createRadialGradient(x, y, 0, x, y, 7);
      rg.addColorStop(0, `rgba(190,80,45,${0.5 + front * 0.5})`);
      rg.addColorStop(0.3, color(b, 0.5 * (0.4 + front)));
      rg.addColorStop(1, 'rgba(255,250,243,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(x - 7, y - 7, 14, 14);
    }

    // Neurones
    for (const p of pts) {
      const front = Math.max(0, Math.min(1, 1 - (p.sz + 1) / 2));
      const r = (p.hub ? 2.6 : 1.3) * p.s * (1 + p.act * 1.2);
      const a = 0.25 + front * 0.6 + p.act * 0.4;
      if (p.act > 0.08 || p.hub) {
        const gr = r * (p.hub ? 6 : 7);
        const rg = ctx.createRadialGradient(p.sx, p.sy, 0, p.sx, p.sy, gr);
        rg.addColorStop(0, color(p, Math.min(1, 0.25 + p.act) * (0.3 + front * 0.7)));
        rg.addColorStop(1, 'rgba(255,250,243,0)');
        ctx.fillStyle = rg;
        ctx.fillRect(p.sx - gr, p.sy - gr, gr * 2, gr * 2);
      }
      ctx.fillStyle = color(p, Math.min(1, a));
      ctx.beginPath(); ctx.arc(p.sx, p.sy, r, 0, TAU); ctx.fill();
    }
    if (running) raf = requestAnimationFrame(frame);
  }

  const start = () => { if (running) return; running = true; last = performance.now(); raf = requestAnimationFrame(frame); };
  const stop = () => { running = false; cancelAnimationFrame(raf); };
  let visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible && !document.hidden ? start() : stop(); }).observe(canvas);
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : visible && start()));
  if (reducedMotion) { last = performance.now(); frame(last); }
}
