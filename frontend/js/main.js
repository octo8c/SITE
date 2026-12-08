import { PROFILE, CV, CHAT } from './config.js';
import { PROJECTS, DOMAINS } from './projects.js';
import { initShader } from './shader.js';
import { initHeroOrb } from './hero-orb.js';
import { NeuralNetwork } from './network.js';
import { createChat } from './chat.js';
import { initCV } from './cv.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ------------------------------------------------------------------ toast */
let toastTimer = 0;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

/* ---------------------------------------------------------------- profil */
function fillProfile() {
  const full = `${PROFILE.firstName} ${PROFILE.lastName}`;
  document.title = `${full} — Portfolio`;
  $$('[data-p="initials"]').forEach((el) => (el.textContent = (PROFILE.firstName[0] + PROFILE.lastName[0]).toUpperCase()));
  $$('[data-p="name"]').forEach((el) => (el.textContent = full));
  $$('[data-p="tagline"]').forEach((el) => (el.textContent = PROFILE.tagline));
  $$('[data-p="availability"]').forEach((el) => (el.textContent = PROFILE.availability));
  $$('[data-p="email"]').forEach((el) => (el.textContent = PROFILE.email));
  $$('[data-p="year"]').forEach((el) => (el.textContent = new Date().getFullYear()));
  $$('[data-p="mailto"]').forEach((el) => (el.href = `mailto:${PROFILE.email}`));
  $$('[data-p="github"]').forEach((el) => (el.href = PROFILE.links.github));
  $$('[data-p="linkedin"]').forEach((el) => (el.href = PROFILE.links.linkedin));
  $('#cv-summary').textContent = CV.summary;
  $('#cv-facts').innerHTML = PROFILE.facts.map((f) => `<div><dt>${esc(f.label)}</dt><dd>${esc(f.value)}</dd></div>`).join('');

  const techs = new Set(PROJECTS.flatMap((p) => p.stack));
  const stats = [
    { n: PROJECTS.length, l: 'Projets' },
    { n: techs.size, l: 'Technologies' },
    { n: PROFILE.yearsOfExperience, l: "Années d'XP", suffix: '+' },
  ];
  $('#cv-stats').innerHTML = stats.map((s) => `<div><strong data-count="${s.n}" data-suffix="${s.suffix || ''}">0</strong><span>${s.l}</span></div>`).join('');
}

/* ------------------------------------- nom du hero : lettres qui se posent */
function revealLetters(el, text, { delay = 0 } = {}) {
  el.setAttribute('aria-label', text);
  el.innerHTML = [...text].map((ch, i) =>
    `<span class="ch" aria-hidden="true" style="--i:${i}">${ch === ' ' ? '&nbsp;' : esc(ch)}</span>`).join('');
  el.style.setProperty('--delay', `${delay}ms`);
  requestAnimationFrame(() => el.classList.add('in'));
}

/* ------------------------------------------- rôles qui défilent en fondu */
function rotateRoles(el, roles) {
  el.textContent = roles[0];
  if (reduced || roles.length < 2) return;
  let i = 0;
  setInterval(() => {
    el.classList.add('out');
    setTimeout(() => {
      i = (i + 1) % roles.length;
      el.textContent = roles[i];
      el.classList.remove('out');
    }, 420);
  }, 3000);
}

/* ----------------------------------------- placeholder animé du champ IA */
function animatePlaceholder(input, items) {
  if (reduced) return;
  let i = 0, j = 0, del = false, timer = 0;
  const base = input.placeholder;
  const step = () => {
    if (document.activeElement === input || input.value) { input.placeholder = base; timer = setTimeout(step, 900); return; }
    const s = items[i];
    j += del ? -1 : 1;
    input.placeholder = s.slice(0, j) + (j < s.length || del ? '▍' : '');
    let wait = del ? 22 : 48;
    if (!del && j >= s.length) { del = true; wait = 2400; }
    else if (del && j <= 0) { del = false; i = (i + 1) % items.length; wait = 300; }
    timer = setTimeout(step, wait);
  };
  timer = setTimeout(step, 2600);
}

