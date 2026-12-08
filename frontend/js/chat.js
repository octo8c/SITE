/* ==========================================================================
   FENÊTRE LLM
   --------------------------------------------------------------------------
   Tiroir qui s'ouvre à droite, par-dessus la page. Réponses en streaming.
   Contrat avec le backend (voir js/config.js → CHAT.endpoint) :
     POST { message: "dernier message", messages: [{ role, content }, ...] }
   Réponses acceptées :
     - text/event-stream : lignes `data: ...` (JSON OpenAI/OpenRouter
       `choices[0].delta.content`, ou { content | delta | text }, ou texte brut),
       terminées éventuellement par `data: [DONE]`
     - application/json  : { reply | response | answer | content | text | message | choices[0].message.content }
     - tout autre type   : flux de texte brut
   ========================================================================== */

const STORE_KEY = 'portfolio.chat.v1';

export function createChat({ config, profile, projects, domains }) {
  const $ = (s) => document.querySelector(s);
  const root = $('#chat');
  const log = $('#chat-log');
  const body = $('#chat-body');
  const form = $('#chat-form');
  const input = $('#chat-input');
  const sendBtn = $('#chat-send');
  const demo = config.demo || new URLSearchParams(location.search).has('demo');

  $('#chat-title').textContent = config.assistantName;
  $('#chat-sub').textContent = demo ? 'Mode démo · réponses simulées' : config.assistantSubtitle;

  let messages = load();
  let busy = false;
  let controller = null;
  let lastFocus = null;

  root.inert = true;

  /* ------------------------------------------------------------ ouverture */
  function open() {
    if (document.body.classList.contains('chat-open')) return;
    lastFocus = document.activeElement;
    // La page recule autour du centre de l'écran, pas du haut du document.
    const page = document.getElementById('page');
    if (page) page.style.transformOrigin = `50% ${scrollY + innerHeight / 2}px`;
    document.body.classList.add('chat-open');
    root.setAttribute('aria-hidden', 'false');
    root.inert = false;
    fitViewport();
    // Sur écran tactile, ne pas faire surgir le clavier sans que l'utilisateur le demande.
    if (finePointer.matches) setTimeout(() => input.focus({ preventScroll: true }), 380);
    scrollToEnd(true);
  }

  // Clavier virtuel (iOS surtout) : le tiroir suit la zone réellement visible,
  // pour que la zone de saisie ne passe jamais sous le clavier.
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
  const vv = window.visualViewport;
  function fitViewport() {
    if (!vv || innerWidth > 720 || !document.body.classList.contains('chat-open')) {
      root.style.top = root.style.height = root.style.bottom = '';
      return;
    }
    root.style.top = `${vv.offsetTop}px`;
    root.style.height = `${vv.height}px`;
    root.style.bottom = 'auto';
    scrollToEnd();
  }
  vv?.addEventListener('resize', fitViewport);
  vv?.addEventListener('scroll', fitViewport);
  function close() {
    if (!document.body.classList.contains('chat-open')) return;
    document.body.classList.remove('chat-open');
    root.setAttribute('aria-hidden', 'true');
    root.inert = true;
    fitViewport();
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }
  const isOpen = () => document.body.classList.contains('chat-open');

  document.querySelectorAll('[data-chat-close]').forEach((b) => b.addEventListener('click', close));
  $('#chat-reset').addEventListener('click', reset);
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    if (e.key === 'Tab') trapFocus(e);
  });

  function trapFocus(e) {
    const f = [...root.querySelectorAll('button, textarea, a[href]')].filter((el) => !el.disabled && el.offsetParent);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  /* -------------------------------------------------------------- saisie */
  const autosize = () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 168) + 'px'; };
  input.addEventListener('input', autosize);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (busy) { controller?.abort(); return; }
    const text = input.value;
    input.value = ''; autosize();
    send(text);
  });

  /* -------------------------------------------------------------- rendu */
  function renderAll() {
    log.innerHTML = '';
    log.append(bubble('assistant', config.greeting, { intro: true }));
    if (!messages.length) log.append(suggestions());
    messages.forEach((m) => log.append(bubble(m.role, m.content)));
  }

  function suggestions() {
    const wrap = document.createElement('div');
    wrap.className = 'chat-suggest';
    config.suggestions.forEach((q) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = q;
      b.addEventListener('click', () => send(q));
      wrap.append(b);
    });
    return wrap;
  }

  function bubble(role, content, { intro = false, pending = false } = {}) {
    const el = document.createElement('div');
    el.className = `msg ${role}${intro ? ' intro' : ''}${pending ? ' pending' : ''}`;
    if (role === 'assistant') {
      el.innerHTML = `<div class="msg-avatar" aria-hidden="true"><i></i></div><div class="msg-col"><div class="msg-content"></div></div>`;
    } else {
      el.innerHTML = `<div class="msg-col"><div class="msg-content"></div></div>`;
    }
    const c = el.querySelector('.msg-content');
    if (pending) c.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>';
    else if (role === 'assistant') { c.innerHTML = markdown(content); if (!intro) addTools(el, content); }
    else c.textContent = content;
    return el;
  }

  function addTools(el, content) {
    const col = el.querySelector('.msg-col');
    const tools = document.createElement('div');
    tools.className = 'msg-tools';
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg><span>Copier</span>`;
    copy.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(content); copy.querySelector('span').textContent = 'Copié'; }
      catch { copy.querySelector('span').textContent = 'Échec'; }
      setTimeout(() => (copy.querySelector('span').textContent = 'Copier'), 1400);
    });
    tools.append(copy);
    col.append(tools);
  }

  function scrollToEnd(force = false) {
    const near = body.scrollHeight - body.scrollTop - body.clientHeight < 140;
    if (force || near) body.scrollTo({ top: body.scrollHeight, behavior: force ? 'auto' : 'smooth' });
  }

  function setBusy(v) {
    busy = v;
    root.classList.toggle('busy', v);
    sendBtn.setAttribute('aria-label', v ? 'Arrêter la génération' : 'Envoyer');
    sendBtn.title = v ? 'Arrêter' : 'Envoyer (Entrée)';
  }

  /* -------------------------------------------------------------- envoi */
  async function send(text, { retry = false } = {}) {
    text = (text || '').trim();
    if (!text || busy) return;
    open();
    log.querySelector('.chat-suggest')?.remove();
    log.querySelector('.msg.error')?.remove();
    if (!retry) {
      messages.push({ role: 'user', content: text });
      log.append(bubble('user', text));
      save();
    }
    const el = bubble('assistant', '', { pending: true });
    log.append(el);
    scrollToEnd(true);
    const contentEl = el.querySelector('.msg-content');

    setBusy(true);
    controller = new AbortController();
    let acc = '';
    let raf = 0;
    const paint = () => {
      raf = 0;
      el.classList.remove('pending');
      el.classList.add('streaming');
      contentEl.innerHTML = markdown(acc) ;
      scrollToEnd();
    };

    try {
      const stream = demo ? demoStream(text, controller.signal) : remoteStream(messages, config.endpoint, controller.signal);
      for await (const piece of stream) {
        acc += piece;
        if (!raf) raf = requestAnimationFrame(paint);
      }
      cancelAnimationFrame(raf); paint();
      if (!acc.trim()) throw new Error('Réponse vide du serveur.');
      finish();
    } catch (err) {
      cancelAnimationFrame(raf);
      if (err.name === 'AbortError') {
        if (acc.trim()) { acc += '\n\n*— génération interrompue*'; paint(); finish(); }
        else el.remove();
      } else {
        el.remove();
        log.append(errorBubble(err));
        scrollToEnd(true);
      }
    } finally {
      setBusy(false);
      controller = null;
    }

    function finish() {
      el.classList.remove('streaming', 'pending');
      contentEl.innerHTML = markdown(acc);
      addTools(el, acc);
      messages.push({ role: 'assistant', content: acc });
      save();
    }
  }

  function errorBubble(err) {
    const el = document.createElement('div');
    el.className = 'msg assistant error';
    const offline = err instanceof TypeError || (err.status && [404, 502, 503, 504].includes(err.status));
    const title = offline ? "L'assistant est momentanément indisponible." : 'Une erreur est survenue.';
    const detail = err.status ? `Code ${err.status}${err.detail ? ' · ' + err.detail : ''}` : err.message;
    el.innerHTML = `<div class="msg-avatar" aria-hidden="true"><i></i></div><div class="msg-col"><div class="msg-content"><strong>${esc(title)}</strong><br><small>${esc(detail || '')}</small></div><div class="msg-tools"><button type="button" class="retry">↻ Réessayer</button></div></div>`;
    el.querySelector('.retry').addEventListener('click', () => {
      const last = messages[messages.length - 1];
      if (last?.role === 'user') send(last.content, { retry: true });
    });
    return el;
  }

  function reset() {
    controller?.abort();
    messages = [];
    save();
    renderAll();
    input.focus();
  }

  function load() {
    try { const m = JSON.parse(sessionStorage.getItem(STORE_KEY) || '[]'); return Array.isArray(m) ? m : []; }
    catch { return []; }
  }
  function save() {
    try { sessionStorage.setItem(STORE_KEY, JSON.stringify(messages.slice(-40))); } catch { /* quota / mode privé */ }
  }

  /* --------------------------------------------------------- mode démo */
  function demoReply(q) {
    const s = q.toLowerCase();
    const name = `${profile.firstName} ${profile.lastName}`;
    const freq = new Map();
    projects.forEach((p) => p.stack.forEach((t) => freq.set(t, (freq.get(t) || 0) + 1)));
    const top = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([t]) => t);
    const proj = projects.find((p) => s.includes(p.title.toLowerCase()));
    if (proj) {
      return `**${proj.title}** — ${proj.subtitle}.\n\n${proj.description.join('\n\n')}\n\n**Points clés :**\n${proj.highlights.map((h) => `- ${h}`).join('\n')}\n\nStack : ${proj.stack.map((t) => '`' + t + '`').join(' ')}`;
    }
    if (/comp[ée]tence|stack|techno|sais/.test(s)) {
      return `Voici les technologies que ${name} utilise le plus souvent :\n\n${top.map((t) => `- **${t}** — ${freq.get(t)} projet${freq.get(t) > 1 ? 's' : ''}`).join('\n')}\n\nLe réseau de neurones de la section *Projets* montre comment elles se combinent : survolez un projet pour voir la rétropropagation vers ses compétences.`;
    }
    if (/projet|ambitieux|r[ée]alis/.test(s)) {
      const p = projects[0];
      return `Le projet le plus représentatif est sans doute **${p.title}** : ${p.subtitle.toLowerCase()}.\n\n${p.description[0]}\n\nAu total, le portfolio compte **${projects.length} projets** répartis sur ${Object.keys(domains).length} domaines. Lequel vous intéresse ?`;
    }
    if (/contact|joindre|mail|recrut/.test(s)) {
      return `Le plus simple est d'écrire à **${profile.email}**. Vous trouverez aussi les liens GitHub et LinkedIn dans la section *Contact* en bas de page.`;
    }
    if (/parcours|cv|exp[ée]rience|formation|[ée]tude/.test(s)) {
      return `En résumé :\n\n${profile.facts.map((f) => `- **${f.label}** : ${f.value}`).join('\n')}\n\nLe CV complet est consultable juste sous l'en-tête de la page, en aperçu ou en plein écran.`;
    }
    return `Bonne question ! Ceci est le **mode démo** : les réponses sont simulées localement.\n\nUne fois le backend branché sur \`${config.endpoint}\`, un vrai modèle de langage répondra ici en streaming, avec le contexte de mon parcours et de mes projets.`;
  }

  async function* demoStream(q, signal) {
    await sleep(450 + Math.random() * 400, signal);
    const tokens = demoReply(q).match(/\s*\S+/g) || [];
    for (const t of tokens) { await sleep(14 + Math.random() * 38, signal); yield t; }
  }

  renderAll();
  return { open, close, isOpen, send, ask: (t) => { open(); send(t); } };
}

