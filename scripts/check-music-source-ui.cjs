const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),assert=require('node:assert/strict'),React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
const track={id:'qq_1',source:'qq',title:'Song',artist:'Singer',duration:183};
const mocks={'react':React,'react/jsx-runtime':require('react/jsx-runtime'),'lucide-react':require('lucide-react'),'@/lib/music-context':{useMusicControls:()=>({currentTrack:null})},'@/lib/music-control-bridge':{getMusicControlBridge:()=>null},'@/lib/qq-music-service':{musicSource:t=>t.source,loadMusicSource:()=> 'qq'},'@/lib/music-phone-collection':{loadPhoneMusic:()=>[track]},'@/lib/back-navigation':{useAppBack(){}},'@/lib/kv-db':{registerKvMigration(){},kvGet(){return null},kvSet(){}}};
const exportsForTest={};vm.runInNewContext(ts.transpileModule(fs.readFileSync('components/music/music-sources.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports:exportsForTest,require:id=>{if(!(id in mocks))throw Error(id);return mocks[id]},setTimeout,clearTimeout});
const html=renderToStaticMarkup(React.createElement(exportsForTest.QQMusicMine,{onGoLocal(){},onOpenSettings(){}}));
for(const expected of ['music-mine-hero','music-mine-chips','music-mine-covers','music-mine-subtabs','music-song-duration','3:03'])assert(html.includes(expected),expected);
assert(!html.includes('读取 QQ 音乐中…'));assert(!html.includes('music-settings-btn-primary'));
console.log('PASS: QQ Mine renders the existing Music hero, shortcuts, cover rail and tabs; local QQ history and duration rendered; no large settings-button playlist header. Server render only.');

