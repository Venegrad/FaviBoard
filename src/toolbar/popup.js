import { HOME, initialBoard, storage, writeBoard } from '../shared/board.js';
import { $, t, button, icon, element, parseAddress } from '../shared/common.js';
import { siteIcon } from '../shared/favicons.js';
import { applyLanguage, initializeLanguage } from '../shared/i18n.js';

const favorite = $('#favorite');
const choose = $('#choose-group');
const list = $('#destinations');
const status = $('#status');
let page, currentBoard, lastMessage, saving = false;

function message(key, group) {
  lastMessage = { key, group };
  status.textContent = t(key, group?.id === HOME ? t('favorites') : group?.title);
  status.classList.toggle('error', key === 'failed' || key === 'pageReadError');
}

function translatePopup() {
  $('#choose-group span').textContent = t('addToGroup');
  list.ariaLabel = t('groups');
  if (currentBoard) render(currentBoard);
  if (lastMessage) message(lastMessage.key, lastMessage.group);
}

function expand(open) {
  choose.ariaExpanded = String(open);
  list.hidden = !open;
}
choose.onclick = () => expand(list.hidden);

function render(board) {
  currentBoard = board;
  const saved = new Set(board.sites.filter(site => site.url === page.url).map(site => site.group));
  const pinned = saved.has(HOME);
  favorite.disabled = pinned;
  favorite.classList.toggle('saved', pinned);
  favorite.replaceChildren(icon(pinned ? 'check' : 'star'), element('span', '', t(pinned ? 'inFavorites' : 'addToFavorites')));

  const groups = board.groups.filter(group => group.id !== HOME);
  choose.hidden = !groups.length;
  if (choose.hidden) expand(false);
  list.replaceChildren(...groups.map(group => {
    const exists = saved.has(group.id);
    const entry = button(exists ? 'check' : 'folder', group.title, () => add(group.id), true);
    entry.disabled = exists;
    entry.classList.toggle('saved', exists);
    entry.title = entry.ariaLabel = exists ? t('alreadyInGroup', group.title) : group.title;
    return entry;
  }));
}

async function activePage() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url || !/^https?:\/\//i.test(tab.url) || tab.url.length > 4096) return;
  const url = parseAddress(tab.url);
  if (!url) return;
  const title = tab.title?.replace(/\s+/g, ' ').trim() || url.hostname.replace(/^www\./, '');
  return { tabId: tab.id, url: url.href, title: title.slice(0, 80).toWellFormed() };
}

async function add(group) {
  if (saving) return;
  saving = true;
  try {
    const current = await activePage();
    if (!current || current.tabId !== page.tabId || current.url !== page.url) {
      $('main').hidden = true;
      message('pageChanged');
      return;
    }
    let destination;
    const updated = await writeBoard(board => {
      destination = board.groups.find(item => item.id === group);
      if (!destination || board.sites.some(item => item.group === group && item.url === page.url)) return false;
      board.sites.push({ id: crypto.randomUUID(), url: page.url, title: page.title, group });
      return true;
    }, group);
    if (!updated) {
      render((await storage.get({ board: initialBoard })).board);
      message(destination ? 'alreadyInGroup' : 'changed', destination);
      return;
    }
    render(updated);
    expand(false);
    message(group === HOME ? 'addedToFavorites' : 'addedToGroup', destination);
  } catch {
    message('failed');
  } finally {
    saving = false;
  }
}

favorite.onclick = () => add(HOME);
try {
  const settings = await storage.get({ board: initialBoard, theme: 'system', language: 'auto', actionTitle: null });
  await initializeLanguage(settings);
  translatePopup();
  document.documentElement.dataset.theme = settings.theme;
  page = await activePage();
  if (page) {
    $('#page-title').textContent = page.title;
    $('#page-url').textContent = $('#page-url').title = page.url;
    $('#page').prepend(siteIcon(page));
    render(settings.board);
    $('main').hidden = false;
  } else {
    message('unsupportedPage');
  }
} catch {
  message('pageReadError');
}
storage.onChanged.addListener(async changes => {
  if (changes.board && page) render(changes.board.newValue || initialBoard);
  if (changes.theme) document.documentElement.dataset.theme = changes.theme.newValue || 'system';
  if (changes.language && await applyLanguage(changes.language.newValue)) translatePopup();
});