/* ------------------------------------------------- couverture générative */
function hash(str) { let h = 2166136261; for (const c of str) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function cover(project, uid) {
  const r = rng(hash(project.id));
  const cols = 3 + ((r() * 3) | 0);
  const pts = [];
  for (let c = 0; c < cols; c++) {
    const n = 2 + ((r() * 4) | 0);
    pts.push(Array.from({ length: n }, (_, i) => [40 + (c * 320) / (cols - 1) + (r() - 0.5) * 18, 18 + ((i + 0.5) * 144) / n + (r() - 0.5) * 14]));
  }
  const hue = r();
  const ca = hue < 0.33 ? '#d9603b' : hue < 0.66 ? '#e99b34' : '#2a6e5e';
  const cb = hue < 0.33 ? '#e99b34' : hue < 0.66 ? '#e58f7b' : '#e99b34';
  let lines = '', dots = '';
  for (let c = 0; c < cols - 1; c++) {
    for (const a of pts[c]) for (const b of pts[c + 1]) {
      if (r() < 0.62) lines += `<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" stroke-opacity="${(0.12 + r() * 0.4).toFixed(2)}"/>`;
    }
  }
  pts.forEach((col, c) => col.forEach(([x, y]) => {
    const rad = c === cols - 1 ? 5 : 2.6 + r() * 2;
    dots += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${rad.toFixed(1)}" fill="${c === cols - 1 ? '#fffaf3' : `url(#g${uid})`}" stroke="url(#g${uid})" stroke-width="1.4"/>`;
  }));
  return `<svg viewBox="0 0 400 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="g${uid}" x1="0" x2="1"><stop offset="0" stop-color="${ca}"/><stop offset="1" stop-color="${cb}"/></linearGradient>
      <radialGradient id="r${uid}" cx="${(20 + r() * 60).toFixed(0)}%" cy="${(20 + r() * 60).toFixed(0)}%" r="80%"><stop offset="0" stop-color="${ca}" stop-opacity=".22"/><stop offset="1" stop-color="${ca}" stop-opacity="0"/></radialGradient>
    </defs>
    <rect width="400" height="180" fill="url(#r${uid})" stroke="none"/>
    <g stroke="url(#g${uid})" stroke-width="1">${lines}</g>${dots}
  </svg>`;
}

/* ------------------------------------------------------- grille projets */
function renderGrid(net, openProject) {
  const grid = $('#project-grid');
  grid.innerHTML = PROJECTS.map((p, i) => `
    <article class="pcard spot" data-id="${esc(p.id)}" tabindex="0" role="button" aria-label="Ouvrir le projet ${esc(p.title)}" data-reveal style="--d:${i * 60}ms">
      <div class="pcard-cover">${cover(p, 'c' + i)}<span class="pcard-idx">${String(i + 1).padStart(2, '0')}</span></div>
      <div class="pcard-body">
        <div class="pcard-meta">${p.domains.map((d) => `<span class="chip-d">${esc(DOMAINS[d]?.short || d)}</span>`).join('')}<span class="pcard-year">${p.year}</span></div>
        <h3>${esc(p.title)}</h3>
        <p>${esc(p.subtitle)}</p>
        <ul class="tags">${p.stack.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
        <span class="pcard-cta">Explorer <svg viewBox="0 0 24 24" width="16" height="16"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span>
      </div>
    </article>`).join('');

  $$('.pcard', grid).forEach((card) => {
    const p = PROJECTS.find((x) => x.id === card.dataset.id);
    card.addEventListener('pointerenter', () => net?.highlightProject(p.id));
    card.addEventListener('pointerleave', () => net?.highlightProject(null));
    card.addEventListener('focus', () => net?.highlightProject(p.id));
    card.addEventListener('blur', () => net?.highlightProject(null));
    card.addEventListener('click', (e) => openProject(p, e));
    card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openProject(p, e); } });
  });

  // Filtres (la source de vérité est le focus du réseau)
  const bar = $('#project-filters');
  const used = Object.keys(DOMAINS).filter((k) => PROJECTS.some((p) => p.domains.includes(k)));
  bar.innerHTML = `<button class="fchip active" data-type="all">Tous <b>${PROJECTS.length}</b></button>` +
    used.map((k) => `<button class="fchip" data-type="domain" data-key="${k}">${esc(DOMAINS[k].label)} <b>${PROJECTS.filter((p) => p.domains.includes(k)).length}</b></button>`).join('') +
    `<button class="fchip tech" data-type="tech" hidden></button>`;
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('.fchip');
    if (!b) return;
    if (b.dataset.type === 'all' || b.classList.contains('active')) net ? net.setFocus(null) : applyFilter(null);
    else if (b.dataset.type === 'domain') net ? net.focusKey('domain', b.dataset.key) : applyFilter({ type: 'domain', key: b.dataset.key });
  });
}

