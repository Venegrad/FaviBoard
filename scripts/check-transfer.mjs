// Run with Node.js 22.12+ from any directory. Image decoding runs in Chrome.
import assert from 'node:assert/strict';

globalThis.chrome = { i18n: { getUILanguage: () => 'en' }, storage: { local: {} } };
const { mergeBoard, parseFile } = await import('../src/newtab/transfer.js');
const { HOME } = await import('../src/shared/board.js');

const first = { group: 'work', title: 'Приклад', url: 'https://example.org/?q=1#here' };
const file = {
  format: 'FaviBoard', version: 1,
  groups: [{ id: HOME }, { id: 'work', title: 'Work', background: 'dunes' }, { id: 'empty', title: 'Empty' }],
  sites: [first, { ...first, group: HOME }, { ...first, title: 'Another name' }, first],
  background: 'orbit', images: []
};
const read = data => parseFile(new Blob([JSON.stringify(data)]));
const data = await read(file);
const fresh = mergeBoard({ groups: [{ id: HOME }], sites: [] }, data, id => id);
assert.deepEqual(fresh.groups.map(g => g.title), [undefined, 'Work', 'Empty']);
assert.equal(fresh.groups[1].background, 'dunes');
assert.deepEqual(fresh.sites.map(s => s.title), file.sites.map(s => s.title));
assert.equal(new Set(fresh.sites.map(s => s.id)).size, 4);
assert.deepEqual(fresh.sites.map(s => s.group), [fresh.groups[1].id, HOME, fresh.groups[1].id, fresh.groups[1].id]);
assert.deepEqual(mergeBoard(structuredClone(fresh), data, id => id), fresh);

const local = {
  groups: [{ id: HOME }, { id: 'local', title: 'WORK', background: 'coast' }],
  sites: [{ ...first, id: 'saved', group: 'local' }, { id: 'keep', group: HOME, title: 'Local', url: 'https://local.example/' }]
};
const merged = mergeBoard(structuredClone(local), data, id => id);
assert.deepEqual(merged.groups.slice(0, 2), local.groups);
assert.deepEqual(merged.sites.slice(0, 2), local.sites);
assert.equal(merged.sites.length, 5);
assert.equal(merged.sites.filter(s => s.group === 'local').length, 3);
assert.deepEqual(mergeBoard(structuredClone(merged), data, id => id), merged);

for (const patch of [
  { format: 'Other' }, { version: 2 }, { groups: [] }, { sites: null }, { images: {} },
  { groups: [...file.groups, { id: 'work', title: 'Repeated ID' }] },
  { groups: [...file.groups, { id: 'other', title: 'WORK' }] },
  { groups: [{ id: HOME, background: 'missing' }] },
  { sites: [{ ...first, group: 'missing' }] }, { sites: [{ ...first, title: ' ' }] },
  { images: [{ id: 'bad', data: 'data:image/webp;base64,QUJD' }] },
  ...['javascript:alert(1)', 'file:///local', 'https://user:password@example.org', 'invalid'].map(url =>
    ({ sites: [{ ...first, url }] }))
]) await assert.rejects(read({ ...file, ...patch }));
await assert.rejects(parseFile(new Blob(['{'])));
console.log('Board import checks passed.');
