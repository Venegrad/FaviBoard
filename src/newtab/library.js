import { $, t, button, element, icon, notice, parseAddress } from '../shared/common.js';
import { listIcon } from '../shared/favicons.js';

const sections = {
  bookmarks: {
    title: 'chromeBookmarks', icon: 'bookmark', consent: 'consentText', search: 'searchBookmarks',
    empty: 'empty', denied: 'denied', disconnect: '#disconnect'
  },
  history: {
    title: 'chromeHistory', icon: 'history', consent: 'historyConsent', search: 'searchHistory',
    empty: 'emptyHistory', denied: 'historyDenied', disconnect: '#disconnect-history'
  }
};
const permission = kind => ({ permissions: [kind] });
const pageSize = 100;

function pageRow(item, { pin, remove }, visited) {
  const url = /^https?:\/\//i.test(item.url) && parseAddress(item.url);
  if (!url) return;
  const host = url.hostname.replace(/^www\./, '');
  const title = item.title?.trim() || (url.pathname === '/' ? host : host + url.pathname);
  const row = element('div', 'library-row');
  const link = element('a');
  link.href = item.url;
  link.title = item.url;
  const text = element('span', 'row-text');
  text.append(element('span', '', title));
  link.append(listIcon(item.url), text);
  if (visited) {
    if (title !== host) text.append(element('small', '', host));
    link.append(visited);
  }
  row.append(link, button('plus', t('pin', title), () => pin({ url: item.url, title: title.slice(0, 80) })));
  if (!item.unmodifiable) {
    const trash = button('trash', t(visited ? 'removeVisit' : 'removeBookmark', title), () => remove(item, title));
    trash.classList.add('remove-row');
    row.append(trash);
  }
  return row;
}

function bookmarkTree(nodes, actions, folders) {
  const fragment = document.createDocumentFragment();
  for (const node of nodes) {
    if (node.children) {
      const children = bookmarkTree(node.children, actions, folders);
      if (!children.hasChildNodes()) continue;
      const folder = element('details');
      folder.dataset.folder = node.id;
      folder.open = folders.get(node.id) ?? (node.folderType === 'bookmarks-bar');
      const summary = element('summary');
      summary.append(icon('folder'), element('span', '', node.title || t('bookmarks')));
      folder.append(summary, children);
      fragment.append(folder);
    } else {
      const row = pageRow(node, actions);
      if (row) fragment.append(row);
    }
  }
  return fragment;
}

function historyList(pages, actions, batch) {
  const fragment = document.createDocumentFragment();
  const locale = document.documentElement.lang;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'long' });
  const clock = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const now = new Date();
  const today = now.toDateString();
  now.setDate(now.getDate() - 1);
  const yesterday = now.toDateString();
  for (const page of pages) {
    if (!Number.isFinite(page.lastVisitTime) || batch.seen.has(page.url)) continue;
    batch.seen.add(page.url);
    const visit = new Date(page.lastVisitTime);
    const time = element('time', '', clock.format(visit));
    time.dateTime = visit.toISOString();
    const row = pageRow(page, actions, time);
    if (!row) continue;
    const day = visit.toDateString();
    if (day !== batch.lastDay) {
      const heading = day === today ? t('today') : day === yesterday ? t('yesterday') : date.format(visit);
      fragment.append(element('h3', '', heading));
      batch.lastDay = day;
    }
    fragment.append(row);
  }
  return fragment;
}

