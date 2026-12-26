// Execute the real matching service and provider against deterministic music/audio mocks.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(path, mocks, extras = {}, expose = []) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path, 'utf8') + (expose.length ? '\nexport {' + expose.join(',') + '};' : ''), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX},
  }).outputText, {exports, require(id) {
    if (!(id in mocks)) throw Error(`Unmocked import ${id}`);
    return mocks[id];
  }, process: {env: {}}, URL, AbortSignal, setTimeout, clearTimeout, console, ...extras});
  return exports;
}
const match = load('lib/music-matching.ts', {});
const track = (id = 'qq_one') => ({id, source: id.startsWith('qq_') ? 'qq' : 'netease', title: 'Song', artist: 'Singer', duration: 180});
const deferred = () => {let resolve; const promise = new Promise(r => {resolve = r;}); return {promise, resolve};};
async function matching() {
  let preferred = 'netease', local = [], enabledQQ = true;
  const calls = [], kv = new Map();
  let response;
  const service = load('lib/music-service.ts', {
    './openmusic-service': {openMusicEnabled: () => true,
      openMusicSearch: async (source, query) => {calls.push(['search', source, query]); return response(source, 'search');},
      openMusicPlay: async (source, id) => {calls.push(['url', source, String(id)]); return response(source, 'url', String(id));}},
    './qq-music-service': {loadMusicSource: () => preferred, musicSource: t => t.source,
      loadQQMusicConfig: () => ({baseUrl: enabledQQ ? 'https://qq.example' : ''}),
      searchQQMusic: async query => {calls.push(['search', 'qq', query]); return response('qq', 'search');},
      qqPlayInfo: async id => {calls.push(['url', 'qq', id]); return response('qq', 'url', id);}},
    './music-storage': {loadAllTracks: async () => local}, './music-matching': match,
    './kv-db': {kvGet: k => kv.get(k), kvSet: (k,v) => kv.set(k,v), kvRemove() {}, registerKvMigration() {}},
    './music-api-defaults': {DEFAULT_NETEASE_API_BASE: 'https://netease.example', normalizeMusicApiBaseUrl: s => s, isDefaultNeteaseApiBase: () => true},
  }, {window: {}});
  const ne = (id, title = 'Song', artist = 'Singer') => ({id, title, artist, duration: 180});
  response = (s, type) => type === 'search' ? (s === 'netease' ? [ne(1)] : [track()]) : {url: 'https://audio.example/full', preview: false};
  assert.equal((await service.findPlayableMatch('Song', 'Singer')).result.source, 'netease');
  assert(!calls.some(c => c[1] === 'qq'), 'Full preferred song must not search alternate');
  calls.length = 0;
  response = (s, type) => type === 'search' ? (s === 'netease' ? [ne(1)] : [track()]) : {url: 'https://audio.example/' + s, preview: s === 'netease'};
  let found = await service.findPlayableMatch('Song', 'Singer');
  assert.equal(found.result.source, 'qq'); assert.equal(found.preview, false);
  assert.equal(calls.filter(c => c[0] === 'url').length, 2);
  calls.length = 0;
  response = (s, type) => type === 'search' ? (s === 'netease' ? [ne(1),ne(1),ne(2,'Song (Live)'),ne(3,'Song','Other')] : [track()]) : {url: 'https://audio.example/clip', preview: true};
  found = await service.findPlayableMatch('Song', 'Singer');
  assert.equal(found.result.source, 'netease'); assert.equal(found.preview, true);
  assert.equal(calls.filter(c => c[0] === 'url' && c[1] === 'netease').length, 1, 'Duplicate IDs and wrong versions must not resolve');
  assert.equal(await service.findPlayableMatch('Song', 'Singer', {onlyFull: true}), null);
  calls.length = 0;
  await service.findPlayableMatch('Song', 'Singer', {excludeId: 'netease_1'});
  assert(!calls.some(c => c[0] === 'url' && c[1] === 'netease'), 'Known failed ID must not retry');
  calls.length = 0;
  await service.unifiedSearch('Song', 'netease');
  assert(!calls.some(c => c[1] === 'qq'), 'Manual search must stay on selected platform');
  response = (s, type) => {if (s === 'netease') {preferred = 'qq'; return [];} throw Error('Stale search reached alternate');};
  assert.equal(await service.findPlayableMatch('Song', 'Singer'), null);
  console.log('PASS matching: preferred full, preview fallback, trial-only, wrong artist/version, duplicate/excluded IDs, selected-only search, platform race');
}
function provider() {
  let slots = [], cursor = 0, effects = [], bridge, preferred = 'qq', info = async () => ({url: '', preview: false}), fallback = async () => null, lyrics = async () => ({}), blob = async () => null;
  const events = [], audio = {paused: true, currentTime: 0, duration: 180, readyState: 1, src: '', addEventListener() {}, pause() {this.paused = true;}, async play() {this.paused = false;}};
  const react = {createContext: () => ({Provider: 'provider'}), useContext() {},
    useRef(v) {const i=cursor++; return slots[i] || (slots[i]={current:v});},
    useState(v) {const i=cursor++; if (!(i in slots)) slots[i]=typeof v==='function'?v():v; return [slots[i],v=>{slots[i]=typeof v==='function'?v(slots[i]):v;}];},
    useCallback: fn => fn, useMemo: fn => fn(), useEffect: fn => {effects.push(fn);}};
  const mod = load('lib/music-context.tsx', {
    react, 'react/jsx-runtime': {jsx: () => null}, './music-storage': {getAudioBlob: id => blob(id),markTrackPlayed: async () => {},updateTrackMeta() {}},
    './qq-music-service': {musicSource: t => t.source || (t.id.startsWith('qq_')?'qq':'local'), loadMusicSource: () => preferred, qqPlayInfo: (...a) => info(...a), qqLyrics: (...a) => lyrics(...a)},
    './music-service': {findPlayableMatch: (...a) => fallback(...a), getNeteasePlayInfo: (...a) => info(...a),getNeteaseLyricsInfo: async () => ({}),getNeteaseSongDetail: async () => null},
    './music-phone-collection': {recordPhoneMusic() {}}, './kv-db': {kvGet: () => null,kvSet() {},registerKvMigration() {}},
    './music-control-bridge': {registerMusicControlBridge: b => {bridge=b;}}, './chat-storage': {syncSharedMusicPosition() {}},
    './together-listening': {consumeListenTrackActor() {},recordListenTrack() {}},
  }, {Audio: function() {return audio;}, window: {addEventListener() {},removeEventListener() {},dispatchEvent: e => events.push(e)},CustomEvent: class {constructor(type, args) {this.type=type;this.detail=args.detail;}}});
  mod.MusicProvider({children: null}); effects.forEach(fn => fn());
  return {bridge, audio, events, setInfo: fn => {info=fn;}, setFallback: fn => {fallback=fn;}, setLyrics: fn => {lyrics=fn;},setSource: s => {preferred=s;},setBlob: fn => {blob=fn;}};
}
async function playback() {
  const p = provider(); let requests = 0;
  p.setInfo(async () => {throw Error('Original API failed');});
  p.setFallback(async (title, artist, options) => {
    assert.equal(options.excludeId, 'qq_one'); requests++;
    return {result:{source:'qq',qqTrack:track('qq_two')},playUrl:'https://audio.example/resolved',preview:false};
  });
  let result = await p.bridge.playTrack(track(), {single:true,startAt:70,allowFallback:true});
  assert(result.ok); assert.equal(result.track.id,'qq_two'); assert.equal(requests,1);
  assert.equal(p.audio.currentTime,70); assert.equal(p.audio.src,'https://audio.example/resolved');
  p.setInfo(async () => ({url:'https://audio.example/clip',preview:true}));
  p.setFallback(async () => null);
  result = await p.bridge.playTrack(track(),{allowFallback:true});
  assert(result.ok && result.track.preview); assert.match(result.message,/试听/);
  const slow = deferred();
  p.setInfo(id => id==='old'?slow.promise:Promise.resolve({url:'https://audio.example/new',preview:false}));
  const old = p.bridge.playTrack(track('qq_old'));
  await p.bridge.playTrack(track('qq_new'));
  slow.resolve({url:'https://audio.example/old',preview:false});
  assert.equal((await old).ok,false); assert.equal(p.audio.src,'https://audio.example/new');
  const lyric = deferred();
  p.setFallback(async () => ({result:{source:'qq',qqTrack:track()},playUrl:'https://audio.example/stale'}));
  p.setLyrics(() => lyric.promise);
  const pending = p.bridge.playByQuery('Song','Singer');
  await Promise.resolve(); p.setSource('netease'); lyric.resolve({});
  assert.equal((await pending).ok,false); assert.equal(p.audio.src,'https://audio.example/new');
  p.setLyrics(async () => ({}));
  const local = deferred(); p.setBlob(() => local.promise);
  const oldLocal = p.bridge.playTrack({...track('local_a'),source:'local'});
  await p.bridge.playTrack(track('qq_new'));
  local.resolve({}); await oldLocal;
  assert.equal(p.audio.src,'https://audio.example/new','Pending local load cannot overwrite newer online request');
  console.log('PASS provider: thrown original request falls back, resolved URL reused, seek retained, trial message, latest request wins, platform switch during lyrics, local/online race');
}
async function tools() {
  const played=[], queued=[];
  const bridge={getState:()=>({queue:[]}),playTrack:async(t,o)=>{played.push([t,o]);return {ok:true,track:t,message:'ok'};},playByQuery:async(...args)=>{played.push(args);return {ok:true,message:'ok'};},addToQueue:async rows=>{queued.push(rows);return {ok:true,queue:rows};}};
  const mocks=new Proxy({
    './music-control-bridge':{getMusicControlBridge:()=>bridge},
    './qq-music-service':{musicSource:t=>t.source},'./music-phone-collection':{loadPhoneMusic:()=>[]},
    './music-storage':{loadAllTracks:async()=>[]},
    './music-service':{unifiedSearch:async()=>[{source:'qq',qqTrack:track(),title:'Song',artist:'Singer'}]},
    './together-listening':{activeListenSession:()=>null},
  },{has:()=>true,get:(o,k)=>o[k]||{}});
  const api=load('lib/tool-executor.ts',mocks,{},['executeMusicSearchTool','executeMusicPlayTool','executeMusicQueueTool','formatMusicTrackForTool']);
  const search=await api.executeMusicSearchTool({query:'Song'});
  assert.equal(JSON.parse(search.data).results[0].songId,'qq_one');
  await api.executeMusicPlayTool({source:'qq',songId:'qq_one'},{characterId:'char'});
  assert.equal(played[0][0].id,'qq_one');assert.equal(played[0][1].allowFallback,true);
  await api.executeMusicPlayTool({query:'Song',artist:'Singer'},{characterId:'char'});
  assert.deepEqual(played[1],['Song','Singer']);
  await api.executeMusicQueueTool({query:'Song'},{characterId:'char'});
  assert.equal(queued[0][0].id,'qq_one');assert.equal(api.formatMusicTrackForTool(track()).source,'qq');
  console.log('PASS role tools: QQ search IDs, cached search-to-play, fallback enabled, explicit artist, QQ queue and source reporting');
}
async function cards() {
  const original={id:'card',sessionId:'session',content:'Original recommendation',mediaData:{musicTitle:'Song',musicArtist:'Singer',musicLastPosition:55}};
  let current=structuredClone(original), pending=deferred(), writes=0;
  const api=load('lib/music-card-data.ts',{
    './music-matching':match,'./music-storage':{loadAllTracks:async()=>[]},
    './music-service':{findBestMatch:()=>pending.promise,getNeteaseSongDetail:async()=>null},
    './chat-storage':{loadChatMessages:()=>current?[current]:[],updateMessageMediaData:(id,data)=>{current={...current,mediaData:data};writes++;}},
  },{window:{dispatchEvent(){}},CustomEvent:class{}});
  let job=api.bindMusicCard(original);await Promise.resolve();current=null;
  pending.resolve({qqTrack:track()});assert.equal(await job,null);assert.equal(writes,0);
  pending=deferred();current=structuredClone(original);job=api.bindMusicCard(original);await Promise.resolve();
  current={...current,mediaData:{...current.mediaData,musicTitle:'Edited song'}};
  pending.resolve({qqTrack:track()});assert.equal(await job,null);assert.equal(writes,0);
  pending=deferred();current=structuredClone(original);job=api.bindMusicCard(original);await Promise.resolve();pending.resolve({qqTrack:track()});
  assert.equal((await job).id,'qq_one');assert.equal(current.mediaData.musicLastPosition,55);
  const before=structuredClone(current);current={...current,mediaData:{...current.mediaData,musicArtist:'Edited artist'}};
  assert.equal(api.rebindPlayedMusicCard(before,'qq_one',track('qq_two'),80),false);
  current=structuredClone(before);assert(api.rebindPlayedMusicCard(before,'qq_one',{...track('qq_two'),duration:60},80));
  assert.equal(current.mediaData.musicLastPosition,60);assert.equal(current.content,'Original recommendation');
  console.log('PASS cards: deleted/edited bind rejected, progress retained, concurrent metadata edit rejects rebind, replacement clamps seek and preserves message');
}
(async () => {await matching();await playback();await tools();await cards();})().catch(e => {console.error(e);process.exitCode=1;});
