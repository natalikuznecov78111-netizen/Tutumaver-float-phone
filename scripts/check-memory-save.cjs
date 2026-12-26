// Production IndexedDB save/edit/projection checks; no user data or network.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), ts = require('typescript');
const { indexedDB } = require('fake-indexeddb');
global.window = { dispatchEvent() {} };
global.indexedDB = indexedDB;
const values = new Map();
const kv = { registerKvMigration() {}, registerDynamicPrefix() {}, kvGet: k => values.get(k), kvSet: (k, v) => values.set(k, v) };
const cache = {};
function load(name) {
  if (cache[name]) return cache[name];
  const mod = { exports: {} };
  const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib', name + '.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('require', 'module', 'exports', source)(id => {
    if (id === './kv-db') return kv;
    assert(id.startsWith('./'), `Unexpected dependency ${id}`);
    return load(id.slice(2));
  }, mod, mod.exports);
  return cache[name] = mod.exports;
}
(async () => {
  const storage = load('memory-storage');
  const entry = { id: 'manual', characterId: 'a', sourceApp: 'chat', type: 'long_term', content: 'before', importance: .8, createdAt: '2026-12-01', updatedAt: '2026-12-01', sourceMessageIds: ['message-1'], metadata: { manualSelection: true, sourceSessionIds: ['session-1'] } };
  await storage.saveMemoryEntry(entry);
  await storage.saveMemoryEntry({ ...entry, content: 'after' });
  const saved = await storage.loadMemoryEntries('a');
  assert.equal(saved.length, 1); assert.equal(saved[0].content, 'after');
  assert.deepEqual(saved[0].sourceMessageIds, ['message-1']);
  assert.deepEqual(saved[0].metadata.sourceSessionIds, ['session-1']);
  assert.deepEqual(await storage.loadMemoryEntries('b'), []);
  await storage.deleteMemoryEntry(entry.id);
  assert.deepEqual(await storage.loadMemoryEntries('a'), []);
  // Unavailable storage must reject so the editor keeps the unsaved draft open.
  delete global.indexedDB;
  await assert.rejects(storage.saveMemoryEntry(entry), /尚未保存/);
  console.log('Memory save checks passed: durable edit replaces same ID, source links retained, character isolation, delete, unavailable database rejects.');
})().catch(error => { console.error(error); process.exitCode = 1; });
