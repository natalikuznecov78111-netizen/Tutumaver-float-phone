const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const root=path.resolve(__dirname,'..');let count=0;
function check(label,pass){assert(pass,label);count++;console.log('PASS '+label);}
function source(file){return ts.createSourceFile(file,fs.readFileSync(path.join(root,file),'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);}
function find(sf,predicate){let match;const visit=node=>{if(!match&&predicate(node))match=node;else ts.forEachChild(node,visit)};visit(sf);assert(match,'production source node not found');return match;}
const sf=source('components/ytb/ytb-app.tsx');
const park=find(sf,node=>ts.isFunctionDeclaration(node)&&node.name?.text==='parkCurrentLive');
const parkJs=ts.transpileModule(park.getText(sf)+'\nexports.park=parkCurrentLive;', {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
let nav={current:{screen:{type:'stream',id:'live'}}},state={streams:[{id:'live',status:'live'}],backgroundId:null},writes=0;
const box={exports:{},navigationRef:{get current(){return nav}},ref:{get current(){return state}},backgroundTrackedId:{current:null},backgroundAdvanceAt:{current:0},commit:fn=>{state=fn(state);writes++}};
vm.runInNewContext(parkJs,box);
box.exports.park({type:'channel',id:'host'});
check('channel link keeps its live in background',state.backgroundId==='live');
check('channel link starts a fresh two-minute background wait',box.backgroundTrackedId.current==='live'&&box.backgroundAdvanceAt.current>Date.now()+110000);
state.backgroundId=null;box.exports.park({type:'thread',id:'dm'});
check('notification navigation keeps live in background',state.backgroundId==='live');
state.backgroundId=null;const before=writes;box.exports.park({type:'stream',id:'live'});
check('same stream opener does not restart background',writes===before&&state.backgroundId===null);
box.exports.park({type:'stream',id:'other'});
check('switching streams does not park the old stream',writes===before);
nav={current:{screen:{type:'channel',id:'host'}}};box.exports.park(null);
check('non-live route does not create background',writes===before);
nav={current:{screen:{type:'stream',id:'live'}}};state.streams[0].status='ended';box.exports.park(null);
check('ended replay does not become background live',writes===before);
state.streams[0].status='live';box.exports.park(null);
check('tab navigation keeps live in background',state.backgroundId==='live');
nav={current:{screen:{type:'stream',id:'latest'}}};state={streams:[{id:'latest',status:'live'}],backgroundId:null};box.exports.park({type:'group',id:'g'});
check('old event handler reads latest route rather than first render',state.backgroundId==='latest');

function backHandlers(file,priority,env){const sf=source(file),call=find(sf,node=>ts.isCallExpression(node)&&node.expression.getText(sf)==='useAppBack'&&node.arguments[2]?.getText(sf)===String(priority));return [0,1].map(index=>vm.runInNewContext('('+call.arguments[index].getText(sf)+')',env));}
let panel='rank',panelClosed=false;
const [ytBack,ytActive]=backHandlers('components/ytb/ytb-live-room.tsx',26,{get panel(){return panel},liveRoot:{current:{getClientRects:()=>[{}]}},setPanel:value=>{panel=value;panelClosed=true}});
check('contribution panel has active system-back handler',ytActive());ytBack();
check('system back closes local live panel',panelClosed&&panel===null);
check('closed panel releases system back',!ytActive());
const [,hiddenYtActive]=backHandlers('components/ytb/ytb-live-room.tsx',26,{panel:'tip',liveRoot:{current:{getClientRects:()=>[]}}});
check('hidden YouTube live cannot intercept another APP back',!hiddenYtActive());
let selected='voice-line',artistCommentsOpen=true,voiceClosed=false,commentsClosed=false;
const [wvsBack,wvsActive]=backHandlers('components/weverse/weverse-live-view.tsx',30,{get selectedVoiceSegmentId(){return selected},get artistCommentsOpen(){return artistCommentsOpen},liveRootRef:{current:{getClientRects:()=>[{}]}},setSelectedVoiceSegmentId:value=>{selected=value;voiceClosed=true},setArtistCommentsOpen:value=>{artistCommentsOpen=value;commentsClosed=true}});
check('WVS voice sheet intercepts system back',wvsActive());wvsBack();
check('voice sheet closes before underlying comments',voiceClosed&&!commentsClosed&&artistCommentsOpen);wvsBack();
check('WVS comments close before exit menu',commentsClosed&&!artistCommentsOpen);
check('closed WVS sheets release system back',!wvsActive());
const [,hiddenWvsActive]=backHandlers('components/weverse/weverse-live-view.tsx',30,{selectedVoiceSegmentId:'voice-line',artistCommentsOpen:true,liveRootRef:{current:{getClientRects:()=>[]}}});
check('hidden WVS live cannot intercept another APP back',!hiddenWvsActive());
// A late TTS response must not restart live audio after a call has taken over.
const speakNode=find(sf,node=>ts.isFunctionDeclaration(node)&&node.name?.text==='speak');
const speakJs=ts.transpileModule(speakNode.getText(sf)+'\nexports.speak=speak;', {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
let inCall=false,resolveSpeech,played=0;
const audioBox={exports:{},isCallAudioSessionActive:()=>inCall,notice:()=>{},unlockAudioPlayback:()=>{},run:async fn=>fn(),resolveUserVoiceConfig:()=>({}),resolveVoiceConfig:()=>({}),loadCharacters:()=>[],audioRequestId:{current:0},audio:{current:null},synthesizeSpeech:()=>new Promise(resolve=>{resolveSpeech=resolve}),playAudioBlobViaMediaElement:()=>{played++;return{abort(){}}}};
vm.runInNewContext(speakJs,audioBox);
(async()=>{
 let task=audioBox.exports.speak('台词',{ownerType:'user'});inCall=true;audioBox.audioRequestId.current++;resolveSpeech({});await task;
 check('late synthesis cannot play over a new call',played===0);
 inCall=false;task=audioBox.exports.speak('台词',{ownerType:'user'});audioBox.audioRequestId.current++;resolveSpeech({});await task;
 check('invalidated synthesis cannot restart after call ends',played===0);
 task=audioBox.exports.speak('台词',{ownerType:'user'});resolveSpeech({});await task;
 check('normal live speech still plays',played===1);
 console.log(`Live navigation audit: ${count} checks passed.`);
})().catch(error=>{console.error(error);process.exitCode=1});
