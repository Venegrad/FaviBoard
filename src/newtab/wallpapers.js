import { $, t, button, element, icon } from '../shared/common.js';

export const defaultWallpaper = 'orbit';
export const presets = [defaultWallpaper, 'citadel', 'sanctuary', 'coast', 'peaks', 'dunes', 'lanterns', 'blossoms', 'silk'];

// Read the selection and change the gallery in the same transaction across tabs.
// Version 0.3 stored a single WebP under "background". Keep that blob in place.
function imageStore(mode, operation) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('FaviBoard', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('images');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('images', mode);
      const images = tx.objectStore('images');
      const legacy = images.getKey('background');
      const gallery = images.get('gallery');
      let result;
      gallery.onsuccess = () => {
        const state = gallery.result ?? {
          selected: legacy.result ?? defaultWallpaper,
          uploads: legacy.result ? [legacy.result] : []
        };
        // Older profiles may still point to the retired SVG after a reset.
        if (state.selected === 'landscape') state.selected = defaultWallpaper;
        try {
          result = operation(images, state);
          if (mode === 'readwrite') images.put(state, 'gallery');
        } catch (error) {
          tx.abort();
          reject(error);
        }
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}

function encode(bitmap, maxSize, quality) {
  const width = bitmap.naturalWidth || bitmap.width;
  const height = bitmap.naturalHeight || bitmap.height;
  const scale = Math.min(1, maxSize / Math.max(width, height));
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(width * scale)),
                                     Math.max(1, Math.round(height * scale)));
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.convertToBlob({ type: 'image/webp', quality });
}

// An imported display copy is already WebP. Decode it to validate the image
// and rebuild the thumbnail, but avoid recompressing the same picture.
export async function prepareImage(file, imported = false) {
  const bitmap = await createImageBitmap(file);
  try {
    const keep = imported && Math.max(bitmap.width, bitmap.height) <= 2048;
    const photo = keep ? file : await encode(bitmap, 2048, 0.86);
    const thumbnail = await encode(bitmap, 320, 0.86);
    return { photo, thumbnail };
  } finally {
    bitmap.close();
  }
}

// Only open the old, larger blob on a cache miss. Upgrades keep the older
// gallery intact, including the single "background" image from version 0.3.
function readImage(images, id, prefix) {
  const request = images.get(prefix + id);
  const photo = {};
  request.onsuccess = () => {
    if (request.result) photo.blob = request.result;
    else {
      const previous = images.get(id);
      previous.onsuccess = () => { photo.blob = previous.result; photo.legacy = true; };
    }
  };
  return photo;
}

export function readGallery() {
  return imageStore('readonly', (images, state) => ({
    selected: state.selected,
    uploads: state.uploads.map(id => ({ id, photo: readImage(images, id, 'display:') }))
  }));
}

// Only add new keys. If the board exceeds Chrome's quota, roll back just
// those keys without replacing edits made by another tab in the meantime.
export async function importGallery(previous, additions, selected, saveBoard) {
  if (!additions.length && selected === previous.selected) return saveBoard();
  await imageStore('readwrite', (images, state) => {
    if (state.selected !== previous.selected || state.uploads.length !== previous.uploads.length ||
        previous.uploads.some(({ id }, i) => state.uploads[i] !== id)) throw new Error('Gallery changed');
    for (const { id, photo, thumbnail } of additions) {
      images.add(photo, 'display:' + id);
      images.add(thumbnail, 'thumb:' + id);
      state.uploads.push(id);
    }
    state.selected = selected;
  });
  try {
    await saveBoard();
  } catch (error) {
    const added = new Set(additions.map(item => item.id));
    await imageStore('readwrite', (images, state) => {
      state.uploads = state.uploads.filter(id => !added.has(id));
      for (const id of added) {
        images.delete('display:' + id);
        images.delete('thumb:' + id);
      }
      if (state.selected === selected || added.has(state.selected)) state.selected = previous.selected;
    });
    throw error;
  }
}

async function cacheLegacy(id, layer, blob) {
  await navigator.locks.request('faviboard-photo-' + id, { ifAvailable: true }, async lock => {
    if (!lock) return;
    const large = Math.max(layer.naturalWidth, layer.naturalHeight) > 2048;
    const photo = large ? await encode(layer, 2048, 0.86) : blob;
    const thumbnail = await encode(layer, 320, 0.86);
    await imageStore('readwrite', (images, state) => {
      if (!state.uploads.includes(id)) return;
      images.put(photo, 'display:' + id);
      images.put(thumbnail, 'thumb:' + id);
    });
  });
}