function applyFilter(f) {
  const grid = $('#project-grid');
  const bar = $('#project-filters');
  const cards = $$('.pcard', grid);
  const match = (p) => !f || (f.type === 'domain' ? p.domains.includes(f.key) : p.stack.includes(f.key));

  $$('.fchip', bar).forEach((b) => b.classList.toggle('active',
    (!f && b.dataset.type === 'all') || (f && b.dataset.type === f.type && (f.type === 'tech' || b.dataset.key === f.key))));
  const techChip = $('.fchip.tech', bar);
  if (f?.type === 'tech') {
    techChip.hidden = false;
    techChip.innerHTML = `${esc(f.label)} <b>${PROJECTS.filter(match).length}</b> <span aria-hidden="true">✕</span>`;
  } else techChip.hidden = true;

  // FLIP : on mesure, on change, on anime l'écart.
  const before = new Map(cards.map((c) => [c, c.classList.contains('is-hidden') ? null : c.getBoundingClientRect()]));
  cards.forEach((c) => c.classList.toggle('is-hidden', !match(PROJECTS.find((p) => p.id === c.dataset.id))));
  if (reduced) return;
  cards.forEach((c) => {
    if (c.classList.contains('is-hidden')) return;
    const a = before.get(c), b = c.getBoundingClientRect();
    if (!a) c.animate([{ opacity: 0, transform: 'scale(.94) translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 450, easing: 'cubic-bezier(.2,.8,.2,1)' });
    else if (Math.abs(a.left - b.left) + Math.abs(a.top - b.top) > 1)
      c.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: 'none' }], { duration: 550, easing: 'cubic-bezier(.2,.8,.2,1)' });
  });
  $('#project-count').textContent = `${PROJECTS.filter(match).length} / ${PROJECTS.length}`;
}

