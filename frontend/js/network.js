/* ==========================================================================
   RÉSEAU DE NEURONES INTERACTIF
   --------------------------------------------------------------------------
   Moteur de rendu Canvas 2D, sans dépendance :
   - graphe construit depuis les projets (domaines → technologies → projets)
   - projection 3D perspective, rotation à la souris avec inertie
   - deux dispositions : « couches » (perceptron) et « synapses » (simulation
     de forces 3D), transitions par ressorts avec décalage en cascade
   - signaux : propagation avant aléatoire, passe complète (« forward pass »),
     rétropropagation vers les compétences au survol d'un projet
   - halos additifs pré-rendus (sprites) pour un coût de rendu minimal
   ========================================================================== */

// Palette chaude : terracotta (entrées), ambre (couche cachée), sauge (sorties).
const COL = {
  domain: [217, 96, 59],
  tech: [233, 155, 52],
  project: [42, 110, 94],
  back: [229, 143, 123],
};
const INK = [42, 31, 26];
const PAPER = '255,250,243';
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;

function makeSprite(c) {
  const s = document.createElement('canvas');
  s.width = s.height = 128;
  const g = s.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, rgba(c, 0.6));
  grd.addColorStop(0.25, rgba(c, 0.3));
  grd.addColorStop(0.6, rgba(c, 0.07));
  grd.addColorStop(1, rgba(c, 0));
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  return s;
}

export class NeuralNetwork {
  constructor(canvas, { projects, domains, tooltip, hud, onOpen, onFocus } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.tooltip = tooltip;
    this.hud = hud;
    this.onOpen = onOpen || (() => {});
    this.onFocus = onFocus || (() => {});
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.sprites = { domain: makeSprite(COL.domain), tech: makeSprite(COL.tech), project: makeSprite(COL.project), back: makeSprite(COL.back) };

    this.mode = 'layers';
    this.modeT = 0;
    this.rotY = 0; this.rotX = 0; this.velY = 0; this.velX = 0;
    this.mouse = { x: 0, y: 0, nx: 0, ny: 0, inside: false };
    this.drag = null;
    this.hover = null;       // nœud survolé (souris)
    this.extHover = null;    // nœud survolé depuis l'extérieur (cartes)
    this.focus = null;       // nœud verrouillé (clic sur techno / domaine)
    this.pulses = [];
    this.epoch = 0;
    this.time = 0;
    this.lastAmbient = 0;
    this.lastBackprop = 0;
    this.activity = new Array(48).fill(0);
    this.booted = false;
    this.running = false;

    this.build(projects, domains);
    this.initSim();

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(canvas.parentElement);
    this.resize();
    if (this.w < 720) this.mode = 'organic', (this.modeT = 1);

    this.visObs = new IntersectionObserver(([e]) => {
      this.visible = e.isIntersecting;
      if (this.visible && !this.booted) this.boot();
      this.visible ? this.start() : this.stop();
    }, { threshold: 0.05 });
    this.visObs.observe(canvas);
    document.addEventListener('visibilitychange', () => (document.hidden ? this.stop() : this.visible && this.start()));

    this.bindPointer();
  }