export function setupLibrary(onPin) {
  const panel = $('#library');
  const content = $('#library-content');
  const list = $('#library-list');
  const search = $('#library-search');
  const consent = $('#consent');
  const grant = $('#grant');
  const status = $('#library-status');
  const footer = $('.library-footer');
  const confirmation = $('#library-confirm');
  const confirmDelete = $('#library-confirm-delete');
  const actions = { pin, remove: (item, title) => askToRemove({ item, title }) };
  let active, timer, paging, pending;
  let loaded = 0;
  // Invalidate pending reads on close, new input, section change or revoked access.
  let revision = 0;

  function pin(suggestion) {
    panel.hidePopover();
    onPin(suggestion);
  }

  function askToRemove({ item, title, all = false }) {
    if (confirmation.open || confirmDelete.disabled || !active || !consent.hidden) return;
    if (all ? active !== 'history' : !item?.url) return;
    pending = { kind: active, item, all };
    $('#library-target').hidden = all;
    $('#library-target strong').textContent = title || '';
    $('#library-target span').textContent = item?.url || '';
    translateConfirmation();
    confirmation.showModal();
  }

  function translateConfirmation() {
    const { all, kind } = pending;
    const history = kind === 'history';
    $('#library-confirm-title').textContent = t(all ? 'confirmHistory' : history ? 'confirmVisit' : 'confirmBookmark');
    $('#library-consequence').textContent = t(all ? 'clearHistoryInfo' : history ? 'deleteVisitInfo' : 'deleteBookmarkInfo');
    confirmDelete.textContent = t(all ? 'clearHistory' : 'remove');
  }

  $('#clear-history').onclick = () => askToRemove({ all: true });
  confirmation.onclose = () => {
    if (confirmation.open) return;
    pending = null;
    $('#library-target strong').textContent = $('#library-target span').textContent = '';
  };
  confirmDelete.onclick = async () => {
    if (!confirmation.open || !pending || confirmDelete.disabled) return;
    const { kind, item, all } = pending;
    confirmDelete.disabled = true;
    confirmation.close();
    try {
      if (kind === 'bookmarks') {
        // A bookmark can be edited in Chrome while the confirmation is open.
        const [latest] = await chrome.bookmarks.get(item.id);
        if (latest?.url !== item.url || latest.title !== item.title || latest.unmodifiable) {
          notice('changed');
          return;
        }
        await chrome.bookmarks.remove(item.id);
      } else if (all) {
        await chrome.history.deleteAll();
      } else {
        await chrome.history.deleteUrl({ url: item.url });
      }
    } catch {
      notice('deleteFailed');
    } finally {
      confirmDelete.disabled = false;
      if (active === kind) refreshList();
    }
  };

  function clear() {
    search.value = '';
    search.parentElement.hidden = consent.hidden = footer.hidden = true;
    list.replaceChildren();
    status.textContent = '';
    content.scrollTop = 0;
  }

  function checkScroll() {
    if (!paging || paging.loading || !content.clientHeight) return;
    if (content.scrollTop + content.clientHeight >= content.scrollHeight * 0.8) load(true);
  }
  content.addEventListener('scroll', checkScroll, { passive: true });
  new ResizeObserver(checkScroll).observe(content);

  async function load(append = false, preserve = false) {
    const id = ++revision;
    const query = search.value.trim();
    const kind = active;
    if (!append) {
      paging = kind === 'history' ? { limit: 0, endTime: Date.now(), seen: new Set() } : null;
      if (!preserve) {
        loaded = 0;
        list.replaceChildren();
        content.scrollTop = 0;
        status.textContent = t('loading');
      }
    }
    try {
      let rows;
      if (kind === 'history') {
        // Keep one time window for repeated visits. Grow it geometrically on
        // long scrolls, appending only unseen rows to preserve focus and scroll.
        paging.loading = true;
        const count = preserve ? Math.max(pageSize, loaded) : paging.limit + Math.max(pageSize, Math.ceil(paging.limit / 4));
        const pages = await chrome.history.search({
          text: query, startTime: 0, endTime: paging.endTime, maxResults: count + 1
        });
        if (id !== revision) return;
        rows = historyList(pages.slice(0, count), actions, paging);
        loaded = paging.limit = count;
        paging.loading = false;
        if (pages.length <= count) paging = null;
      } else {
        const nodes = query ? await chrome.bookmarks.search(query) : (await chrome.bookmarks.getTree())[0].children;
        if (id !== revision) return;
        const folders = new Map(Array.from(list.querySelectorAll('details'), el => [el.dataset.folder, el.open]));
        rows = bookmarkTree(nodes, actions, folders);
      }
      if (append) list.append(rows);
      else list.replaceChildren(rows);
      const empty = !list.hasChildNodes() && !paging;
      status.textContent = empty ? t(query ? 'noMatches' : sections[kind].empty) : '';
      if (paging) requestAnimationFrame(checkScroll);
    } catch {
      if (id !== revision) return;
      paging = null;
      if (append || preserve) notice('libraryError');
      else status.textContent = t('libraryError');
    }
  }

  function refreshList() {
    if (!active || search.parentElement.hidden) return;
    clearTimeout(timer);
    // Coalesce the API completion and Chrome's removal event, including edits in other tabs.
    timer = setTimeout(() => load(false, true), 35);
  }

  function select(kind) {
    paging = null;
    if (confirmation.open) confirmation.close();
    if (active === 'history') chrome.history?.onVisitRemoved.removeListener(refreshList);
    if (active === 'bookmarks') chrome.bookmarks?.onRemoved.removeListener(refreshList);
    active = kind;
    for (const key of Object.keys(sections)) {
      $('#show-' + key).ariaExpanded = String(kind === key);
      if (kind) $('#panel-' + key).ariaPressed = String(kind === key);
    }
    clearTimeout(timer);
    revision++;
  }

  function translatePanel() {
    const section = sections[active];
    panel.ariaLabel = t(section.title);
    search.placeholder = search.ariaLabel = t(section.search);
    $('#consent h2').textContent = t(section.title);
    $('#consent p').textContent = t(section.consent);
  }

  async function open(kind) {
    select(kind);
    clear();
    const id = revision;
    const section = sections[kind];
    translatePanel();
    if (!panel.matches(':popover-open')) panel.showPopover({ source: $('#show-' + kind) });
    $('#panel-' + kind).focus({ preventScroll: true });
    try {
      const allowed = await chrome.permissions.contains(permission(kind));
      if (id !== revision) return;
      if (allowed) {
        if (kind === 'history') chrome.history.onVisitRemoved.addListener(refreshList);
        else chrome.bookmarks.onRemoved.addListener(refreshList);
        footer.hidden = kind !== 'history';
        search.parentElement.hidden = false;
        load();
      } else {
        $('#consent use').setAttribute('href', '#' + section.icon);
        grant.disabled = false;
        consent.hidden = false;
      }
    } catch {
      if (id === revision) status.textContent = t('libraryError');
    }
  }

  panel.onbeforetoggle = event => {
    if (event.newState === 'closed') select(null);
  };
  panel.ontoggle = async event => {
    if (event.newState !== 'closed') return;
    // Keep the visible rows through the slide-out, then discard all results.
    await Promise.allSettled(panel.getAnimations().map(animation => animation.finished));
    if (!active) clear();
  };
  panel.onkeydown = event => {
    if (event.key === 'Escape' && !confirmation.open) {
      event.preventDefault();
      panel.hidePopover();
    }
  };
  search.oninput = () => {
    revision++;
    clearTimeout(timer);
    paging = null;
    timer = setTimeout(() => load(), 140);
  };
  grant.onclick = async () => {
    const kind = active;
    grant.disabled = true;
    try {
      if (await chrome.permissions.request(permission(kind))) {
        if (active === kind && !consent.hidden) open(kind);
        return;
      }
    } catch { /* Declining leaves the panel available for another attempt. */ }
    if (active === kind) {
      grant.disabled = false;
      notice(sections[kind].denied);
    }
  };

  function accessChanged({ permissions }, allowed) {
    for (const key of Object.keys(sections)) {
      if (!permissions.includes(key)) continue;
      $(sections[key].disconnect).hidden = !allowed;
      if (active === key && (!allowed || !consent.hidden)) open(key);
      else if (!active && !allowed) clear();
    }
  }
  for (const [kind, section] of Object.entries(sections)) {
    $('#show-' + kind).onclick = () => open(kind);
    $('#panel-' + kind).onclick = () => {
      if (active !== kind) open(kind);
    };
    $(section.disconnect).onclick = async () => {
      try {
        if (!await chrome.permissions.remove(permission(kind))) notice('failed');
      } catch {
        notice('failed');
      }
    };
  }
  chrome.permissions.onAdded.addListener(change => accessChanged(change, true));
  chrome.permissions.onRemoved.addListener(change => accessChanged(change, false));
  chrome.permissions.getAll().then(granted => accessChanged(granted, true));
  return () => {
    if (!active) return;
    translatePanel();
    if (confirmation.open && pending) translateConfirmation();
    refreshList();
  };
}