/* ------------------------------------------------------------------ réseau */
async function* remoteStream(messages, endpoint, signal) {
  const last = messages[messages.length - 1];
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream, application/json;q=0.9, text/plain;q=0.8' },
    body: JSON.stringify({ message: last.content, messages }),
    signal,
  });
  if (!res.ok) {
    let detail = '';
    try { detail = (await res.text()).replace(/<[^>]+>/g, ' ').trim().slice(0, 160); } catch { /* ignore */ }
    const err = new Error(`HTTP ${res.status}`);
    err.status = res.status; err.detail = detail;
    throw err;
  }
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('application/json')) { yield extract(await res.json()); return; }
  if (!res.body) { yield await res.text(); return; }

  const reader = res.body.getReader();
  const dec = new TextDecoder();
  if (!ct.includes('text/event-stream')) {
    for (;;) { const { done, value } = await reader.read(); if (done) break; yield dec.decode(value, { stream: true }); }
    return;
  }
  // Parsing SSE conforme : un événement = lignes `data:` jusqu'à une ligne vide.
  let buf = '';
  let data = [];
  const dispatch = () => {
    if (!data.length) return null;
    const payload = data.join('\n');
    data = [];
    if (payload === '[DONE]') return { done: true };
    try {
      const j = JSON.parse(payload);
      if (j && j.error) throw Object.assign(new Error(j.error.message || String(j.error)), { status: 500 });
      if (typeof j === 'string') return { piece: j };
      if (typeof j !== 'object' || j === null) return { piece: payload };
      return { piece: j.choices?.[0]?.delta?.content ?? j.choices?.[0]?.text ?? j.content ?? j.delta ?? j.text ?? j.token ?? j.response ?? '' };
    } catch (e) {
      if (e.status) throw e;
      return { piece: payload };
    }
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).replace(/\r$/, '');
      buf = buf.slice(i + 1);
      if (line === '') {
        const ev = dispatch();
        if (ev?.done) return;
        if (ev?.piece) yield ev.piece;
      } else if (line.startsWith('data:')) {
        data.push(line.slice(5).replace(/^ /, ''));
      }
    }
  }
  if (buf.startsWith('data:')) data.push(buf.slice(5).replace(/^ /, ''));
  const ev = dispatch();
  if (ev?.piece) yield ev.piece;
}