  /* ------------------------------------------------------------------ graphe */
  build(projects, domains) {
    this.nodes = []; this.edges = []; this.map = new Map();
    const add = (n) => {
      Object.assign(n, { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ox: 0, oy: 0, oz: 0, ovx: 0, ovy: 0, ovz: 0,
        act: 0, emph: 0, hov: 0, out: [], in: [], phase: Math.random() * TAU, wait: 0, sx: 0, sy: 0, ps: 1, depth: 0 });
      this.nodes.push(n); this.map.set(n.id, n); return n;
    };

    const D = Object.keys(domains)
      .filter((k) => projects.some((p) => p.domains.includes(k)))
      .map((k) => add({ id: 'd:' + k, key: k, type: 'domain', layer: 0, label: domains[k].short, full: domains[k].label, r: 9 }));

    const freq = new Map();
    projects.forEach((p) => p.stack.forEach((t) => freq.set(t, (freq.get(t) || 0) + 1)));
    const T = [...freq.keys()].map((t) => add({ id: 't:' + t, key: t, type: 'tech', layer: 1, label: t, full: t, freq: freq.get(t), r: 3.6 + Math.min(4, freq.get(t)) * 1.15 }));

    const P = projects.map((p) => add({ id: 'p:' + p.id, key: p.id, type: 'project', layer: 2, label: p.title, full: p.title, data: p, r: 10.5 }));

    const link = (a, b, w) => { const e = { a, b, w, act: 0 }; this.edges.push(e); a.out.push(e); b.in.push(e); return e; };
    const dt = new Map();
    projects.forEach((p) => p.domains.forEach((d) => p.stack.forEach((t) => { const k = d + '|' + t; dt.set(k, (dt.get(k) || 0) + 1); })));
    dt.forEach((w, k) => { const [d, t] = k.split('|'); link(this.map.get('d:' + d), this.map.get('t:' + t), w); });
    projects.forEach((p) => p.stack.forEach((t) => link(this.map.get('t:' + t), this.map.get('p:' + p.id), 1)));

    // Ordonnancement barycentrique : limite les croisements d'arêtes entre couches.
    const norm = (arr) => arr.forEach((n, i) => (n.ord = arr.length > 1 ? i / (arr.length - 1) : 0.5));
    const mean = (xs) => (xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : 0.5);
    norm(D);
    P.forEach((p) => (p.ord = mean(p.data.domains.map((d) => this.map.get('d:' + d).ord))));
    for (let it = 0; it < 6; it++) {
      T.forEach((t) => (t.ord = mean([...t.out.map((e) => e.b.ord), ...t.in.map((e) => e.a.ord)])));
      T.sort((a, b) => a.ord - b.ord); norm(T);
      P.forEach((p) => (p.ord = mean(p.in.map((e) => e.a.ord))));
      P.sort((a, b) => a.ord - b.ord); norm(P);
    }
    this.layers = [D, T, P];
    this.maxW = Math.max(...this.edges.map((e) => e.w));
  }

  related(node) {
    const set = new Set([node]);
    if (!node) return set;
    if (node.type === 'project') {
      node.in.forEach((e) => set.add(e.a));
      node.data.domains.forEach((d) => set.add(this.map.get('d:' + d)));
    } else if (node.type === 'tech') {
      node.out.forEach((e) => set.add(e.b));
      node.in.forEach((e) => set.add(e.a));
    } else {
      node.out.forEach((e) => { set.add(e.b); e.b.out.forEach((e2) => { if (e2.b.data.domains.includes(node.key)) set.add(e2.b); }); });
    }
    return set;
  }

  /* ---------------------------------------------------------- dispositions */
  layoutLayers() {
    const W = this.w, H = this.h, narrow = W < 720;
    // Sur petit écran : colonnes resserrées et marge pour les boutons (haut) et la légende (bas).
    const colX = narrow ? [-W * 0.3, -W * 0.02, W * 0.27] : [-W * 0.33, -W * 0.02, W * 0.2];
    const maxSpan = narrow ? H - 190 : H * 0.8;
    const offsetY = narrow ? 6 : 0;
    const maxSpacing = [120, 38, 76];
    this.layers.forEach((list, L) => {
      const n = list.length;
      const span = Math.min(maxSpan, (n - 1) * maxSpacing[L]);
      list.forEach((node, i) => {
        const dense = L === 1 && n > 12;
        node.lx = colX[L] + (dense ? (i % 2 ? 22 : -22) : 0);
        node.ly = (n > 1 ? -span / 2 + (span * i) / (n - 1) : 0) + offsetY;
        node.lz = L === 1 ? (i % 2 ? 36 : -36) : (L - 1) * 20;
        node.side = dense ? (i % 2 ? 'right' : 'left') : 'below';
      });
    });
  }

  initSim() {
    // Positions initiales sur des sphères de Fibonacci concentriques.
    const R = { domain: 0.2, tech: 0.62, project: 1 };
    this.layers.forEach((list) => {
      const n = list.length, golden = Math.PI * (3 - Math.sqrt(5));
      list.forEach((node, i) => {
        const y = 1 - ((i + 0.5) / n) * 2, r = Math.sqrt(1 - y * y), th = i * golden + node.layer;
        const rad = R[node.type];
        node.ox = Math.cos(th) * r * rad; node.oy = y * rad; node.oz = Math.sin(th) * r * rad;
      });
    });
    for (let i = 0; i < 260; i++) this.simStep();
  }

