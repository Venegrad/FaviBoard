// These local icons cover the example sites until Chrome knows the actual favicon.
const examples = new Map([
  ['mail.google.com', 'gmail'],
  ['www.youtube.com', 'youtube'],
  ['github.com', 'github'],
  ['noaiblogs.com', 'noaiblogs'],
  ['open.spotify.com', 'spotify'],
  ['web.telegram.org', 'telegram'] // Also cover boards saved with the earlier defaults.
]);

let placeholder;
let revision = Date.now();
// Reuse the decoded artwork and contrast result when a row re-enters the
// viewport. Keep only detached prototypes, never removed tiles or listeners.
const icons = new Map();
const maxIcons = 192;

function favicon(address, size) {
  const url = new URL(chrome.runtime.getURL('_favicon/'));
  url.searchParams.set('pageUrl', address);
  url.searchParams.set('size', size);
  url.searchParams.set('fallbackToHost', '1');
  url.searchParams.set('v', revision);
  return url.href;
}

// Chrome returns a raster image, even for an SVG with light and dark variants.
// Sample it once. Leave colored artwork and solid square backgrounds alone.
const size = 32;
const sampler = new OffscreenCanvas(size, size).getContext('2d', { willReadFrequently: true });

function pixels(image) {
  sampler.clearRect(0, 0, size, size);
  sampler.drawImage(image, 0, 0, size, size);
  return sampler.getImageData(0, 0, size, size).data;
}

function iconTone(data) {
  let transparent = 0;
  let colored = 0;
  let visible = 0;
  let darkEdges = 0;
  let lightEdges = 0;
  let edges = 0;
  // Sample the outside of the mark so that a cutout or a white center does
  // not determine its contrast with the tile.
  for (let y = 0; y < size; y++) {
    let first, last;
    for (let x = 0; x < size; x++) {
      const i = 4 * (y * size + x);
      if (data[i + 3] < 32) transparent++;
      if (data[i + 3] < 128) continue;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (Math.max(r, g, b) - Math.min(r, g, b) > 22) colored++;
      visible++;
      last = (r + g + b) / 3;
      first ??= last;
    }
    if (first === undefined) continue;
    for (const value of [first, last]) {
      edges++;
      if (value < 100) darkEdges++;
      if (value > 170) lightEdges++;
    }
  }
  if (transparent < 0.04 * size * size || visible < 12 || colored > visible * 0.01) return;
  if (darkEdges > edges * 0.85) return 'dark';
  if (lightEdges > edges * 0.85) return 'light';
}

function adapt(image, data = pixels(image)) {
  const tone = iconTone(data);
  if (tone) image.dataset.ink = tone;
  else delete image.dataset.ink;
}

function adaptOnLoad(image) {
  image.onload = () => {
    if (image.isConnected) adapt(image);
  };
}

function load(address) {
  const image = new Image();
  image.alt = '';
  image.draggable = false;
  image.src = favicon(address, 64);
  return image.decode().then(() => image);
}

async function readIcon(address) {
  // A cache miss can be a successful response with Chrome's default globe.
  placeholder ??= load('https://faviboard.invalid/').then(pixels);
  const [image, empty] = await Promise.all([load(address), placeholder]);
  const data = pixels(image);
  if (data.every((value, i) => value === empty[i])) return;
  adapt(image, data);
  return image;
}

async function updateIcon(box, address) {
  const request = revision;
  const pending = icons.get(address) || readIcon(address).catch(() => null);
  icons.delete(address);
  icons.set(address, pending);
  if (icons.size > maxIcons) icons.delete(icons.keys().next().value);
  const image = await pending;
  if (image && box.isConnected && request === revision) box.replaceChildren(image.cloneNode());
}

export function siteIcon(site) {
  const box = document.createElement('span');
  box.className = 'site-icon';
  box.setAttribute('aria-hidden', 'true');
  box.dataset.url = site.url;
  const host = new URL(site.url).hostname;
  const logo = examples.get(host);
  if (logo) {
    const image = new Image();
    image.alt = '';
    image.draggable = false;
    adaptOnLoad(image);
    image.src = '../assets/sites/' + logo + '.svg';
    box.append(image);
  } else {
    box.textContent = Array.from(site.title)[0]?.toUpperCase() || host[0].toUpperCase();
    box.classList.add('initial');
  }
  updateIcon(box, site.url);
  return box;
}

export function listIcon(address) {
  const image = new Image(18, 18);
  image.loading = 'lazy';
  image.alt = '';
  adaptOnLoad(image);
  image.src = favicon(address, 32);
  return image;
}

export function refreshIcons() {
  revision = Date.now();
  placeholder = undefined;
  icons.clear();
  for (const box of document.querySelectorAll('.site-icon')) updateIcon(box, box.dataset.url);
}
