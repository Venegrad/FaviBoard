import { HOME, initialBoard, storage, withBoardLock } from '../shared/board.js';
import { $, t, parseAddress } from '../shared/common.js';
import { defaultWallpaper, importGallery, prepareImage, presets, readGallery } from './wallpapers.js';

const format = 'FaviBoard';
const version = 1;
const webp = 'data:image/webp;base64,';

function dataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function exportLinks() {
  const [{ board }, gallery] = await withBoardLock(() =>
    Promise.all([storage.get({ board: initialBoard }), readGallery()]));
  const images = [];
  for (const { id, photo } of gallery.uploads) {
    images.push({ id, data: await dataURL(photo.blob) });
  }
  const file = {
    format, version,
    groups: board.groups.map(({ id, title, background }) => ({ id, title, background })),
    sites: board.sites.map(({ group, title, url }) => ({ group, title, url })),
    background: gallery.selected, images
  };
  const link = document.createElement('a');
  link.download = 'FaviBoard-' + new Date().toISOString().slice(0, 10) + '.json';
  link.href = URL.createObjectURL(new Blob([JSON.stringify(file)], { type: 'application/json' }));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

function check(valid) {
  if (!valid) throw new Error('Invalid FaviBoard file');
}
const text = value => typeof value === 'string' && value.trim().length > 0;

export async function parseFile(file) {
  const data = JSON.parse(await file.text());
  check(data.format === format && data.version === version && Array.isArray(data.groups) &&
    Array.isArray(data.sites) && Array.isArray(data.images));
  const backgrounds = new Set(presets);
  for (const { id, data: source } of data.images) {
    check(text(id) && !backgrounds.has(id) && typeof source === 'string' && source.startsWith(webp));
    backgrounds.add(id);
  }
  check(backgrounds.has(data.background));
  const groups = new Set();
  const titles = new Set();
  for (const { id, title, background } of data.groups) {
    check(text(id) && !groups.has(id) && (background === undefined || backgrounds.has(background)));
    if (id !== HOME) {
      check(text(title) && title.length <= 80 && !titles.has(title.toLowerCase()));
      titles.add(title.toLowerCase());
    }
    groups.add(id);
  }
  check(groups.has(HOME));
  for (const site of data.sites) {
    check(groups.has(site.group) && text(site.title) && text(site.url) && /^https?:\/\//i.test(site.url));
    const url = parseAddress(site.url);
    check(url);
    site.url = url.href;
  }
  // Validate all images before either store is touched. Never use file-supplied
  // data URLs as DOM sources or imported IDs as local database keys.
  for (const image of data.images) {
    const bytes = atob(image.data.slice(webp.length));
    check(bytes.startsWith('RIFF') && bytes.slice(8, 12) === 'WEBP');
    const buffer = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) buffer[i] = bytes.charCodeAt(i);
    const blob = new Blob([buffer], { type: 'image/webp' });
    image.restored = await prepareImage(blob, true);
    if (image.restored.photo !== blob) image.data = await dataURL(image.restored.photo);
  }
  return data;
}

// Merge by group name and by the complete shortcut within that group. Counting
// occurrences preserves deliberate duplicates but makes a repeat import a no-op.
export function mergeBoard(board, data, backgroundFor) {
  const byName = new Map(board.groups.filter(g => g.id !== HOME).map(g => [g.title.toLowerCase(), g]));
  const home = board.groups.find(g => g.id === HOME);
  const destinations = new Map();
  for (const { id, title, background } of data.groups) {
    let group = id === HOME ? home : byName.get(title.toLowerCase());
    if (!group) {
      group = { id: crypto.randomUUID(), title };
      board.groups.push(group);
    }
    if (background && !group.background) group.background = backgroundFor(background);
    destinations.set(id, group.id);
  }

  const key = ({ group, url, title }) => JSON.stringify([group, url, title]);
  const existing = new Map();
  for (const site of board.sites) {
    const id = key(site);
    existing.set(id, (existing.get(id) || 0) + 1);
  }
  for (const { group, title, url } of data.sites) {
    const site = { group: destinations.get(group), title, url };
    const id = key(site);
    if (existing.get(id)) existing.set(id, existing.get(id) - 1);
    else board.sites.push({ ...site, id: crypto.randomUUID() });
  }
  return board;
}

async function importLinks(data) {
  await withBoardLock(async () => {
    const [saved, gallery] = await Promise.all([storage.get('board'), readGallery()]);
    const known = new Map();
    if (data.images.length) {
      for (const { id, photo } of gallery.uploads) known.set(await dataURL(photo.blob), id);
    }
    const additions = [];
    const ids = new Map();
    for (const image of data.images) {
      if (!known.has(image.data)) {
        const id = crypto.randomUUID();
        additions.push({ id, ...image.restored });
        known.set(image.data, id);
      }
      ids.set(image.id, known.get(image.data));
    }
    const backgroundFor = id => ids.get(id) ?? id;
    // The five examples are placeholders until the user first saves a board.
    const board = mergeBoard(saved.board ?? { groups: [{ id: HOME }], sites: [] }, data, backgroundFor);
    const selected = !saved.board && !gallery.uploads.length && gallery.selected === defaultWallpaper
      ? backgroundFor(data.background) : gallery.selected;
    await importGallery(gallery, additions, selected, () => storage.set({ board }));
  });
}

export function setupTransfer(backgrounds) {
  const download = $('#export-links');
  const upload = $('#import-links');
  const picker = $('#links-file');
  const status = $('#transfer-status');
  function message(key, error = false) {
    status.hidden = !key;
    status.classList.toggle('error', error);
    status.dataset.text = key || 'loading';
    status.textContent = key ? t(key) : '';
    download.disabled = upload.disabled = key === 'loading';
    if (key && !download.disabled) status.scrollIntoView({ block: 'nearest' });
  }
  download.onclick = async () => {
    message('loading');
    try {
      await exportLinks();
      message();
    } catch {
      message('exportFailed', true);
    }
  };
  upload.onclick = () => picker.click();
  picker.onchange = async () => {
    const [file] = picker.files;
    picker.value = '';
    if (!file) return;
    message('loading');
    let data;
    try {
      data = await parseFile(file);
    } catch {
      return message('invalidFile', true);
    }
    try {
      await importLinks(data);
      await backgrounds.imported();
      message('imported');
    } catch {
      message('failed', true);
    }
  };
  $('#preferences').addEventListener('close', () => {
    if (!download.disabled) message();
  });
}