function extract(j) {
  if (typeof j === 'string') return j;
  if (j?.error) throw Object.assign(new Error(j.error.message || String(j.error)), { status: 500 });
  return j?.reply ?? j?.response ?? j?.answer ?? j?.content ?? j?.text ??
    (typeof j?.message === 'string' ? j.message : j?.message?.content) ??
    j?.choices?.[0]?.message?.content ?? JSON.stringify(j);
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('Aborted', 'AbortError')); }, { once: true });
  });
}

/* ---------------------------------------------------------------- markdown */
function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function inline(s) {
  const codes = [];
  s = esc(s).replace(/`([^`]+)`/g, (_, c) => `\u0001${codes.push(c) - 1}\u0001`);
  s = s
    .replace(/\[([^\]]+)\]\(((?:https?:\/\/|mailto:)[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>')
    .replace(/(^|\s)_([^_\n]+)_(?=\s|$|[.,;:!?])/g, '$1<em>$2</em>');
  return s.replace(/\u0001(\d+)\u0001/g, (_, i) => `<code>${codes[i]}</code>`);
}

export function markdown(src) {
  const blocks = [];
  src = String(src || '').replace(/```[^\n`]*\n?([\s\S]*?)(?:```|$)/g, (_, code) => {
    blocks.push(`<pre><code>${esc(code.replace(/\n$/, ''))}</code></pre>`);
    return `\n\u0000${blocks.length - 1}\u0000\n`;
  });
  const out = [];
  let list = null, para = [];
  const flushPara = () => { if (para.length) { out.push(`<p>${para.map(inline).join('<br>')}</p>`); para = []; } };
  const flushList = () => { if (list) { out.push(`<${list.tag}>${list.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${list.tag}>`); list = null; } };
  for (const raw of src.split('\n')) {
    const line = raw.trimEnd();
    let m;
    if ((m = line.match(/^\u0000(\d+)\u0000$/))) { flushPara(); flushList(); out.push(blocks[+m[1]]); continue; }
    if (!line.trim()) { flushPara(); flushList(); continue; }
    if ((m = line.match(/^(#{1,4})\s+(.*)$/))) { flushPara(); flushList(); out.push(`<h4>${inline(m[2])}</h4>`); continue; }
    if ((m = line.match(/^\s*[-*•]\s+(.*)$/))) { flushPara(); if (!list || list.tag !== 'ul') { flushList(); list = { tag: 'ul', items: [] }; } list.items.push(m[1]); continue; }
    if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) { flushPara(); if (!list || list.tag !== 'ol') { flushList(); list = { tag: 'ol', items: [] }; } list.items.push(m[1]); continue; }
    if ((m = line.match(/^>\s?(.*)$/))) { flushPara(); flushList(); out.push(`<blockquote>${inline(m[1])}</blockquote>`); continue; }
    flushList();
    para.push(line);
  }
  flushPara(); flushList();
  return out.join('');
}
