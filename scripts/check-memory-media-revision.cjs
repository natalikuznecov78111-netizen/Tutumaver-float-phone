const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
function load(file, stubs = {}) {
  const result = ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', result.outputText)(id => {
    if (id in stubs) return stubs[id];
    throw Error('Unstubbed dependency: ' + id);
  }, module, module.exports);
  return module.exports;
}
const classification = load('lib/memory-classification.ts');
const { pruneSummarizedRaw } = load('lib/memory-raw-retention.ts', { './memory-classification': classification });
for (const mediaType of ['audio', 'image']) {
  const before = { id: 'media', sessionId: 'session', role: 'assistant', content: '', mediaType,
    mediaData: { label: '明天在首尔见。', synthesizedFromText: '明天在首尔见。' } };
  const after = { ...before, mediaData: { ...before.mediaData, label: '改为后天在东京见。' } };
  const beforeVersion = classification.chatMemoryRawVersion(before);
  assert.notEqual(classification.chatMemoryRawVersion(after), beforeVersion, `${mediaType}: edited text must invalidate summary coverage`);
  assert.equal(classification.chatMemoryRawVersion({ ...before, mediaUrl: 'blob:new-audio',
    mediaData: { ...before.mediaData, synthesizedFromText: 'new synthesis metadata', voiceTextEdited: true } }), beforeVersion,
    `${mediaType}: playback metadata must not invalidate text coverage`);
  const history = [after, { id: 'last', sessionId: 'session', role: 'user', content: '新的问题' }];
  const items = history.map((_, historyIndex) => ({ kind: 'history', historyIndex }));
  const entry = { type: 'long_term', metadata: { rawCoverage: { 'chat:direct::media': beforeVersion } } };
  const config = { automaticRawRetention: 0, manualRawRetention: 0 };
  assert.deepEqual(pruneSummarizedRaw(items, history, [{ id: 'role', entries: [entry] }], config, 'chat'), items,
    `${mediaType}: revised original must remain in context despite an older summary`);
  assert.equal(pruneSummarizedRaw(items, [before, history[1]], [{ id: 'role', entries: [entry] }], config, 'chat').length, 1);
}
const text = { content: '普通文本', role: 'user' };
assert.equal(classification.chatMemoryRawVersion(text), classification.memoryRawVersion(JSON.stringify([text.content, text.role, '', ''])),
  'existing plain-text coverage must remain compatible');
console.log('PASS media memory revision: edited audio/image text remains available, unchanged covered text is pruned, synthesis metadata and legacy plain text stay compatible. No API calls.');
