import { t } from './i18n.js';

export const $ = selector => document.querySelector(selector);
export { t };

let noticeTimer;

export function element(tag, className, label) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (label) el.textContent = label;
  return el;
}

export function icon(symbol) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS(svg.namespaceURI, 'use');
  use.setAttribute('href', '#' + symbol);
  svg.setAttribute('aria-hidden', 'true');
  svg.append(use);
  return svg;
}

export function button(symbol, label, action, showText = false) {
  const el = element('button', showText ? '' : 'square');
  el.ariaLabel = label;
  el.append(icon(symbol));
  if (showText) el.append(element('span', '', label));
  el.onclick = action;
  return el;
}

export function notice(key) {
  const box = $('#notice');
  box.dataset.text = key;
  box.textContent = t(key);
  box.showPopover();
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => box.hidePopover(), 3500);
}

export function parseAddress(input) {
  const value = input.trim();
  if (!value || /[\t\n\r\\]/.test(value)) return;
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : 'https://' + value);
    if (url.username || url.password || !url.hostname || !/^https?:$/.test(url.protocol)) return;
    if (/^[a-z][\w+.-]*:/i.test(value) && !/^https?:\/\//i.test(value) && !/^[\w.-]+:\d+(?:[/?#]|$)/.test(value)) return;
    return url;
  } catch {
    return;
  }
}
