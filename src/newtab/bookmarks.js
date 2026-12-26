import { $, t, button, element, icon, notice } from '../shared/common.js';
import { setupSelect } from './select.js';

const writable = node => !node.unmodifiable && node.folderType !== 'managed';
const movable = node => writable(node) && !node.folderType && node.parentId && node.parentId !== '0';

// Check the whole subtree, including unsupported URLs and items hidden by search.
// Opening or visiting a bookmark in another tab does not change the selection.
function unchanged(node, previous) {
  return node && movable(node) && node.id === previous.id && node.parentId === previous.parentId &&
    node.title === previous.title && node.url === previous.url &&
    node.children?.length === previous.children?.length &&
    (!node.children || node.children.every((child, i) => unchanged(child, previous.children[i])));
}

export async function deleteBookmark(item) {
  const [latest] = await chrome.bookmarks.getSubTree(item.id);
  if (!unchanged(latest, item)) return notice('changed');
  if (item.children?.length) await chrome.bookmarks.removeTree(item.id);
  else await chrome.bookmarks.remove(item.id);
}

export function folderContents(folder) {
  let bookmarks = 0, folders = 0;
  function count(items) {
    for (const item of items) {
      if (item.children) {
        folders++;
        count(item.children);
      } else bookmarks++;
    }
  }
  count(folder.children);
  const number = new Intl.NumberFormat(document.documentElement.lang);
  return t('bookmarks') + ' ' + number.format(bookmarks) + '  ·  ' + t('folders') + ' ' + number.format(folders);
}

