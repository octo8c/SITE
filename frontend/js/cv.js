/* Section CV : aperçu du PDF dans une « feuille » 3D inclinable, visionneuse
   plein écran, et zone de dépôt (aperçu local) si le fichier est absent. */

export async function initCV(cfg, { toast } = {}) {
  const $ = (s) => document.querySelector(s);
  const card = $('#cv-card');
  const paper = $('#cv-paper');
  const drop = $('#cv-drop');
  const fileInput = $('#cv-file');
  const status = $('#cv-status');
  const btnDownload = $('#cv-download');
  const btnOpen = $('#cv-open');
  const viewer = $('#cv-viewer');
  const viewerFrame = $('#cv-viewer-frame');
  const viewerDl = $('#cv-viewer-download');
  const viewerTab = $('#cv-viewer-tab');

  let current = null;

  /* Inclinaison 3D + reflet qui suit le pointeur */
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduced) {
    let raf = 0, tx = 0, ty = 0, gx = 50, gy = 30;
    const apply = () => {
      raf = 0;
      card.style.setProperty('--rx', `${ty}deg`);
      card.style.setProperty('--ry', `${tx}deg`);
      card.style.setProperty('--gx', `${gx}%`);
      card.style.setProperty('--gy', `${gy}%`);
    };
    card.addEventListener('pointermove', (e) => {
      const r = card.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
      tx = (px - 0.5) * 12; ty = (0.5 - py) * 9; gx = px * 100; gy = py * 100;
      if (!raf) raf = requestAnimationFrame(apply);
    });
    card.addEventListener('pointerleave', () => { tx = ty = 0; gx = 50; gy = 30; if (!raf) raf = requestAnimationFrame(apply); });
  }

  function setButtons(url, name, local) {
    [btnDownload, viewerDl].forEach((a) => { a.href = url; a.download = name; });
    viewerTab.href = url;
    [btnDownload, btnOpen].forEach((b) => { b.removeAttribute('aria-disabled'); b.tabIndex = 0; });
    status.innerHTML = local
      ? '<i class="dot warn"></i>Aperçu local — non publié'
      : `<i class="dot"></i>${name} · disponible`;
  }

  function mount(url, { name = cfg.fileName, local = false } = {}) {
    current = url;
    paper.querySelector('iframe')?.remove();
    const frame = document.createElement('iframe');
    frame.title = 'Aperçu du CV';
    frame.loading = 'lazy';
    frame.tabIndex = -1;
    frame.src = `${url}#toolbar=0&navpanes=0&scrollbar=0&view=FitH`;
    frame.addEventListener('load', () => paper.classList.add('loaded'), { once: true });
    paper.prepend(frame);
    card.classList.remove('empty');
    drop.hidden = true;
    setButtons(url, name, local);
  }

  function showDrop() {
    card.classList.add('empty');
    drop.hidden = false;
    [btnDownload, btnOpen].forEach((b) => { b.setAttribute('aria-disabled', 'true'); b.tabIndex = -1; });
    status.innerHTML = `<i class="dot off"></i>Aucun CV trouvé à <code>${cfg.url}</code>`;
  }

  /* Visionneuse plein écran */
  function openViewer() {
    if (!current) return;
    viewerFrame.src = `${current}#view=FitH`;
    viewer.hidden = false;
    requestAnimationFrame(() => viewer.classList.add('open'));
    document.body.classList.add('no-scroll');
    viewer.querySelector('[data-viewer-close]').focus();
  }
  function closeViewer() {
    viewer.classList.remove('open');
    document.body.classList.remove('no-scroll');
    setTimeout(() => { viewer.hidden = true; viewerFrame.src = 'about:blank'; }, 350);
    btnOpen.focus({ preventScroll: true });
  }
  btnOpen.addEventListener('click', (e) => { e.preventDefault(); if (current) openViewer(); });
  btnDownload.addEventListener('click', (e) => { if (!current) e.preventDefault(); });
  paper.addEventListener('click', () => current && openViewer());
  viewer.querySelectorAll('[data-viewer-close]').forEach((b) => b.addEventListener('click', closeViewer));
  viewer.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeViewer(); } });

  /* Dépôt local d'un PDF (prévisualisation uniquement) */
  const accept = (file) => {
    if (!file || file.type !== 'application/pdf') { toast?.('Déposez un fichier PDF'); return; }
    mount(URL.createObjectURL(file), { name: file.name, local: true });
    toast?.('Aperçu local chargé — placez le fichier dans frontend/' + cfg.url + ' pour le publier');
  };
  fileInput.addEventListener('change', () => accept(fileInput.files[0]));
  ['dragenter', 'dragover'].forEach((t) => card.addEventListener(t, (e) => { e.preventDefault(); card.classList.add('dragging'); }));
  ['dragleave', 'drop'].forEach((t) => card.addEventListener(t, (e) => { e.preventDefault(); card.classList.remove('dragging'); }));
  card.addEventListener('drop', (e) => accept(e.dataTransfer.files[0]));

  /* Le fichier existe-t-il ? (un serveur SPA peut renvoyer index.html en 200) */
  try {
    const r = await fetch(cfg.url, { method: 'HEAD', cache: 'no-cache' });
    const ct = (r.headers.get('content-type') || '').toLowerCase();
    if (r.ok && !ct.includes('text/html')) mount(cfg.url);
    else showDrop();
  } catch {
    showDrop();
  }
}
