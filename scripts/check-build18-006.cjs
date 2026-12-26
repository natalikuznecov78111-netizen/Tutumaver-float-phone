// Behavioral regression: exact storage and sharing code, mocked external dependencies.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),ts=require('typescript');
const kv=new Map(),posted=[],opened=[],revoked=[];let api=0;
const channels=[{id:'user',ownerType:'user',ownerId:'u',name:'我',handle:'@me'},{id:'author',ownerType:'character',ownerId:'a',name:'作者',handle:'@author'},{id:'peer',ownerType:'character',ownerId:'p',name:'朋友',handle:'@peer'}];
let state={channels,threads:[],groups:[{id:'community',channelId:'peer',joined:true,messages:[]}]},serial=0;
const mocks={
 './kv-db':{kvGet:k=>kv.get(k),kvSet:(k,v)=>kv.set(k,v),registerKvMigration(){}},
 './memory-event-meta':{revokeMemorySources:ids=>revoked.push(...ids)},
 './ytb-storage':{loadYtbState:()=>state,saveYtbState:s=>state=s,ytbId:()=>`id${++serial}`,makeYtbChannel:(id)=>channels.find(c=>c.ownerId===id)},
 './ytb-runtime':{settledEarning(){},ytbAvailability:()=>({free:true})},
 './chat-share-targets':{resolveChatShareSession:id=>({id,isGroup:id==='group',participantIds:['a','p']})},
 './chat-storage':{pushChatMessage:m=>posted.push(m)},
 './character-storage':{loadCharacters:()=>[{id:'a',name:'作者'},{id:'p',name:'朋友'}]},
 './chat-notification-events':{openSharedChatSession:id=>opened.push(id)},
 './reverse-phone-state':{activeReverse:()=>false},'./ytb-policy':{ytbRecognizes:()=>true},
 './native-memory-update':{queueNativeMemoryUpdate(){}},'./default-notification-sounds':{DEFAULT_PHONE_RINGTONE:''},'./sms-storage':{},
 './ytb-engine':{generateYtb(){api++;throw Error('Sharing must not generate')}},
};
function load(file){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:id=>{if(!(id in mocks))throw Error('Unexpected dependency: '+id);return mocks[id]},window:{dispatchEvent(){}},Event,Date,Math,JSON,Number,String,Array,Set});return exports}
mocks['./ytb-engagement']=load('lib/ytb-engagement.ts');const storage=load('lib/ytb-video-storage.ts');mocks['./ytb-video-storage']=storage;
const short={id:'short',channelId:'author',creator:'@author',content:'短视频画面',description:'短视频简介',comments:[]};mocks['./ytb-shorts']={loadShorts:()=>[short]};const sharing=load('lib/ytb-video-share.ts');
const video={...storage.newVideoDraft('author'),id:'video',title:'标题',content:'原内容',description:'简介',duration:'12:34',views:10000,comments:[{id:'comment',original:'好看',name:'观众'}]};
storage.saveVideoState({...storage.emptyVideoState(),videos:[video]});
for(const id of ['video','short']){sharing.shareYtbVideoToChat(id,'a');sharing.shareYtbVideoToChat(id,'group');sharing.shareYtbVideoInApp(id,'user','peer');sharing.shareYtbVideoInApp(id,'user','community',true)}
assert.equal(api,0);assert.equal(posted.length,4);assert.equal(opened.length,4);assert.equal(state.threads[0].messages.length,2);assert.equal(state.groups[0].messages.length,2);
const snapshot=posted[0].mediaData.ytbVideoSnapshot;video.comments[0].original='已编辑';assert.equal(snapshot.comments[0].original,'好看');
storage.deleteYtbVideo('video');assert.equal(storage.loadVideoState().videos.length,0);assert.equal(snapshot.content,'原内容');assert.equal(state.threads[0].messages[0].videoSnapshot.content,'原内容');assert.equal(state.groups[0].messages[0].videoSnapshot.content,'原内容');assert.equal(api,0);
// Missing comments in old imports must not make the entire collection disappear.
storage.saveVideoState({...storage.emptyVideoState(),videos:[{...video,comments:undefined},{...video,id:'second'}]});const migrated=storage.loadVideoState();assert.equal(migrated.videos.length,2);assert.equal(migrated.videos[0].comments.length,0);assert(migrated.videos[0].commentCount>=5);
const phones=load('lib/phone-storage.ts');kv.set(phones.PHONE_KEY,JSON.stringify({calls:[null,{id:'old',favorite:false},{id:'ok',transcript:[null,{id:'x',role:'user',original:'保留'}]}]}));const calls=phones.loadPhoneState().calls;assert.equal(calls.length,2);assert.equal(calls[0].transcript.length,0);assert.equal(calls[1].transcript.length,1);assert.equal(calls[0].favorite,false);
console.log('PASS: video/Shorts shares to Chat single/group and YouTube DM/community; immutable snapshots survive deletion; no generation call; legacy missing comments/transcripts retained.');
