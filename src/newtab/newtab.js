import { HOME, initialBoard, storage, writeBoard } from '../shared/board.js';
import { setupGrid } from './grid.js';
import { setupSelect } from './select.js';
import { applyLanguage, browserLanguage, initializeLanguage, languages, saveLanguage } from '../shared/i18n.js';
import { setupBackground } from './wallpapers.js';
import { $, t, element, button, notice, parseAddress } from '../shared/common.js';
import { setupLibrary } from './library.js';
import { setupTransfer } from './transfer.js';
import { siteIcon, refreshIcons } from '../shared/favicons.js';

let board, active, editing, dragging;
let renderedGroups, renderedActive, activeSites;
const groupTitle = group => group.id === HOME ? t('favorites') : group.title;
const unchanged = (a, b) => a && a.title === b.title && a.url === b.url && a.group === b.group && a.background === b.background;

const saved = await storage.get({
  board: initialBoard, lastGroup: HOME, theme: 'system', clock: true, language: 'auto', actionTitle: null
});
let language = await initializeLanguage(saved);
const languageSelect = setupSelect($('#language'), item => item.title, async value => {
  if (language === value) return;
  try {
    await saveLanguage(value);
  } catch {
    updateLanguageSelect();
    notice('failed');
  }
});

function translateControls() {
  for (const el of document.querySelectorAll('[data-text]')) el.textContent = t(el.dataset.text);
  for (const el of document.querySelectorAll('[data-label]')) el.ariaLabel = t(el.dataset.label);
  if ($('#preferences').open) updateLanguageSelect();
}

function updateLanguageSelect() {
  languageSelect.set([
    { id: 'auto', title: t('automatic') + ' (' + languages[browserLanguage] + ')' },
    ...Object.entries(languages).map(([id, title]) => ({ id, title, lang: id }))
  ], language);
}

translateControls();
for (const button of document.querySelectorAll('[data-close]')) button.onclick = () => button.closest('dialog').close();

async function changeBoard(update, destination) {
  try {
    const next = await writeBoard(update, destination);
    if (!next) {
      notice('changed');
      return false;
    }
    if (destination) active = destination;
    board = next;
    render();
    return true;
  } catch {
    notice('failed');
    return false;
  }
}

function selectGroup(id) {
  if (active === id) return;
  active = id;
  render();
  storage.set({ lastGroup: id }).catch(() => notice('failed'));
}

const add = button('plus', t('addSite'), () => openEditor('site'), true);
add.className = 'card add';
add.append(element('span', 'compact', t('add')));
const grid = setupGrid($('#tiles'), createTile, add);

function sameList(previous, next) {
  return previous === next || (previous?.length === next.length &&
    next.every((item, i) => item.id === previous[i].id && unchanged(previous[i], item)));
}

function render() {
  if (!board.groups.some(g => g.id === active)) active = HOME;
  const group = board.groups.find(g => g.id === active);
  const groups = $('#group-list');
  const changed = !sameList(renderedGroups, board.groups);
  if (changed) {
    groups.replaceChildren(...board.groups.map(item => {
      const wrap = element('div', 'group');
      wrap.dataset.group = item.id;
      const tab = button(item.id === HOME ? 'star' : 'folder', groupTitle(item), () => selectGroup(item.id), true);
      tab.ariaPressed = 'false';
      wrap.append(tab);
      return wrap;
    }));
    renderedGroups = board.groups;
  }
  if (changed || renderedActive !== active) {
    const previous = groups.querySelector('[aria-pressed=true]');
    if (previous) {
      previous.ariaPressed = 'false';
      previous.nextElementSibling.remove();
    }
    const wrap = groups.children[board.groups.indexOf(group)];
    wrap.firstElementChild.ariaPressed = 'true';
    wrap.append(button('edit', t('editItem', groupTitle(group)), () => openEditor('group', group)));
    renderedActive = active;
    backgrounds.setGroup(group.background);
  }

  // A local write is also reported to this tab by storage.onChanged.
  // Changes in another group and duplicate notifications need no DOM work.
  const sites = board.sites.filter(site => site.group === active);
  if (!sameList(activeSites, sites)) {
    activeSites = sites;
    grid.update(sites);
  }
}