function choice(id, label, src, select) {
  const tile = element('button', 'wallpaper');
  tile.type = 'button';
  tile.dataset.wallpaper = id;
  tile.title = tile.ariaLabel = label;
  tile.ariaPressed = 'false';
  const image = new Image();
  image.alt = '';
  image.loading = 'lazy';
  image.src = src;
  tile.append(image, icon('check'));
  tile.onclick = () => select(id);
  return tile;
}

function gallery(field, select, onUpload, onRemove) {
  const [builtins, uploads] = field.querySelectorAll('.wallpapers');
  const picker = field.querySelector('input[type=file]');
  const choose = field.querySelector('.upload');
  const error = field.querySelector('.image-error');
  const previews = new Map();
  let errorKey;
  for (const id of presets) {
    builtins.append(choice(id, t('wallpaper_' + id), '../assets/wallpapers/thumbs/' + id + '.webp', select));
  }
  choose.onclick = () => picker.click();
  picker.onchange = () => {
    const files = Array.from(picker.files);
    picker.value = '';
    if (files.length) onUpload(files);
  };

  function labelUpload(tile, number) {
    tile.firstChild.title = tile.firstChild.ariaLabel = t('myImage', number);
    if (onRemove) tile.lastChild.ariaLabel = t('removeMyImage', number);
  }

  function showUploads(items) {
    const ids = new Set(items.map(item => item.id));
    for (const [id, tile] of previews) {
      if (ids.has(id)) continue;
      URL.revokeObjectURL(tile.querySelector('img').src);
      tile.remove();
      previews.delete(id);
    }
    for (const [index, { id, thumbnail }] of items.entries()) {
      let tile = previews.get(id);
      if (!tile) {
        if (!thumbnail?.blob) continue;
        const src = URL.createObjectURL(thumbnail.blob);
        tile = element('div', 'uploaded-wallpaper');
        tile.append(choice(id, '', src, select));
        if (onRemove) tile.append(button('close', '', () => onRemove(id, src)));
        previews.set(id, tile);
        uploads.append(tile);
      }
      labelUpload(tile, index + 1);
    }
    uploads.parentElement.hidden = !previews.size;
  }
  const dialog = field.closest('dialog');
  dialog.addEventListener('close', () => {
    if (!dialog.open) showUploads([]);
  });

  return {
    get visible() { return dialog.open && !field.hidden; },
    translate() {
      for (const tile of builtins.children) {
        tile.title = tile.ariaLabel = t('wallpaper_' + tile.dataset.wallpaper);
      }
      let number = 0;
      for (const tile of uploads.children) labelUpload(tile, ++number);
      if (errorKey) error.textContent = t(errorKey);
      if (choose.disabled) choose.querySelector('span').textContent = t('loading');
    },
    read(images, ids) {
      return ids.map(id => ({ id, thumbnail: previews.has(id) ? null : readImage(images, id, 'thumb:') }));
    },
    showUploads,
    mark(id) {
      for (const tile of field.querySelectorAll('[data-wallpaper]')) {
        tile.ariaPressed = String(tile.dataset.wallpaper === id);
      }
    },
    message(key) {
      errorKey = key;
      error.hidden = !key;
      error.textContent = key ? t(key) : '';
    },
    busy(value) {
      field.inert = choose.disabled = value;
      choose.querySelector('span').textContent = t(value ? 'loading' : 'chooseBackground');
    },
    reveal(id) { previews.get(id)?.scrollIntoView({ block: 'nearest' }); }
  };
}

