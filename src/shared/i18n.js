import english from '../../_locales/en/messages.json' with { type: 'json' };

// Use endonyms so people can find their language even in an unfamiliar UI.
export const languages = {
  bg: 'Български', cs: 'Čeština', da: 'Dansk', de: 'Deutsch', et: 'Eesti',
  el: 'Ελληνικά', en: 'English', es: 'Español', fr: 'Français', ga: 'Gaeilge',
  hr: 'Hrvatski', it: 'Italiano', lv: 'Latviešu', lt: 'Lietuvių', hu: 'Magyar',
  mt: 'Malti', nl: 'Nederlands', nb: 'Norsk bokmål', pl: 'Polski',
  'pt-PT': 'Português (Portugal)', ro: 'Română', ru: 'Русский', sk: 'Slovenčina',
  sl: 'Slovenščina', fi: 'Suomi', sv: 'Svenska', vi: 'Tiếng Việt', uk: 'Українська',
  ja: '日本語', 'zh-Hans': '简体中文', 'zh-Hant': '繁體中文'
};

const folders = { nb: 'no', 'pt-PT': 'pt_PT', 'zh-Hans': 'zh_CN', 'zh-Hant': 'zh_TW' };

export function matchLanguage(tag) {
  try {
    const locale = new Intl.Locale(tag.replaceAll('_', '-'));
    const code = locale.language;
    if (code === 'zh') return locale.maximize().script === 'Hant' ? 'zh-Hant' : 'zh-Hans';
    if (code === 'pt') return 'pt-PT';
    if (code === 'no') return 'nb';
    if (Object.hasOwn(languages, code)) return code;
  } catch { /* Missing or invalid browser language. */ }
  return 'en';
}

export const browserLanguage = matchLanguage(chrome.i18n.getUILanguage());
let messages = english;
let revision = 0;

async function catalog(code) {
  if (code === 'en') return english;
  const folder = folders[code] || code;
  return (await import('../../_locales/' + folder + '/messages.json', { with: { type: 'json' } })).default;
}

export async function applyLanguage(preference) {
  const request = ++revision;
  const manual = Object.hasOwn(languages, preference);
  let code = manual ? preference : browserLanguage;
  let next;
  try {
    next = await catalog(code);
  } catch {
    code = 'en';
    next = english;
  }
  if (request !== revision) return;
  messages = next;
  document.documentElement.lang = code;
  return manual ? preference : 'auto';
}

// MV3 service workers can't dynamically import JSON. Cache the menu title
// when overriding Chrome's locale, including regional fallbacks like pt-BR.
function menuTitle(language, translations) {
  const title = translations.addCurrentPage.message;
  return language === 'auto' && title === chrome.i18n.getMessage('addCurrentPage') ? null : title;
}

export async function initializeLanguage(settings) {
  const selected = await applyLanguage(settings.language);
  const actionTitle = menuTitle(selected, messages);
  // The browser language or the translation itself may have changed since
  // the last session. Normal tab opens require no storage writes.
  if (actionTitle !== settings.actionTitle) {
    await chrome.storage.local.set({ actionTitle }).catch(() => {});
  }
  return selected;
}

export async function saveLanguage(language) {
  const next = await catalog(Object.hasOwn(languages, language) ? language : browserLanguage);
  const actionTitle = menuTitle(language, next);
  await chrome.storage.local.set({ language, actionTitle });
}

export function t(key, value) {
  const text = messages[key]?.message ?? english[key].message;
  return value === undefined ? text : text.replace('$1', () => value);
}