function createTile(site) {
  const tile = element('article', 'tile');
  tile.dataset.id = site.id;
  const link = element('a', 'card');
  link.href = site.url;
  link.title = site.url;
  const caption = element('span', 'caption', site.title);
  link.append(siteIcon(site), caption);
  link.ondragstart = event => {
    dragging = site.id;
    grid.hold(site.id);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', site.url);
    tile.classList.add('moving');
  };
  link.ondragend = clearDrag;
  link.onkeydown = event => {
    if (!event.altKey || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    const after = event.key === 'ArrowRight';
    const index = activeSites.findIndex(item => item.id === site.id);
    const next = activeSites[index + (after ? 1 : -1)];
    if (next) move(site.id, active, next.id, after);
  };
  const edit = button('edit', t('editItem', site.title), () => openEditor('site', site));
  edit.classList.add('edit');
  tile.append(link, edit);
  return {
    node: tile,
    update(next) {
      if (site === next) return;
      const renamed = site.title !== next.title;
      if (renamed) {
        caption.textContent = next.title;
        edit.ariaLabel = t('editItem', next.title);
      }
      const icon = link.firstElementChild;
      if (site.url !== next.url || (renamed && !icon.firstElementChild)) {
        link.href = link.title = next.url;
        icon.replaceWith(siteIcon(next));
      }
      site = next;
    }
  };
}

$('.new-group').onclick = () => openEditor('group');

async function move(id, group, targetId, after) {
  if (await changeBoard(next => {
    const index = next.sites.findIndex(s => s.id === id);
    if (index < 0 || !next.groups.some(g => g.id === group)) return false;
    const [site] = next.sites.splice(index, 1);
    site.group = group;
    const pos = next.sites.findIndex(s => s.id === targetId && s.group === group);
    if (targetId && pos < 0) return false;
    next.sites.splice(pos < 0 ? next.sites.length : pos + Number(after), 0, site);
    return true;
  })) {
    grid.focus(id);
  }
}

function clearTarget() {
  $('[data-drop]')?.removeAttribute('data-drop');
}
function clearDrag() {
  if (!dragging) return;
  clearTarget();
  grid.release();
  $('.moving')?.classList.remove('moving');
  dragging = null;
}
document.ondragover = event => {
  if (!dragging) return;
  event.preventDefault();
  const el = event.target.closest('.tile, .group, .add');
  if (!el || el.dataset.id === dragging) return clearTarget();
  const bounds = el.getBoundingClientRect();
  const position = el.dataset.group ? 'group' :
    el.dataset.id && event.clientX > bounds.left + bounds.width / 2 ? 'after' : 'before';
  if (el.dataset.drop === position) return;
  clearTarget();
  el.dataset.drop = position;
};
document.ondrop = event => {
  if (!dragging) return;
  event.preventDefault();
  const el = event.target.closest('[data-drop]');
  if (el) move(dragging, el.dataset.group || active, el.dataset.id, el.dataset.drop === 'after');
  clearDrag();
};

const editor = $('#editor');
const address = $('#address');
const title = $('#name');
const groupSelect = setupSelect($('#group'), groupTitle);

function translateEditor(group = groupSelect.value) {
  const { kind, item } = editing;
  const site = kind === 'site';
  $('#editor-title').textContent = t(site ? (item ? 'editSite' : 'addSite') : (item ? 'editGroup' : 'addGroup'));
  $('#save').textContent = t(item ? 'save' : 'add');
  if (!site && item?.id === HOME) title.value = groupTitle(item);
  if (site) groupSelect.set(board.groups, group);
  title.setCustomValidity('');
  address.setCustomValidity('');
}

function openEditor(kind, item, suggestion) {
  const isSite = kind === 'site';
  const home = !isSite && item?.id === HOME;
  editing = { kind, item };
  $('#remove').hidden = !item || home;
  $('#group-background').hidden = isSite;
  $('#url-field').hidden = address.disabled = !isSite;
  $('#group-field').hidden = !isSite || board.groups.length < 2;
  address.value = item?.url || suggestion?.url || '';
  title.value = item?.title || suggestion?.title || '';
  title.disabled = home;
  title.required = !isSite;
  title.placeholder = '';
  translateEditor(item?.group || active);
  editor.showModal();
  editor.scrollTop = 0;
  if (!isSite) backgrounds.editGroup(item?.background);
  (isSite ? address : title).focus();
}

address.oninput = () => {
  address.setCustomValidity('');
  title.placeholder = parseAddress(address.value)?.hostname.replace(/^www\./, '') || '';
};
title.oninput = () => title.setCustomValidity('');

$('#edit-form').onsubmit = async event => {
  event.preventDefault();
  if ($('#save').disabled) return;
  const { kind, item } = editing;
  const isSite = kind === 'site';
  const url = parseAddress(address.value);
  if (isSite && !url) {
    address.setCustomValidity(t('invalidUrl'));
    return address.reportValidity();
  }
  const name = title.value.trim();
  if (!isSite && item?.id !== HOME) {
    const duplicate = board.groups.some(g => g.id !== item?.id && groupTitle(g).toLowerCase() === name.toLowerCase());
    if (!name || duplicate) {
      title.setCustomValidity(t(duplicate ? 'exists' : 'invalidName'));
      return title.reportValidity();
    }
  }
  const id = item?.id || crypto.randomUUID();
  if (isSite && !board.groups.some(g => g.id === groupSelect.value)) {
    groupSelect.set(board.groups, active);
    $('#group-field').hidden = board.groups.length < 2;
    notice('changed');
    return;
  }
  const group = isSite ? groupSelect.value : id;
  const entry = isSite ? { id, title: name || url.hostname.replace(/^www\./, ''), url: url.href, group } : { id, title: name };
  if (id === HOME) delete entry.title;
  if (!isSite && backgrounds.groupChoice) entry.background = backgrounds.groupChoice;
  $('#save').disabled = true;
  const saved = await changeBoard(next => {
    if (isSite && !next.groups.some(g => g.id === group)) return false;
    if (!isSite && id !== HOME && next.groups.some(g => g.id !== id && groupTitle(g).toLowerCase() === name.toLowerCase())) return false;
    const list = isSite ? next.sites : next.groups;
    if (!item) list.push(entry);
    else {
      const index = list.findIndex(x => x.id === id);
      if (index < 0 || !unchanged(list[index], item)) return false;
      list[index] = entry;
    }
    return true;
  }, group);
  $('#save').disabled = false;
  if (saved) editor.close();
};

function translateConfirmation() {
  $('#confirm-title').textContent = t('confirmDelete', editing.item.title);
  $('#consequence').textContent = t(editing.kind === 'site' ? 'deleteSite' : 'deleteGroup');
}
$('#remove').onclick = () => {
  translateConfirmation();
  $('#confirmation').showModal();
};
$('#confirm-delete').onclick = async () => {
  const { kind, item } = editing;
  const saved = await changeBoard(next => {
    const list = kind === 'site' ? next.sites : next.groups;
    const index = list.findIndex(x => x.id === item.id);
    if (index < 0 || item.id === HOME || !unchanged(list[index], item)) return false;
    list.splice(index, 1);
    if (kind === 'group') for (const site of next.sites) if (site.group === item.id) site.group = HOME;
    return true;
  }, kind === 'group' ? HOME : active);
  $('#confirmation').close();
  if (saved) editor.close();
};

let timer, dateFormat, clockFormat;
function formatClock() {
  const locale = document.documentElement.lang;
  dateFormat = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' });
  clockFormat = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}
function tick() {
  clearTimeout(timer);
  if ($('#time').hidden || document.hidden) return;
  const now = new Date();
  $('#time time').textContent = clockFormat.format(now);
  $('#date').textContent = dateFormat.format(now);
  timer = setTimeout(tick, 60000 - Date.now() % 60000);
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem('faviboard-theme', theme);
  } catch { /* The authoritative setting is in chrome.storage.local. */ }
  for (const radio of document.querySelectorAll('[name=theme]')) radio.checked = radio.value === theme;
}
function showClock(enabled) {
  $('#clock').checked = enabled;
  $('#time').hidden = !enabled;
  tick();
}
const backgrounds = setupBackground(id => changeBoard(next => {
  for (const group of next.groups) if (group.background === id) delete group.background;
  return true;
}));
setupTransfer(backgrounds);
$('#show-settings').onclick = () => {
  if (languageSelect.value !== language) updateLanguageSelect();
  $('#preferences').showModal();
  backgrounds.refresh();
};
$('#themes').onchange = event => storage.set({ theme: event.target.value }).catch(() => notice('failed'));
$('#clock').onchange = event => storage.set({ clock: event.target.checked }).catch(() => notice('failed'));