/* ------------------------------------------------------------ modale projet */
function createModal({ chat, net }) {
  const modal = $('#project-modal');
  const panel = $('.modal-panel', modal);
  let current = -1, lastFocus = null;

  function render(p) {
    const i = PROJECTS.indexOf(p);
    $('.pm-cover', modal).innerHTML = (p.image ? `<img src="${esc(p.image)}" alt="">` : cover(p, 'm' + i)) + `<span class="pcard-idx">${String(i + 1).padStart(2, '0')} / ${String(PROJECTS.length).padStart(2, '0')}</span>`;
    $('.pm-meta', modal).innerHTML = p.domains.map((d) => `<span class="chip-d">${esc(DOMAINS[d]?.label || d)}</span>`).join('') +
      `<span class="pm-year">${p.year}</span>${p.status ? `<span class="pm-status"><i></i>${esc(p.status)}</span>` : ''}`;
    $('#pm-title').textContent = p.title;
    $('.pm-sub', modal).textContent = p.subtitle;
    $('.pm-desc', modal).innerHTML = p.description.map((d) => `<p>${esc(d)}</p>`).join('');
    $('.pm-hl', modal).innerHTML = (p.highlights || []).map((h) => `<li>${esc(h)}</li>`).join('');
    $('.pm-hl-wrap', modal).hidden = !(p.highlights || []).length;
    $('.pm-stack', modal).innerHTML = p.stack.map((t) => `<button class="tag-btn" data-tech="${esc(t)}" title="Voir les projets utilisant ${esc(t)}">${esc(t)}</button>`).join('');
    const links = [];
    if (p.links?.demo) links.push(`<a class="btn primary" href="${esc(p.links.demo)}" target="_blank" rel="noopener">Voir la démo <svg viewBox="0 0 24 24" width="16" height="16"><path d="M7 17 17 7M8 7h9v9"/></svg></a>`);
    if (p.links?.github) links.push(`<a class="btn ghost" href="${esc(p.links.github)}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" width="16" height="16" class="fill"><path d="M12 2a10 10 0 0 0-3.2 19.5c.5.1.7-.2.7-.5v-1.7c-2.8.6-3.4-1.3-3.4-1.3-.5-1.2-1.1-1.5-1.1-1.5-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.6 2.4 1.1 3 .9.1-.7.4-1.1.6-1.4-2.2-.3-4.6-1.1-4.6-5 0-1.1.4-2 1-2.7-.1-.3-.4-1.3.1-2.7 0 0 .8-.3 2.8 1a9.6 9.6 0 0 1 5 0c1.9-1.3 2.8-1 2.8-1 .5 1.4.2 2.4.1 2.7.6.7 1 1.6 1 2.7 0 3.9-2.3 4.7-4.6 5 .4.3.7.9.7 1.9v2.8c0 .3.2.6.7.5A10 10 0 0 0 12 2Z"/></svg>Code source</a>`);
    links.push(`<button class="btn soft" data-ask><span class="sun"></span>En parler avec l'assistant</button>`);
    $('.pm-actions', modal).innerHTML = links.join('');
    $('[data-ask]', modal).addEventListener('click', () => { close(); chat.ask(`Peux-tu me parler du projet « ${p.title} » ?`); });
    $$('.tag-btn', modal).forEach((b) => b.addEventListener('click', () => {
      close();
      net?.focusKey('tech', b.dataset.tech);
      $('#projets').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
    }));
    $('.modal-scroll', modal).scrollTop = 0;
    net?.highlightProject(p.id);
  }

  function open(p, evt) {
    current = PROJECTS.indexOf(p);
    lastFocus = document.activeElement;
    const x = evt?.clientX ?? innerWidth / 2, y = evt?.clientY ?? innerHeight / 2;
    panel.style.setProperty('--ox', `${x - innerWidth / 2}px`);
    panel.style.setProperty('--oy', `${y - innerHeight / 2}px`);
    render(p);
    modal.hidden = false;
    document.body.classList.add('no-scroll');
    requestAnimationFrame(() => requestAnimationFrame(() => modal.classList.add('open')));
    $('.modal-close', modal).focus({ preventScroll: true });
  }
  function close() {
    if (modal.hidden) return;
    modal.classList.remove('open');
    document.body.classList.remove('no-scroll');
    net?.highlightProject(null);
    setTimeout(() => (modal.hidden = true), 380);
    lastFocus?.focus?.({ preventScroll: true });
  }
  function go(d) {
    current = (current + d + PROJECTS.length) % PROJECTS.length;
    const body = $('.pm-body', modal);
    body.animate([{ opacity: 0, transform: `translateX(${d * 24}px)` }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' });
    render(PROJECTS[current]);
  }
  $$('[data-modal-close]', modal).forEach((b) => b.addEventListener('click', close));
  $('[data-modal-prev]', modal).addEventListener('click', () => go(-1));
  $('[data-modal-next]', modal).addEventListener('click', () => go(1));
  modal.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    if (e.key === 'ArrowRight') go(1);
    if (e.key === 'ArrowLeft') go(-1);
  });
  return { open, close };
}

