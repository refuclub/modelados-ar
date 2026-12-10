const screens = {
  intro: document.getElementById('intro'),
  menu: document.getElementById('menu'),
  viewer: document.getElementById('viewer'),
};
const list = document.getElementById('list');
const menuStatus = document.getElementById('menu-status');
const mv = document.getElementById('mv');
const viewerTitle = document.getElementById('viewer-title');
const viewerNote = document.getElementById('viewer-note');
const progressFill = document.getElementById('progress-fill');

let models = [];

async function fetchList(source) {
  try {
    const res = await fetch(source, { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) return data;
    }
  } catch {}
  return null;
}

// El menú sale del panel (/admin, catálogo en Vercel Blob). models/catalog.json solo se usa
// si la API no responde, por ejemplo con un servidor estático en local.
async function loadCatalog() {
  const panel = await fetchList('/api/models');
  if (panel) return panel;
  const repo = await fetchList('models/catalog.json');
  if (!repo) throw new Error('Sin catálogo');
  return repo;
}

function show(name) {
  for (const [key, el] of Object.entries(screens)) el.hidden = key !== name;
  window.scrollTo(0, 0);
}

function renderMenu() {
  list.replaceChildren(
    ...models.map((model) => {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = `#m/${encodeURIComponent(model.id)}`;

      const thumb = document.createElement('model-viewer');
      thumb.className = 'thumb';
      thumb.src = model.url;
      thumb.loading = 'lazy';
      thumb.setAttribute('interaction-prompt', 'none');
      // Misma vista de frente con la que arranca el visor (antes 30° girada)
      thumb.setAttribute('camera-orbit', model.cameraOrbit || '0deg 75deg auto');
      if (model.cameraTarget) thumb.setAttribute('camera-target', model.cameraTarget);
      if (model.cameraOrbit) thumb.setAttribute('min-camera-orbit', 'auto auto 1m');
      thumb.setAttribute('aria-hidden', 'true');
      // Sin animación, el gato se ve en su pose de reposo (girado 90°). La miniatura muestra
      // el primer fotograma de la animación, que es como arranca el visor.
      thumb.autoplay = true;
      thumb.addEventListener('load', () => {
        thumb.pause();
        thumb.currentTime = 0;
      }, { once: true });

      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = model.name;

      a.append(thumb, name);
      li.append(a);
      return li;
    })
  );
  menuStatus.textContent = models.length ? '' : 'todavía no hay esculturas disponibles.';
}

function openModel(id) {
  const model = models.find((m) => m.id === id);
  if (!model) return route('#menu');
  viewerTitle.textContent = model.name;
  viewerNote.hidden = true;
  if (mv.src !== new URL(model.url, location.href).href) mv.src = model.url;
  // Con un .usdz propio, Quick Look (iPhone) conserva las animaciones
  if (model.iosUrl) mv.setAttribute('ios-src', model.iosUrl);
  else mv.removeAttribute('ios-src');
  // Encuadre propio para escenas que flotan sobre el suelo (el hueco solo cuenta en RA)
  const framing = [
    ['camera-target', model.cameraTarget],
    ['camera-orbit', model.cameraOrbit],
    // Las anclas invisibles agrandan la caja del modelo y el visor alejaría la cámara
    ['min-camera-orbit', model.cameraOrbit && 'auto auto 1m'],
    ['max-camera-orbit', model.cameraOrbit && 'auto auto 60m'],
  ];
  for (const [attr, value] of framing) {
    if (value) mv.setAttribute(attr, value);
    else mv.removeAttribute(attr);
  }
  mv.alt = model.name;
  show('viewer');
}

function route(hash = location.hash) {
  if (hash !== location.hash) {
    location.hash = hash;
    return;
  }
  if (hash.startsWith('#m/')) openModel(decodeURIComponent(hash.slice(3)));
  else if (hash === '#menu') show('menu');
  else show('intro');
}

function note(text) {
  viewerNote.textContent = text;
  viewerNote.hidden = !text;
}

mv.addEventListener('progress', (e) => {
  progressFill.style.transform = `scaleX(${e.detail.totalProgress})`;
  progressFill.parentElement.classList.toggle('done', e.detail.totalProgress >= 1);
});

// Marcador del suelo (scripts/marcador.py): ayuda a encontrar las figuras que flotan.
// En RA de Android se ve unos segundos tras colocar el modelo y se desvanece para siempre.
// Quick Look no ejecuta este código: allí lo oculta la animación del propio .usdz.
const MARKER_MATERIALS = ['marcador'];
const MARKER_VISIBLE_MS = 4000;
const MARKER_FADE_MS = 500;
let markerTimer = null;

function fadeOutMarker() {
  const materials = (mv.model?.materials || []).filter((m) => MARKER_MATERIALS.includes(m.name));
  const from = materials.map((m) => [[...m.pbrMetallicRoughness.baseColorFactor], [...m.emissiveFactor]]);
  let start = null;
  const step = (now) => {
    start ??= now;
    const k = Math.min(1, Math.max(0, 1 - (now - start) / MARKER_FADE_MS));
    // El brillo (emisivo) se suma aunque la opacidad sea 0: se apagan los dos a la vez
    materials.forEach((m, i) => {
      const [[r, g, b, a], emissive] = from[i];
      m.pbrMetallicRoughness.setBaseColorFactor([r, g, b, a * k]);
      m.setEmissiveFactor(emissive.map((c) => c * k));
    });
    if (k > 0) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

mv.addEventListener('load', () => {
  clearTimeout(markerTimer);
  markerTimer = null;
  if (!mv.canActivateAR) note('abre esta página en un móvil compatible para verla en tu espacio.');
});

mv.addEventListener('ar-status', (e) => {
  if (e.detail.status === 'object-placed' && !markerTimer) {
    markerTimer = setTimeout(fadeOutMarker, MARKER_VISIBLE_MS);
  }
  if (e.detail.status === 'failed') {
    note('no se pudo detectar el suelo. prueba con más luz o sobre una superficie con textura.');
  }
});

document.getElementById('start').addEventListener('click', () => route('#menu'));
window.addEventListener('hashchange', () => route());

try {
  models = await loadCatalog();
} catch {
  menuStatus.textContent = 'no se pudo cargar el catálogo.';
}
renderMenu();
route();