const translateLibrary = setupLibrary(suggestion => openEditor('site', null, suggestion));

async function changeLanguage(value) {
  const selected = await applyLanguage(value);
  if (!selected) return;
  language = selected;
  translateControls();
  formatClock();
  tick();
  backgrounds.translate();
  translateLibrary();
  if (editor.open) translateEditor();
  if ($('#confirmation').open) translateConfirmation();
  add.ariaLabel = add.querySelector('span').textContent = t('addSite');
  add.querySelector('.compact').textContent = t('add');
  for (const tile of document.querySelectorAll('.tile')) {
    tile.querySelector('.edit').ariaLabel = t('editItem', tile.querySelector('.caption').textContent);
  }
  renderedGroups = null;
  render();
}

board = saved.board;
active = saved.lastGroup;
applyTheme(saved.theme);
formatClock();
showClock(saved.clock);
render();
storage.onChanged.addListener(changes => {
  if (changes.language) changeLanguage(changes.language.newValue);
  if (changes.board) {
    clearDrag();
    board = changes.board.newValue || initialBoard;
    render();
  }
  if (changes.theme) applyTheme(changes.theme.newValue || 'system');
  if (changes.clock) showClock(changes.clock.newValue ?? true);
});
document.addEventListener('visibilitychange', () => {
  tick();
  if (!document.hidden) refreshIcons();
});
window.addEventListener('pageshow', event => {
  if (event.persisted) refreshIcons();
});
