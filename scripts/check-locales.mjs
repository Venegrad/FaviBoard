// Run with Node.js 22.12+ from any directory. Nothing here ships in the extension.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import english from '../_locales/en/messages.json' with { type: 'json' };

const writes = [];
globalThis.chrome = {
  i18n: {
    getUILanguage: () => 'fr-CA',
    getMessage: key => english[key].message
  },
  storage: { local: { set: async data => writes.push(data) } }
};
globalThis.document = { documentElement: {} };
const { applyLanguage, initializeLanguage, languages, matchLanguage, saveLanguage, t } = await import('../src/shared/i18n.js');

for (const [tag, expected] of [
  ['fr-CA', 'fr'], ['uk_UA', 'uk'], ['pt-BR', 'pt-PT'], ['no-NO', 'nb'],
  ['zh', 'zh-Hans'], ['zh-CN', 'zh-Hans'], ['zh-SG', 'zh-Hans'], ['zh-TW', 'zh-Hant'],
  ['zh-HK', 'zh-Hant'], ['zh-MO', 'zh-Hant'], ['zh-Hans-HK', 'zh-Hans'],
  ['zh-Hant-CN', 'zh-Hant'], ['ar', 'en'], [undefined, 'en'], ['', 'en'], ['?', 'en']
]) assert.equal(matchLanguage(tag), expected, String(tag));

const path = new URL('../_locales/', import.meta.url);
const keys = Object.keys(english).sort();
const codes = new Set(Object.keys(languages));
const placeholders = text => text.match(/\$\d+/g) || [];
for (const folder of await readdir(path, { withFileTypes: true })) {
  if (!folder.isDirectory()) continue;
  const code = matchLanguage(folder.name);
  assert.ok(codes.delete(code), folder.name);
  const data = JSON.parse(await readFile(new URL(folder.name + '/messages.json', path), 'utf8'));
  assert.deepEqual(Object.keys(data).sort(), keys, code);
  assert.ok(data.extensionName.message.length <= 75 && data.description.message.length <= 132, code);
  assert.equal(await applyLanguage(code), code);
  assert.equal(document.documentElement.lang, code);
  for (const key of keys) {
    const where = code + '/' + key;
    const text = data[key].message;
    assert.ok(text.trim(), where);
    assert.deepEqual(placeholders(text), placeholders(english[key].message), where);
    assert.equal(t(key), text, where);
    assert.equal(t(key, '$& $1'), text.replace('$1', () => '$& $1'), where);
  }
}
assert.equal(codes.size, 0, 'Missing locales ' + [...codes].join(', '));
await initializeLanguage({ language: 'auto', actionTitle: null });
assert.deepEqual(writes.pop(), { actionTitle: t('addCurrentPage') });
await saveLanguage('en');
const manual = writes.pop();
assert.deepEqual(manual, { language: 'en', actionTitle: english.addCurrentPage.message });
await initializeLanguage(manual);
assert.equal(writes.length, 0);
await saveLanguage('auto');
assert.equal(writes.pop().language, 'auto');
for (const pref of ['auto', undefined, 'unknown']) {
  assert.equal(await applyLanguage(pref), 'auto');
  assert.equal(document.documentElement.lang, 'fr');
}
await Promise.all([applyLanguage('it'), applyLanguage('en')]);
assert.equal(document.documentElement.lang, 'en');
console.log(Object.keys(languages).length + ' locales, ' + keys.length + ' keys per locale. All checks passed.');