  simStep() {
    const N = this.nodes, R = { domain: 0.2, tech: 0.62, project: 1 };
    for (const n of N) { n.fx = 0; n.fy = 0; n.fz = 0; }
    for (let i = 0; i < N.length; i++) {
      const a = N[i];
      for (let j = i + 1; j < N.length; j++) {
        const b = N[j];
        const dx = a.ox - b.ox, dy = a.oy - b.oy, dz = a.oz - b.oz;
        const d2 = dx * dx + dy * dy + dz * dz + 0.004;
        const f = 0.0016 / d2, d = Math.sqrt(d2);
        a.fx += (dx / d) * f; a.fy += (dy / d) * f; a.fz += (dz / d) * f;
        b.fx -= (dx / d) * f; b.fy -= (dy / d) * f; b.fz -= (dz / d) * f;
      }
    }
    for (const e of this.edges) {
      const a = e.a, b = e.b;
      const dx = b.ox - a.ox, dy = b.oy - a.oy, dz = b.oz - a.oz;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-6;
      const f = (d - 0.5) * 0.012;
      a.fx += (dx / d) * f; a.fy += (dy / d) * f; a.fz += (dz / d) * f;
      b.fx -= (dx / d) * f; b.fy -= (dy / d) * f; b.fz -= (dz / d) * f;
    }
    for (const n of N) {
      const r = Math.sqrt(n.ox * n.ox + n.oy * n.oy + n.oz * n.oz) + 1e-6;
      const f = (R[n.type] - r) * 0.06;
      n.fx += (n.ox / r) * f; n.fy += (n.oy / r) * f; n.fz += (n.oz / r) * f;
      n.ovx = (n.ovx + n.fx) * 0.72; n.ovy = (n.ovy + n.fy) * 0.72; n.ovz = (n.ovz + n.fz) * 0.72;
      n.ox += n.ovx; n.oy += n.ovy; n.oz += n.ovz;
    }
  }

  setMode(mode) {
    if (mode === this.mode) return;
    this.mode = mode;
    this.nodes.forEach((n) => (n.wait = Math.round((mode === 'organic' ? n.layer : 2 - n.layer) * 7 + Math.random() * 10)));
    this.velY += mode === 'organic' ? 0.05 : -0.03;
  }

  /* ------------------------------------------------------------- signaux */
  spawn(edge, dir, s, kind, extra) {
    if (this.pulses.length > 220) return;
    this.pulses.push({ e: edge, dir, t: 0, v: (kind === 'wave' ? 0.02 : 0.011) + Math.random() * 0.01, s, kind, ...extra });
  }

  fireWave() {
    const visited = new Set();
    this.epoch++;
    this.layers[0].forEach((d, i) => {
      d.act = 1.2;
      d.out.forEach((e) => this.spawn(e, 1, 1, 'wave', { visited, delay: i * 4 }));
    });
  }

  backprop(node) {
    const allowed = this.related(node);
    node.act = 1.2;
    node.in.forEach((e) => this.spawn(e, -1, 1, 'back', { allowed }));
  }

  arrive(p) {
    const target = p.dir > 0 ? p.e.b : p.e.a;
    target.act = Math.min(1.4, target.act + 0.55 * p.s);
    if (p.kind === 'wave') {
      if (p.visited.has(target)) return;
      p.visited.add(target);
      target.out.forEach((e) => this.spawn(e, 1, p.s * 0.95, 'wave', { visited: p.visited }));
    } else if (p.kind === 'back') {
      target.in.forEach((e) => { if (p.allowed.has(e.a)) this.spawn(e, -1, p.s * 0.85, 'back', { allowed: p.allowed }); });
    } else if (p.s > 0.3 && target.out.length) {
      const k = Math.random() < 0.35 ? 2 : 1;
      for (let i = 0; i < k; i++) this.spawn(target.out[(Math.random() * target.out.length) | 0], 1, p.s * 0.8, 'fwd');
    }
  }

