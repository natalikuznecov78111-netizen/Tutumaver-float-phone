const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
function load(file, stubs = {}) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const result = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }, reportDiagnostics: true });
  assert.equal(result.diagnostics.length, 0, file);
  const module = { exports: {} };
  new Function('require', 'module', 'exports', result.outputText)(id => {
    if (id in stubs) return stubs[id];
    throw Error('Unstubbed dependency: ' + id);
  }, module, module.exports);
  return module.exports;
}
const tags = load('lib/voice-expression-tags.ts');
const bilingual = load('lib/bilingual-text.ts');
const calls = load('lib/call-transcript.ts', { './bilingual-text': bilingual, './voice-expression-tags': tags });
const raw = "{voice:whispering, gently}잘 자. {voice:laughing}내일 봐. | 晚安，明天见。";
assert.equal(calls.originalCallSpeech(raw), raw.split(' | ')[0]);
assert.equal(calls.displayCallSpeech(raw), '잘 자. 내일 봐. | 晚安，明天见。');
const unicode = '{voice:soft affectionate tone}「잘 자…」\n{voice:whispering}Good night. | 晚安。';
assert.equal(tags.stripVoiceExpressionTags(unicode), '「잘 자…」\nGood night. | 晚安。');
for (const [provider, model] of [['FishAudio', 's2-pro'], ['FishAudio', 's2.1-pro'], ['FishAudio', 's2.1-pro-free'], ['FishAudio', ''], ['ElevenLabs', 'eleven_v3'], ['ElevenLabs', 'eleven_v4'], ['ElevenLabs', 'eleven_v4_turbo']]) {
  const output = tags.prepareVoiceExpressionText(raw, { provider, model });
  assert.equal(output, '[whispering, gently]잘 자. [laughing]내일 봐. | 晚安，明天见。');
  assert.equal(tags.prepareVoiceExpressionText('old [brackets] (sighs) 文本', { provider, model }), 'old [brackets] (sighs) 文本');
  assert.equal(tags.prepareVoiceExpressionText('{voice:whispering}', { provider, model }), '');
}
for (const [provider, model] of [['FishAudio', 's1'], ['ElevenLabs', 'eleven_multilingual_v2'], ['ElevenLabs', ''], ['Minimax', 'speech-2.8-hd'], ['OpenAI', 'tts-1']]) {
  assert.throws(() => tags.prepareVoiceExpressionText(raw, { provider, model }), /未启用/);
  assert.equal(tags.prepareVoiceExpressionText('旧消息不变', { provider, model }), '旧消息不变');
}
// Closed malformed cues are discarded at the TTS boundary; dialogue survives.
for (const cue of ['', 'x|y', 'x[y]', '中文', 'a'.repeat(101)]) {
  assert.equal(tags.prepareVoiceExpressionText(`{voice:${cue}}你好`, { provider: 'FishAudio', model: 's2-pro' }), '你好');
}
for (const cue of ['x{y}', 'x\ny']) {
  assert.throws(() => tags.prepareVoiceExpressionText(`{voice:${cue}}你好`, { provider: 'FishAudio', model: 's2-pro' }), /未闭合或含嵌套/);
}
assert.equal(tags.prepareVoiceExpressionText('{voice: warmly!}你好', {provider:'FishAudio',model:'s2-pro'}), '[warmly]你好');
assert.equal(tags.prepareVoiceExpressionText('{VOICE:Warmly}hello', { provider:'FishAudio', model:'s2-pro' }), '[Warmly]hello');

const state = load('lib/state-value-parser.ts');
const parser = load('lib/rich-message-parser.ts', {
  './chat-face-to-face': load('lib/chat-face-to-face.ts'),
  './music-share-format': load('lib/music-share-format.ts'),
  './state-value-parser': state,
  './action-parser': { stripActionShells: s => s },
  './text-tool-protocol': load('lib/text-tool-protocol.ts'),
  './wallet-storage': { walletCurrency: c => c || 'CNY', formatCurrencyAmount: (n,c) => c+n, WALLET_CURRENCIES: ['CNY','KRW','JPY','USD'] },
  './custom-app-chat-directives': { loadCustomAppChatDirectives: () => [] },
});
for (const content of [raw, '你好', '{voice:sighs}今天有些累。']) {
  const response = parser.parseAIResponse(`[语音条:${content}]\n\n下一条消息。`, []);
  assert.equal(response.parts[0].mediaType, 'audio');
  assert.equal(response.parts[0].mediaData.label, content);
  assert.equal(response.parts[1].content, '下一条消息。');
  const saved = JSON.parse(JSON.stringify(response.parts[0]));
  assert.equal(saved.mediaData.label, content); // persistence retains performance cues
}
const transcript = calls.splitCallTranscript(`【台词】${raw}\n【动作】微笑\n【台词】{voice:sighs}好吧。`, true);
assert.equal(transcript.length, 3);
assert.equal(transcript[0].text, raw);
assert.equal(calls.originalCallSpeech(`【台词】${raw}`), raw.split(' | ')[0]);

// Exercise the real shared TTS entry and both proxy/native transport payloads.
let native = false;
const requests = [];
const request = async (url, init) => {
  requests.push({ url, headers: init.headers, body: JSON.parse(init.body) });
  return new Response(new Uint8Array([1,2,3]), { headers: { 'Content-Type': 'audio/mpeg' } });
};
global.fetch = request;
const tts = load('lib/tts-service.ts', {
  './keep-alive': { setKeepAliveCallActive() {} },
  './voice-expression-tags': tags,
  './android-tts': { usesAndroidTtsTransport: () => native, fetchAndroidTts: request },
  './chat-storage': {}, './settings-storage': {},
});
(async () => {
  for (native of [false, true]) {
    for (const [provider, model] of [['FishAudio','s2-pro'], ['ElevenLabs','eleven_v3']]) {
      const input = '{voice:whispering}잘 자.';
      const blob = await tts.synthesizeSpeech(input, { provider, model, apiKey:'test-only', defaultVoice:'test-only' });
      assert(blob.size > 0);
      assert.equal(requests.at(-1).body.text, '[whispering]잘 자.');
      assert.equal(input, '{voice:whispering}잘 자.');
      assert.equal(requests.at(-1).url.startsWith('/api/'), !native);
    }
  }
  const before = requests.length;
  await assert.rejects(tts.synthesizeSpeech(raw, {provider:'ElevenLabs',model:'eleven_multilingual_v2'}), /未启用/);
  assert.equal(requests.length, before);
  assert.equal(await tts.synthesizeSpeech('{voice:whispering}', {provider:'FishAudio',model:'s2-pro'}), null);
  console.log('PASS voice tags: parser boundaries, bilingual calls, raw persistence, display, model gating, malformed cues, legacy text, proxy/native TTS payloads; no real API calls.');
})().catch(e => { console.error(e); process.exitCode=1; });