export function setupBookmarks(list, pageRow, remove, refresh) {
  const dialog = $('#folder-editor');
  const name = $('#folder-name');
  const create = $('#create-folder');
  const add = $('#new-folder');
  const parent = setupSelect($('#parent-folder'), folder => folder.path);
  const nodes = new Map();
  const expanded = new Set();
  let folders = [], reveal, source, target, hoverTimer;
  let initialized = false;

  function openFolder(parentId) {
    if (!folders.length || dialog.open) return;
    parent.set(folders, parentId || folders.find(folder => folder.bar)?.id);
    name.value = '';
    create.disabled = true;
    dialog.showModal();
  }
  add.onclick = () => openFolder();
  name.oninput = () => { create.disabled = !name.value.trim(); };
  $('#folder-form').onsubmit = async event => {
    event.preventDefault();
    const title = name.value.trim();
    if (!title || create.disabled) return;
    create.disabled = true;
    const parentId = parent.value;
    try {
      const created = await chrome.bookmarks.create({ parentId, title });
      if (!dialog.open) return;
      dialog.close();
      showItem(created.id, parentId);
    } catch {
      create.disabled = false;
      notice('failed');
      refresh();
    }
  };

  function showItem(id, parentId) {
    for (let folder = nodes.get(parentId); folder; folder = nodes.get(folder.parentId)) expanded.add(folder.id);
    reveal = id;
    refresh(true);
  }

  function folderRow(node, title) {
    const row = element('summary');
    const label = element('span', '', title);
    label.dir = 'auto';
    row.append(icon('folder'), label);
    if (writable(node)) {
      const plus = button('folder-plus', t('newSubfolder', title), () => openFolder(node.id));
      plus.title = plus.ariaLabel;
      row.append(plus);
      if (movable(node)) {
        const trash = button('trash', t('removeFolder', title), () => remove(node, title));
        trash.classList.add('remove-row');
        trash.title = trash.ariaLabel;
        row.append(trash);
      }
    }
    return row;
  }

  function render(roots, matches) {
    clearDrag();
    folders = [];
    nodes.clear();
    function branch(items, path = '', depth = 0, filtering = Boolean(matches)) {
      const fragment = document.createDocumentFragment();
      for (const node of items) {
        nodes.set(node.id, node);
        const matched = !filtering || matches.has(node.id);
        let row;
        if (node.children) {
          const title = node.title || t('bookmarks');
          const fullPath = path ? path + ' › ' + title : title;
          const bar = node.folderType === 'bookmarks-bar' || node.id === '1';
          if (writable(node)) folders.push({ id: node.id, path: fullPath, bar });
          if (!initialized && bar) expanded.add(node.id);
          // A matching folder can still be opened to browse all of its contents.
          const children = branch(node.children, fullPath, depth + 1, !matched);
          if (!matched && !children.hasChildNodes()) continue;
          const folder = element('details');
          folder.dataset.folder = node.id;
          folder.open = matches ? !matched : expanded.has(node.id);
          folder.ontoggle = () => {
            if (!folder.isConnected || matches) return;
            if (folder.open) expanded.add(node.id);
            else expanded.delete(node.id);
          };
          row = folderRow(node, title);
          folder.append(row, children);
          fragment.append(folder);
        } else {
          if (!matched) continue;
          row = pageRow(node);
          if (!row) continue;
          row.querySelector('a').draggable = false;
          fragment.append(row);
        }
        row.dataset.bookmark = node.id;
        (node.children ? row.parentElement : row).style.setProperty('--indent', Math.min(depth, 7) * 14 + 'px');
        row.draggable = Boolean(movable(node));
      }
      return fragment;
    }

    const result = branch(roots);
    initialized = true;
    add.disabled = !folders.length;
    if (reveal) {
      const row = result.querySelector('[data-bookmark="' + CSS.escape(reveal) + '"]');
      reveal = null;
      if (row) requestAnimationFrame(() => row.scrollIntoView({ block: 'nearest' }));
    }
    return result;
  }

  function clearTarget() {
    clearTimeout(hoverTimer);
    if (target) delete target.row.dataset.bookmarkDrop;
    target = null;
  }

  function clearDrag() {
    clearTarget();
    source?.row.classList.remove('bookmark-moving');
    source = null;
  }

  function destination(event) {
    const row = event.target.closest('[data-bookmark]');
    const item = nodes.get(row?.dataset.bookmark);
    if (!item || !writable(item) || item === source.item) return;
    const rect = row.getBoundingClientRect();
    const y = (event.clientY - rect.top) / rect.height;
    const inside = item.children && (!movable(item) || (y >= .22 && y <= .78));
    const position = inside ? 'inside' : y < .5 ? 'before' : 'after';
    const parentId = inside ? item.id : item.parentId;
    for (let folder = nodes.get(parentId); folder; folder = nodes.get(folder.parentId)) {
      if (folder === source.item || !writable(folder)) return;
    }
    // Chrome indexes the destination before removing the source.
    const index = inside ? undefined : item.index + Number(position === 'after');
    return { row, position, parentId, index };
  }

  list.ondragstart = event => {
    const row = event.target.closest('[data-bookmark]');
    if (!row) return;
    const item = nodes.get(row.dataset.bookmark);
    if (!item || !movable(item) || event.target.closest('button')) return event.preventDefault();
    source = { row, item };
    event.dataTransfer.clearData();
    event.dataTransfer.setData('application/x-faviboard-bookmark', item.id);
    event.dataTransfer.effectAllowed = 'move';
    row.classList.add('bookmark-moving');
  };
  list.ondragover = event => {
    if (!source) return;
    event.preventDefault();
    const next = destination(event);
    event.dataTransfer.dropEffect = next ? 'move' : 'none';
    if (next?.row === target?.row && next?.position === target?.position) return;
    clearTarget();
    if (!next) return;
    target = next;
    next.row.dataset.bookmarkDrop = next.position;
    if (next.position === 'inside' && !next.row.parentElement.open) {
      hoverTimer = setTimeout(() => { next.row.parentElement.open = true; }, 550);
    }
  };
  list.ondragleave = event => {
    if (!list.contains(event.relatedTarget)) clearTarget();
  };
  list.ondragend = clearDrag;
  list.ondrop = async event => {
    if (!source) return;
    event.preventDefault();
    const drop = destination(event);
    const { item } = source;
    clearDrag();
    if (!drop) return;
    const { parentId, index } = drop;
    try {
      await chrome.bookmarks.move(item.id, { parentId, index });
      showItem(item.id, parentId);
    } catch {
      notice('failed');
      refresh();
    }
  };

  return {
    render,
    clear() {
      clearDrag();
      if (dialog.open) dialog.close();
      $('#parent-options').replaceChildren();
      $('#parent-folder span').textContent = name.value = '';
      nodes.clear();
      expanded.clear();
      initialized = false;
      folders = [];
      reveal = null;
      add.disabled = true;
    }
  };
}