  /* -------------------------------------------------------------- boucle */
  boot() {
    this.booted = true;
    this.nodes.forEach((n) => { n.x = n.y = n.z = 0; n.wait = Math.round(n.layer * 9 + Math.random() * 14); n.act = 1; });
    setTimeout(() => this.fireWave(), this.reduced ? 0 : 1100);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      const dt = Math.min(3, (now - this.last) / 16.667);
      this.last = now;
      this.update(dt, now);
      this.draw();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() { this.running = false; cancelAnimationFrame(this.raf); }

  resize() {
    const el = this.canvas.parentElement;
    this.w = el.clientWidth; this.h = el.clientHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.S = Math.min(this.w * 0.36, this.h * 0.4);
    this.So = this.w < 720 ? Math.min(this.w * 0.4, this.h * 0.3) : Math.min(this.w * 0.25, this.h * 0.29);
    this.stretch = clamp(this.w / this.h, 1, 1.45);
    this.layoutLayers();
    if (!this.running && this.booted) this.draw();
  }

  update(dt, now) {
    this.time += dt / 60;
    const organic = this.mode === 'organic';
    this.modeT = clamp(this.modeT + (organic ? 1 : -1) * 0.025 * dt, 0, 1);

    if (this.modeT > 0) this.simStep();

    // Caméra
    if (!this.drag) {
      this.rotY += this.velY * dt; this.velY *= Math.pow(0.95, dt);
      this.rotX += this.velX * dt; this.velX *= Math.pow(0.95, dt);
      const mx = this.mouse.inside ? this.mouse.nx : 0, my = this.mouse.inside ? this.mouse.ny : 0;
      if (organic) {
        if (!this.reduced) this.rotY += 0.0026 * dt;
        this.rotX += (0.22 + my * 0.25 - this.rotX) * 0.025 * dt;
      } else {
        this.rotY = Math.atan2(Math.sin(this.rotY), Math.cos(this.rotY));
        const ty = (this.reduced ? 0 : Math.sin(this.time * 0.35) * 0.16) + mx * 0.22;
        this.rotY += (ty - this.rotY) * 0.03 * dt;
        this.rotX += (my * 0.12 - this.rotX) * 0.03 * dt;
      }
    }

    // Ressorts vers la disposition cible
    const S = this.So, st = this.stretch;
    const k = 0.05, damp = Math.pow(0.8, dt);
    for (const n of this.nodes) {
      if (n.wait > 0) { n.wait -= dt; continue; }
      const tx = organic ? n.ox * S * st : n.lx;
      const ty = organic ? n.oy * S : n.ly;
      const tz = organic ? n.oz * S : n.lz;
      n.vx = (n.vx + (tx - n.x) * k * dt) * damp; n.x += n.vx * dt;
      n.vy = (n.vy + (ty - n.y) * k * dt) * damp; n.y += n.vy * dt;
      n.vz = (n.vz + (tz - n.z) * k * dt) * damp; n.z += n.vz * dt;
    }

    // Survol / focus → emphase
    const active = this.hover || this.extHover || this.focus;
    if (active !== this._activeNode) {
      this._activeNode = active;
      this._set = active ? this.related(active) : null;
    }
    const set = this._set;
    for (const n of this.nodes) {
      const te = set ? (set.has(n) ? 1 : -1) : 0;
      n.emph += (te - n.emph) * 0.12 * dt;
      const th = n === this.hover || n === this.extHover || n === this.focus ? 1 : 0;
      n.hov += (th - n.hov) * 0.15 * dt;
      n.act *= Math.pow(0.965, dt);
    }
    for (const e of this.edges) e.act *= Math.pow(0.93, dt);

    // Signaux ambiants
    const ambientEvery = this.reduced ? 1400 : set ? 900 : 300;
    if (this.booted && now - this.lastAmbient > ambientEvery) {
      this.lastAmbient = now;
      const D = this.layers[0];
      const d = D[(Math.random() * D.length) | 0];
      if (d.out.length) this.spawn(d.out[(Math.random() * d.out.length) | 0], 1, 1, 'fwd');
    }
    const bpNode = (this.hover || this.extHover);
    if (bpNode && bpNode.type === 'project' && now - this.lastBackprop > 750) {
      this.lastBackprop = now;
      this.backprop(bpNode);
    }

    // Avancement des signaux
    const keep = [];
    for (const p of this.pulses) {
      if (p.delay > 0) { p.delay -= dt; keep.push(p); continue; }
      p.t += p.v * dt;
      p.e.act = Math.max(p.e.act, 0.7 * p.s);
      if (p.t >= 1) this.arrive(p); else keep.push(p);
    }
    this.pulses = keep;

    // HUD
    if (this.hud && now - (this._hudT || 0) > 220) {
      this._hudT = now;
      this.activity.push(this.pulses.length); this.activity.shift();
      this.hud(this.stats());
    }
  }

  stats() {
    return { neurons: this.nodes.length, synapses: this.edges.length, signals: this.pulses.length, epoch: this.epoch, activity: this.activity };
  }

  /* ------------------------------------------------------------ projection */
  project(n) {
    const amp = lerp(3, 7, this.modeT);
    const x = n.x + Math.sin(this.time * 0.9 + n.phase) * amp;
    const y = n.y + Math.cos(this.time * 0.7 + n.phase * 1.3) * amp;
    const z = n.z;
    const cy = Math.cos(this.rotY), sy = Math.sin(this.rotY);
    const x1 = x * cy + z * sy, z1 = -x * sy + z * cy;
    const cp = Math.cos(this.rotX), sp = Math.sin(this.rotX);
    const y1 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
    const F = 1500;
    const ps = F / (F + z2);
    n.sx = this.w / 2 + x1 * ps;
    n.sy = this.h / 2 + y1 * ps;
    n.ps = ps;
    n.depth = z2;
    const fogOrganic = clamp(lerp(1.1, 0.28, (z2 + this.So) / (2 * this.So)), 0.25, 1);
    n.fog = lerp(clamp(1 - z2 / 600, 0.75, 1), fogOrganic, this.modeT);
  }

  ctrl(a, b) {
    // Point de contrôle : les arêtes se courbent vers le centre en mode synapses.
    const mx = (a.sx + b.sx) / 2, my = (a.sy + b.sy) / 2;
    const c = 0.22 * this.modeT;
    return [mx + (this.w / 2 - mx) * c, my + (this.h / 2 - my) * c];
  }

  /* ------------------------------------------------------------------ rendu */
  draw() {
    const ctx = this.ctx, dpr = this.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    for (const n of this.nodes) this.project(n);
    const hasSet = !!this._set;

    // Arêtes
    ctx.lineCap = 'round';
    for (const e of this.edges) {
      const a = e.a, b = e.b;
      const em = Math.min(a.emph, b.emph);
      const hl = hasSet ? (em > 0 ? em : 0) : 0;
      const dim = em < 0 ? -em : 0;
      let alpha = (a.type === 'domain' ? 0.08 + (e.w / this.maxW) * 0.08 : 0.2) * Math.min(a.fog, b.fog);
      alpha = alpha * (1 - dim * 0.8) + hl * 0.5 + e.act * 0.35;
      if (alpha < 0.01) continue;
      const g = ctx.createLinearGradient(a.sx, a.sy, b.sx, b.sy);
      g.addColorStop(0, rgba(COL[a.type], alpha));
      g.addColorStop(1, rgba(COL[b.type], alpha));
      ctx.strokeStyle = g;
      ctx.lineWidth = (0.7 + (e.w / this.maxW) * 0.9 + hl * 0.9 + e.act * 0.7) * ((a.ps + b.ps) / 2);
      const [cx, cy] = this.ctrl(a, b);
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.quadraticCurveTo(cx, cy, b.sx, b.sy);
      ctx.stroke();
    }

    // Signaux : une traînée douce et un petit noyau plein
    for (const p of this.pulses) {
      if (p.delay > 0) continue;
      const from = p.dir > 0 ? p.e.a : p.e.b, to = p.dir > 0 ? p.e.b : p.e.a;
      const [cx, cy] = this.ctrl(p.e.a, p.e.b);
      const col = p.kind === 'back' ? COL.back : COL[to.type];
      const spr = p.kind === 'back' ? this.sprites.back : this.sprites[to.type];
      const ps = (from.ps + to.ps) / 2;
      const fade = (hasSet && p.kind !== 'back' ? 0.3 : 1) * Math.min(from.fog, to.fog) * clamp(p.s + 0.2, 0, 1);
      for (let k = 4; k >= 0; k--) {
        const t = p.t - k * 0.03;
        if (t < 0) continue;
        // Bézier quadratique dans le sens de la courbe (a → b).
        const u = p.dir > 0 ? t : 1 - t, iu = 1 - u;
        const x = iu * iu * p.e.a.sx + 2 * iu * u * cx + u * u * p.e.b.sx;
        const y = iu * iu * p.e.a.sy + 2 * iu * u * cy + u * u * p.e.b.sy;
        if (k === 0) {
          const size = 20 * ps;
          ctx.globalAlpha = 0.7 * fade;
          ctx.drawImage(spr, x - size / 2, y - size / 2, size, size);
          ctx.globalAlpha = fade;
          ctx.fillStyle = rgba(col, 0.95);
          ctx.beginPath(); ctx.arc(x, y, 2.3 * ps, 0, TAU); ctx.fill();
        } else {
          ctx.globalAlpha = (0.45 - k * 0.09) * fade;
          ctx.fillStyle = rgba(col, 1);
          ctx.beginPath(); ctx.arc(x, y, (2.2 - k * 0.35) * ps, 0, TAU); ctx.fill();
        }
      }
    }
    ctx.globalAlpha = 1;

    // Nœuds (du plus lointain au plus proche)
    const order = [...this.nodes].sort((a, b) => b.depth - a.depth);
    const labelsOrganic = this.modeT > 0.5;
    const narrow = this.w < 720;
    const labels = [];
    for (const n of order) {
      const c = COL[n.type];
      const dim = n.emph < 0 ? -n.emph : 0, hl = n.emph > 0 ? n.emph : 0;
      const alpha = n.fog * (1 - dim * 0.78);
      const r = n.r * n.ps * (1 + n.hov * 0.35 + hl * 0.12);
      const act = Math.min(1, n.act);

      // Halo doux
      const gs = r * (3.4 + act * 3 + n.hov * 2.5 + hl * 1.2);
      ctx.globalAlpha = alpha * (0.2 + 0.6 * Math.min(1, act * 0.8 + n.hov + hl * 0.4));
      ctx.drawImage(this.sprites[n.type], n.sx - gs / 2, n.sy - gs / 2, gs, gs);
      ctx.globalAlpha = 1;

      // Corps
      if (n.type === 'project') {
        ctx.beginPath(); ctx.arc(n.sx, n.sy, r, 0, TAU);
        ctx.fillStyle = `rgba(${PAPER},${0.6 + alpha * 0.4})`; ctx.fill();
        ctx.lineWidth = 2 * n.ps; ctx.strokeStyle = rgba(c, alpha); ctx.stroke();
        ctx.beginPath(); ctx.arc(n.sx, n.sy, r * (0.38 + act * 0.14), 0, TAU);
        ctx.fillStyle = rgba(c, alpha * (0.7 + act * 0.3)); ctx.fill();
        if (n.hov > 0.02) {
          // Anneaux qui tournent doucement au survol.
          ctx.lineWidth = 1.4;
          ctx.strokeStyle = rgba(c, n.hov * 0.7);
          const rr = r * 1.75, a0 = this.time * 1.6;
          for (let i = 0; i < 3; i++) {
            ctx.beginPath(); ctx.arc(n.sx, n.sy, rr, a0 + (i * TAU) / 3, a0 + (i * TAU) / 3 + 1.2 * n.hov); ctx.stroke();
          }
          ctx.strokeStyle = rgba(COL.domain, n.hov * 0.3);
          ctx.beginPath(); ctx.arc(n.sx, n.sy, rr * 1.35, -a0 * 0.7, -a0 * 0.7 + TAU * 0.6 * n.hov); ctx.stroke();
        }
      } else if (n.type === 'domain') {
        ctx.beginPath(); ctx.arc(n.sx, n.sy, r * 1.7, 0, TAU);
        ctx.lineWidth = 1.2; ctx.strokeStyle = rgba(c, alpha * 0.35); ctx.stroke();
        ctx.beginPath(); ctx.arc(n.sx, n.sy, r, 0, TAU);
        ctx.fillStyle = rgba(c, alpha * (0.85 + act * 0.15)); ctx.fill();
      } else {
        ctx.beginPath(); ctx.arc(n.sx, n.sy, r, 0, TAU);
        ctx.fillStyle = rgba(c, alpha * (0.8 + act * 0.2)); ctx.fill();
        ctx.lineWidth = 1.5; ctx.strokeStyle = `rgba(${PAPER},${alpha * 0.9})`; ctx.stroke();
        if (n === this.focus) {
          ctx.beginPath(); ctx.arc(n.sx, n.sy, r * 2.2, 0, TAU);
          ctx.lineWidth = 1.5; ctx.strokeStyle = rgba(c, 0.9); ctx.stroke();
        }
      }

      labels.push([n, r, alpha, hl]);
    }

    // Étiquettes en dernier, au-dessus des nœuds. En disposition dense (organique
    // ou petit écran), les plus importantes passent d'abord et celles qui en
    // chevaucheraient une autre s'effacent en fondu.
    const dense = labelsOrganic || narrow;
    if (dense) {
      const w = { project: 3, domain: 2, tech: 1 };
      const prio = ([n, , , hl]) => n.hov * 20 + (n === this.focus ? 20 : 0) + hl * 6 + w[n.type] + n.fog;
      labels.sort((A, B) => prio(B) - prio(A));
    }
    this._placed = [];
    for (const [n, r, alpha, hl] of labels) this.drawLabel(n, r, alpha, labelsOrganic, narrow, hl, dense);
  }

  drawLabel(n, r, alpha, organic, narrow, hl, dense) {
    const ctx = this.ctx;
    let font, color, text = n.label, la = alpha;
    const ls = clamp(n.ps, 0.8, 1.12);
    if (n.type === 'project') { font = `600 ${Math.round((narrow ? 12.5 : 15) * ls)}px Fraunces, Georgia, serif`; color = INK; }
    else if (n.type === 'domain') { font = `700 ${Math.round(13 * ls)}px "DM Sans", system-ui, sans-serif`; color = [184, 72, 42]; }
    else {
      font = `500 ${Math.round(11.5 * ls)}px "DM Sans", system-ui, sans-serif`; color = [118, 82, 38];
      la *= organic || narrow ? (narrow ? 0 : 0.3) + hl * 0.7 + n.hov : 0.8 + hl * 0.2;
    }
    if (la < 0.03) { n.lb = null; return; }
    ctx.font = font;
    let x, y, align = 'center';
    if (organic || narrow) { x = n.sx; y = n.sy + r + (n.type === 'domain' ? 24 : 16) * ls; }
    else if (n.type === 'domain') { x = n.sx - r * 1.7 - 10; y = n.sy + 4.5; align = 'right'; }
    else if (n.type === 'project') { x = n.sx + r + 14; y = n.sy + 1; align = 'left'; }
    else if (n.side === 'left') { x = n.sx - r - 8; y = n.sy + 4; align = 'right'; }
    else if (n.side === 'right') { x = n.sx + r + 8; y = n.sy + 4; align = 'left'; }
    else { x = n.sx; y = n.sy + r + 13; }
    if (narrow && n.type === 'project' && text.length > 18) text = text.slice(0, 17) + '…';
    const w = ctx.measureText(text).width;
    if (align === 'center') x = clamp(x, w / 2 + 8, this.w - w / 2 - 8);
    const left = align === 'left' ? x : align === 'right' ? x - w : x - w / 2;
    if (n.lv === undefined) n.lv = 1;
    if (dense) {
      const box = { x: left - 4, y: y - 13, w: w + 8, h: 18 };
      const important = n.hov > 0.3 || n === this.focus || hl > 0.5;
      const hit = !important && this._placed.some((b) => b.x < box.x + box.w && box.x < b.x + b.w && b.y < box.y + box.h && box.y < b.y + b.h);
      n.lv += ((hit ? 0 : 1) - n.lv) * 0.18;
      if (!hit) this._placed.push(box);
    } else n.lv += (1 - n.lv) * 0.18;
    la *= n.lv;
    if (la < 0.03) { n.lb = null; return; }
    ctx.textAlign = align;
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = `rgba(${PAPER},${0.92 * la})`;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = rgba(color, la);
    ctx.fillText(text, x, y);
    n.lb = { x: left, y: y - 15, w, h: 19 };
    if (n.type === 'project' && !organic && !narrow) {
      ctx.font = `400 ${Math.round(11 * ls)}px "DM Sans", system-ui, sans-serif`;
      const sub = `${n.data.year} · ${n.data.stack.length} technologies`;
      ctx.strokeText(sub, x, y + 16 * ls);
      ctx.fillStyle = `rgba(140,116,98,${la})`;
      ctx.fillText(sub, x, y + 16 * ls);
      n.lb.h = 36;
    }
  }

  /* ------------------------------------------------------------ interaction */
  pick(x, y) {
    let best = null, bd = Infinity;
    for (const n of this.nodes) {
      const dx = n.sx - x, dy = n.sy - y, d = Math.hypot(dx, dy);
      const thr = Math.max(13, n.r * n.ps + 9);
      if (d < thr && d < bd) { best = n; bd = d; }
    }
    if (!best) {
      for (const n of this.layers[2]) {
        const b = n.lb;
        if (b && x >= b.x - 4 && x <= b.x + b.w + 4 && y >= b.y - 4 && y <= b.y + b.h) return n;
      }
    }
    return best;
  }

  bindPointer() {
    const c = this.canvas;
    const local = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

    c.addEventListener('pointermove', (e) => {
      const [x, y] = local(e);
      this.mouse.x = x; this.mouse.y = y; this.mouse.inside = true;
      this.mouse.nx = (x / this.w) * 2 - 1; this.mouse.ny = (y / this.h) * 2 - 1;
      if (this.drag) {
        const dx = x - this.drag.x, dy = y - this.drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 4) this.drag.moved = true;
        if (this.drag.moved) {
          this.velY = dx * 0.006; this.velX = dy * 0.004;
          this.rotY += this.velY; this.rotX = clamp(this.rotX + this.velX, -1.1, 1.1);
          this.drag.x = x; this.drag.y = y;
          this.setHover(null);
          return;
        }
      }
      this.setHover(this.pick(x, y), x, y);
    });
    c.addEventListener('pointerleave', () => { this.mouse.inside = false; if (!this.drag) this.setHover(null); });
    c.addEventListener('pointerdown', (e) => {
      const [x, y] = local(e);
      this.drag = { x, y, moved: false, id: e.pointerId };
      if (e.pointerType === 'mouse') c.setPointerCapture(e.pointerId);
      c.classList.add('grabbing');
    });
    const end = (e) => {
      if (!this.drag) return;
      const moved = this.drag.moved;
      this.drag = null;
      c.classList.remove('grabbing');
      if (moved || e.type === 'pointercancel') return;
      const [x, y] = local(e);
      const n = this.pick(x, y);
      if (!n) { this.setFocus(null); return; }
      if (n.type === 'project') { n.act = 1.4; this.onOpen(n.data, e); }
      else this.setFocus(this.focus === n ? null : n);
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
  }

  setHover(n, x, y) {
    if (n !== this.hover) {
      this.hover = n;
      this.canvas.style.cursor = n ? 'pointer' : '';
      if (n && n.type === 'project') this.lastBackprop = 0;
    }
    this.renderTooltip(n, x, y);
  }

  renderTooltip(n, x, y) {
    const tip = this.tooltip;
    if (!tip) return;
    if (!n) { tip.classList.remove('show'); return; }
    if (tip._node !== n) {
      tip._node = n;
      const kind = { project: 'Projet · sortie', tech: 'Technologie · couche cachée', domain: "Domaine · entrée" }[n.type];
      let body = '';
      if (n.type === 'project') {
        body = `<p>${esc(n.data.subtitle || '')}</p><div class="tt-tags">${n.data.stack.map((t) => `<span>${esc(t)}</span>`).join('')}</div><em>Cliquer pour ouvrir</em>`;
      } else if (n.type === 'tech') {
        const ps = n.out.map((e) => e.b.label);
        body = `<p>Utilisée dans ${ps.length} projet${ps.length > 1 ? 's' : ''}</p><div class="tt-tags">${ps.map((t) => `<span>${esc(t)}</span>`).join('')}</div><em>${this.focus === n ? 'Cliquer pour relâcher' : 'Cliquer pour filtrer'}</em>`;
      } else {
        const ps = this.layers[2].filter((p) => p.data.domains.includes(n.key));
        body = `<p>${ps.length} projet${ps.length > 1 ? 's' : ''} · ${n.out.length} technologies</p><em>${this.focus === n ? 'Cliquer pour relâcher' : 'Cliquer pour filtrer'}</em>`;
      }
      tip.dataset.type = n.type;
      tip.innerHTML = `<small>${kind}</small><strong>${esc(n.full)}</strong>${body}`;
    }
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let tx = x + 18, ty = y + 18;
    if (tx + tw > this.w - 8) tx = x - tw - 18;
    if (ty + th > this.h - 8) ty = y - th - 18;
    tip.style.transform = `translate(${Math.max(8, tx)}px, ${Math.max(8, ty)}px)`;
    tip.classList.add('show');
  }

  setFocus(n) {
    this.focus = n;
    if (n) { n.act = 1.4; n.out.forEach((e) => this.spawn(e, 1, 1, 'fwd')); }
    if (this.tooltip) this.tooltip._node = null;
    this.onFocus(n ? { type: n.type, key: n.key, label: n.full } : null);
  }

  /* API publique */
  highlightProject(id) {
    this.extHover = id ? this.map.get('p:' + id) || null : null;
    if (this.extHover) this.lastBackprop = 0;
  }
  focusKey(type, key) {
    const n = this.map.get((type === 'tech' ? 't:' : 'd:') + key) || null;
    this.setFocus(n);
  }
  clearFocus() { this.focus = null; }
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