export function setupBackground(onRemoved) {
  const backdrop = $('#backdrop');
  const reset = $('#reset-background');
  const inherit = $('#inherit-background');
  const confirmation = $('#remove-background');
  const channel = new BroadcastChannel('faviboard-background');
  const recent = new Map();
  const general = gallery($('#preferences .background-field'), select, files => upload(files, general), (id, src) => {
    deleting = id;
    confirmation.querySelector('img').src = src;
    confirmation.showModal();
  });
  const group = gallery($('#group-background'), chooseGroup, files => upload(files, group));
  let current, deleting, draft, override;
  let generation = 0;
  let editorSession = 0;

  function chooseGroup(id) {
    draft = id;
    inherit.ariaPressed = String(!id);
    group.mark(id);
  }

  function forget(id) {
    const layer = recent.get(id);
    if (layer?.src?.startsWith('blob:')) URL.revokeObjectURL(layer.src);
    recent.delete(id);
  }

  async function show(id, photo, revision) {
    if (current === id) return;
    let layer = recent.get(id);
    if (!layer) {
      layer = new Image();
      layer.alt = '';
      layer.className = 'background-photo';
      layer.src = photo ? URL.createObjectURL(photo.blob) : '../assets/wallpapers/' + id + '.webp';
      try {
        await layer.decode();
      } catch (error) {
        if (photo) URL.revokeObjectURL(layer.src);
        throw error;
      }
      if (revision !== generation) {
        if (photo) URL.revokeObjectURL(layer.src);
        return;
      }
      // The current frame is ready. Build a smaller copy once, off the critical path.
      if (photo?.legacy) {
        requestIdleCallback(() => cacheLegacy(id, layer, photo.blob).catch(() => {
          // A full disk should not prevent displaying the existing image.
        }), { timeout: 1200 });
      }
    }
    backdrop.replaceChildren(layer);
    current = id;
    recent.delete(id);
    recent.set(id, layer);
    if (recent.size > 3) forget(recent.keys().next().value);
  }

  async function refresh() {
    const revision = ++generation;
    const picker = group.visible ? group : general;
    try {
      const { selected, photo, items, state, hasOverride } = await imageStore('readonly', (images, state) => {
        const hasOverride = presets.includes(override) || state.uploads.includes(override);
        const selected = hasOverride ? override : state.selected;
        return {
          state, selected, hasOverride,
          photo: !recent.has(selected) && state.uploads.includes(selected) ? readImage(images, selected, 'display:') : null,
          items: picker.visible ? picker.read(images, state.uploads) : null
        };
      });
      if (revision !== generation) return;
      for (const id of recent.keys()) {
        if (!presets.includes(id) && !state.uploads.includes(id)) forget(id);
      }
      if (items && picker.visible) {
        picker.showUploads(items);
        if (picker === group) {
          chooseGroup(presets.includes(draft) || state.uploads.includes(draft) ? draft : undefined);
        } else {
          general.mark(state.selected);
          reset.disabled = state.selected === defaultWallpaper;
          $('#background-override').hidden = !hasOverride;
        }
      }
      await show(selected, photo, revision);
    } catch {
      if (revision === generation) picker.message('backgroundError');
    }
  }

  async function change(update) {
    general.message();
    try {
      await imageStore('readwrite', update);
      channel.postMessage('changed');
      return true;
    } catch {
      general.message('failed');
      return false;
    } finally {
      await refresh();
    }
  }

  function select(id) {
    change((images, state) => {
      if (presets.includes(id) || state.uploads.includes(id)) state.selected = id;
    });
  }

  async function upload(files, picker) {
    const session = editorSession;
    picker.message();
    picker.busy(true);
    if (picker === group) $('#save').disabled = true;
    let last, failure;
    // Keep peak memory bounded even when the user selects multiple 4K files.
    for (const file of files) {
      let image;
      try {
        image = await prepareImage(file);
      } catch {
        failure = 'backgroundError';
        continue;
      }
      try {
        const id = crypto.randomUUID();
        await imageStore('readwrite', (images, state) => {
          images.put(image.photo, 'display:' + id);
          images.put(image.thumbnail, 'thumb:' + id);
          state.uploads.push(id);
          if (picker === general) state.selected = id;
        });
        last = id;
      } catch {
        failure = 'failed';
        break;
      }
    }
    if (last) {
      if (picker === group && session === editorSession && group.visible) chooseGroup(last);
      channel.postMessage('changed');
      await refresh();
    }
    if (failure) picker.message(failure);
    picker.busy(false);
    if (picker === group && session === editorSession) $('#save').disabled = false;
    if (last && picker.visible) picker.reveal(last);
  }

  inherit.onclick = () => chooseGroup();
  $('#editor').addEventListener('close', () => {
    if ($('#editor').open) return;
    editorSession++;
    $('#save').disabled = false;
  });
  reset.onclick = () => select(defaultWallpaper);
  $('#confirm-remove-background').onclick = async () => {
    const id = deleting;
    confirmation.close();
    const removed = await change((images, state) => {
      if (!state.uploads.includes(id)) return;
      state.uploads = state.uploads.filter(key => key !== id);
      images.delete(id);
      images.delete('display:' + id);
      images.delete('thumb:' + id);
      if (state.selected === id) state.selected = defaultWallpaper;
    });
    if (removed) await onRemoved(id);
  };
  confirmation.onclose = () => confirmation.querySelector('img').removeAttribute('src');
  channel.onmessage = refresh;
  window.addEventListener('pageshow', event => {
    if (event.persisted) refresh();
  });
  return {
    refresh,
    imported() {
      channel.postMessage('changed');
      return refresh();
    },
    translate() {
      general.translate();
      group.translate();
    },
    setGroup(id) {
      if (generation && override === id) return;
      override = id;
      refresh();
    },
    editGroup(id) {
      editorSession++;
      group.message();
      chooseGroup(id);
      refresh();
    },
    get groupChoice() { return draft; }
  };
}