/* ------------------------------------------------------------- démarrage */
function boot() {
  fillProfile();

  initShader($('#bg-shader'), { reducedMotion: reduced });
  if (matchMedia('(min-width: 900px)').matches) initHeroOrb($('#hero-orb'), { reducedMotion: reduced });

  // Hero
  revealLetters($('#hero-first'), PROFILE.firstName, { delay: 150 });
  revealLetters($('#hero-last'), PROFILE.lastName, { delay: 420 });
  rotateRoles($('#role'), PROFILE.roles);

  // Chat
  const chat = createChat({ config: CHAT, profile: PROFILE, projects: PROJECTS, domains: DOMAINS });
  const ask = $('#ask-input');
  animatePlaceholder(ask, CHAT.suggestions);
  $('#ask-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = ask.value.trim();
    if (!v) { chat.open(); return; }
    ask.value = '';
    chat.ask(v);
  });
  $('#ask-chips').innerHTML = CHAT.suggestions.slice(0, 3).map((q) => `<button type="button">${esc(q)}</button>`).join('');
  $('#ask-chips').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) chat.ask(b.textContent); });
  $$('[data-open-chat]').forEach((b) => b.addEventListener('click', () => chat.open()));

  // Bouton flottant : visible quand le champ du hero n'est plus à l'écran
  const fab = $('#chat-fab');
  new IntersectionObserver(([e]) => fab.classList.toggle('show', !e.isIntersecting), { rootMargin: '-80px 0px 0px 0px' }).observe($('#ask-form'));
  fab.addEventListener('click', () => chat.open());

  // Raccourcis : Ctrl/⌘+K ouvre l'assistant, « / » cible le champ du hero
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); chat.isOpen() ? chat.close() : chat.open(); }
    else if (e.key === '/' && !/input|textarea/i.test(document.activeElement.tagName) && !chat.isOpen()) {
      e.preventDefault(); ask.focus(); ask.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });
  $$('.kbd-mod').forEach((k) => (k.textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'));

  // CV
  initCV(CV, { toast });

  // Réseau + projets
  let net = null;
  let modal = null;
  const openProject = (p, e) => modal.open(p, e);
  try {
    net = new NeuralNetwork($('#network'), {
      projects: PROJECTS,
      domains: DOMAINS,
      tooltip: $('#net-tooltip'),
      onOpen: (p, e) => openProject(p, e),
      onFocus: (f) => applyFilter(f),
    });
  } catch (err) {
    console.error('[network]', err);
    $('#network-wrap').classList.add('failed');
  }
  modal = createModal({ chat, net });
  renderGrid(net, openProject);
  $('#project-count').textContent = `${PROJECTS.length} / ${PROJECTS.length}`;
  $('#project-filters .fchip.tech').addEventListener('click', () => net?.setFocus(null));

  const legend = $('#net-legend');
  legend.innerHTML = `
    <span><i class="lg domain"></i>Domaines</span>
    <span><i class="lg tech"></i>Technologies</span>
    <span><i class="lg project"></i>Projets</span>`;

  $$('[data-net-mode]').forEach((b) => b.addEventListener('click', () => {
    net?.setMode(b.dataset.netMode);
    $$('[data-net-mode]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  }));
  if (net?.mode === 'organic') $$('[data-net-mode]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.netMode === 'organic')));
  $('#net-fire').addEventListener('click', () => net?.fireWave());

  // Contact
  $('#copy-email').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(PROFILE.email); toast('Adresse copiée dans le presse-papiers'); }
    catch { toast(PROFILE.email); }
  });

  // Échap global
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!$('#project-modal').hidden) modal.close();
    else if (chat.isOpen()) chat.close();
  });

  initScrollUI();
  initSpotlight();
  initReveal();
}

/* ------------------------------------------------------ défilement & nav */
function initScrollUI() {
  const bar = $('#scroll-progress');
  const nav = $('#nav');
  const onScroll = () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    bar.style.transform = `scaleX(${max > 0 ? scrollY / max : 0})`;
    nav.classList.toggle('scrolled', scrollY > 30);
  };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const links = $$('.nav-links a');
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      links.forEach((l) => l.classList.toggle('active', l.getAttribute('href') === '#' + e.target.id));
      const active = links.find((l) => l.classList.contains('active'));
      const ind = $('#nav-indicator');
      if (active) { ind.style.width = active.offsetWidth + 'px'; ind.style.transform = `translateX(${active.offsetLeft}px)`; ind.style.opacity = 1; }
      else ind.style.opacity = 0;
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  ['top', 'cv', 'projets', 'contact'].forEach((id) => io.observe($('#' + id)));
}

function initSpotlight() {
  document.addEventListener('pointermove', (e) => {
    const el = e.target.closest?.('.spot');
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - r.left}px`);
    el.style.setProperty('--my', `${e.clientY - r.top}px`);
  }, { passive: true });
}

function initReveal() {
  const countUp = (el) => {
    const target = +el.dataset.count, suffix = el.dataset.suffix || '';
    if (reduced) { el.textContent = target + suffix; return; }
    const t0 = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - t0) / 1300), e = 1 - Math.pow(1 - t, 4);
      el.textContent = Math.round(target * e) + (t === 1 ? suffix : '');
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('in');
      $$('[data-count]', e.target).forEach(countUp);
      io.unobserve(e.target);
    });
  }, { threshold: 0.12 });
  $$('[data-reveal]').forEach((el) => io.observe(el));
}

boot();
