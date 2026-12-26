const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const root=path.resolve(__dirname,'..'),db=new Map();
const kv={kvGet:k=>db.get(k)||null,kvSet:(k,v)=>db.set(k,v),registerKvMigration(){},registerDynamicPrefix(){}};
const characters=[{id:'a',name:'A',timeZone:'Asia/Seoul'},{id:'b',name:'B',timeZone:'Asia/Seoul'}];
const plans=new Map();
const mocks={'./kv-db':kv,'./character-storage':{loadCharacters:()=>characters},'./calendar-storage':{loadOwnerCalendarPlans:(_t,id)=>[{items:plans.get(id)||[]}]},'./native-memory-update':{queueNativeMemoryUpdate(){}},'./memory-event-meta':{revokeMemorySources(){}},'./character-world-storage':{loadCharacterWorldGroups:()=>[]},'./settings-storage':{resolveUserIdentity:()=>({id:'u'})},'./ytb-video-context':{ytbVideoProjectionEntries:()=>[]}};
const credits=[],debits=[],rates={CNY:1,KRW:.0052,USD:7.1,JPY:.047};
const round=(n,c)=>['KRW','JPY'].includes(c)?Math.round(n):Math.round(n*100)/100;
mocks['./wallet-storage']={exchangeWalletAmount:(n,a,b)=>round(n*rates[a]/rates[b],b),loadWalletState:()=>({primaryCurrency:'CNY'}),recordWalletCredit:x=>{credits.push(x);return {ok:true}},recordWalletPayment:x=>{debits.push(x);return {ok:true}},roundWalletMoney:round,WALLET_CURRENCIES:Object.keys(rates),syncCustomWalletCurrencies(){},walletCurrency:c=>c in rates?c:'CNY',getActiveUserWalletIdentityId:()=> 'u'};
const cache=new Map();
function load(file){file=path.resolve(root,file);if(!path.extname(file))file+='.ts';if(cache.has(file))return cache.get(file).exports;const m={exports:{}};cache.set(file,m);const source=fs.readFileSync(file,'utf8');const result=ts.transpileModule(source,{reportDiagnostics:true,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}});assert(!result.diagnostics.some(d=>d.category===ts.DiagnosticCategory.Error),file+' syntax');const req=id=>id in mocks?mocks[id]:id.startsWith('.')?load(path.resolve(path.dirname(file),id)):require(id);vm.runInThisContext('(function(require,module,exports){'+result.outputText+'\n})',{filename:file})(req,m,m.exports);return m.exports;}
const activity=load('lib/live-activity'),storage=load('lib/ytb-storage'),runtime=load('lib/ytb-runtime'),policy=load('lib/ytb-policy'),memory=load('lib/ytb-memory'),world=load('lib/worldline-storage'),wvs=load('lib/weverse-live-memory');
const now=Date.parse('2026-11-25T13:10:00Z'),start=now-600000,end=now+3000000;
const a=storage.makeYtbChannel('a','character','alpha'),b=storage.makeYtbChannel('b','character','beta'),u=storage.makeYtbChannel('u','user','user');
a.disclosure='partial';assert.equal(policy.ytbRecognizes(a,b),false);
const group={...storage.makeYtbChannel('g','group','band'),settlementCurrency:'KRW',members:[{id:'ma',personId:'a',kind:'character',name:'Alpha',disclosure:'none'},{id:'mb',personId:'b',kind:'character',name:'Beta',disclosure:'none'}],distribution:{companyPercent:20,mode:'attending',weights:{ma:60,mb:40}}};
const state={...storage.emptyYtbState(),channels:[a,b,u,group]};
const row={id:'plan',title:'YouTube LIVE',location:'',date:'2026-11-25',startTime:'22:00',endTime:'23:00',source:'manual',busyLevel:2};plans.set('a',[row]);
db.set('ai_phone_ytb_v1',JSON.stringify(state));
assert.equal(activity.scheduledLives('a',now)[0].start,start);assert.equal(activity.liveActivity('a',now).platform,'ytb');assert(!activity.activeLivePrompt('a',now).includes('未来台词'));
assert(!activity.isLiveInteractionApp('theqoo'));assert(!activity.isLiveInteractionApp('chat',['offline']));assert(activity.isLiveInteractionApp('sms'));
const stream={id:'s',channelId:group.id,title:'LIVE',theme:'',cover:'',startedAt:start,endAt:end,status:'live',viewers:10,totalViewers:10,peakViewers:10,newSubscribers:0,lines:[{id:'old',kind:'speech',original:'B未入场',translated:'',at:start+1000,speakerId:'ma',speakerName:'Alpha'},{id:'during',kind:'speech',original:'B在场',translated:'',at:now-1000,speakerId:'ma',speakerName:'Alpha'},{id:'future',kind:'speech',original:'未来台词',translated:'',at:now+1000,speakerId:'ma',speakerName:'Alpha'}],comments:[],calls:[],watchedBy:[],leftBy:[],participants:[{...group.members[0],joinedAt:start},{...group.members[1],joinedAt:now-3000,leftAt:now}],groupRoster:group.members,distribution:group.distribution,settlementCurrency:'KRW'};
state.streams=[stream];db.set('ai_phone_ytb_v1',JSON.stringify(state));
const ctx=activity.activeLivePrompt('a',now);assert(ctx.includes('B在场'));assert(!ctx.includes('未来台词'));
const replay={...stream,status:'ended',saved:true,endedAt:now};const s={...state,streams:[replay]};
const text=memory.ytbMemorySources(s,'b').map(x=>x.text).join('\n');assert(text.includes('B在场'));assert(!text.includes('B未入场'));assert(!text.includes('未来台词'));
const e=runtime.allocateYtbEarning(s,group,{id:'x',kind:'tip',channelId:group.id,streamId:'s',amount:101,currency:'KRW',originalAmount:101,originalCurrency:'KRW',rate:1,at:now});assert.equal(e.allocations.reduce((n,x)=>n+x.amount,0),101);
const paid=runtime.normalizeYtbTip(100,'CNY',group,stream);assert.equal(paid.settledCurrency,'KRW');assert.equal(paid.settledAmount,19231);
const after=runtime.flushYtbTips({...state,streams:[{...stream,pendingTips:[{id:'sc',name:'user',channelId:u.id,original:'hello',translated:'',at:now,tip:paid}]}]},now);assert.equal(debits.length,1);assert.equal(runtime.flushYtbTips(after,now),after);assert.equal(after.streams[0].comments.length,1);
const finished=runtime.finishYtbStream(after,'s',now);assert.equal(finished.earnings.length,1);assert.equal(runtime.finishYtbStream(finished,'s',now),finished);assert.equal(runtime.ytbContributionRank(finished,group,finished.streams[0],true,now).rows[0].amount,19231);
const deleted=storage.deleteYtbRecording({...finished,streams:[{...finished.streams[0],saved:true}]},'s');assert.equal(deleted.earnings.length,1);
const w={id:'w',name:'world',archive:[],progressHistory:[],currentState:'',events:[],characterIds:['a','b'],createdAt:'',updatedAt:''};world.saveWorldlineState({worlds:[w],activeId:'w'});
const base={title:'LIVE',occurredAt:new Date(start).toISOString(),endsAt:new Date(now).toISOString(),people:{a:{access:'witnessed',perspective:''}}};
const ev=world.ensureLiveWorldEvent('w',{platform:'ytb',id:'s',state:'pending'},base);assert(ev.locked);assert.equal(world.worldlineEventsForCharacter('a').length,0);assert.equal(world.selectRecentPublicWorldEvents([ev],now).length,0);assert.equal(world.ensureLiveWorldEvent('w',{platform:'ytb',id:'s',state:'pending'},base).id,ev.id);
const published=world.ensureLiveWorldEvent('w',{platform:'ytb',id:'public',state:'ready'},base,'PUBLIC_LIVE_SUMMARY');
assert(published);assert(world.publicLiveContext('ytb',now).includes('PUBLIC_LIVE_SUMMARY'));
assert.equal(world.worldlineEventsForCharacter('a').length,0);
assert.equal(world.worldlineEventsForCharacter('b').length,0);
world.dismissLiveWorldEvent(ev);assert.equal(world.ensureLiveWorldEvent('w',{platform:'ytb',id:'s',state:'pending'},base),undefined);
const wlive={id:'wl',communityId:'w',title:'WVS',status:'ended',startedAt:start,endedAt:now,hostCharacterIds:['a'],participantPresence:[{characterId:'a',joinedAt:start,leftAt:now}],viewerPresence:[{characterId:'b',joinedAt:now-3000,leftAt:now}],segments:[{kind:'speech',characterId:'a',original:'earlier',createdAt:start+1000},{kind:'speech',characterId:'a',original:'heard',createdAt:now-1000}],comments:[]};assert.equal(wvs.buildWeverseLiveMemory(wlive,'b','W',id=>id).length,0);const wt=wvs.buildWeverseLiveMemory(wlive,'b','W',id=>id,true).map(x=>x.content).join('\n');assert(wt.includes('heard'));assert(!wt.includes('earlier'));
console.log('PASS live-11: schedule, identity, scoped activity, attendance, fixed-currency SC, deterministic payout, replay deletion, pending/dismissed public events, WVS viewer range');

// 089: solo stage and fan comments must never inherit a shared flag from later co-hosting.
const joined={...wlive,participantPresence:[...wlive.participantPresence,{characterId:'b',joinedAt:now-3000,leftAt:now}],viewerPresence:[],comments:[{id:'fan',authorType:'fan',authorId:'fan',authorName:'fan',body:'私人评论印象',createdAt:now-800}]};
const split=wvs.buildWeverseLiveMemory(joined,'a','W',id=>id,true);
assert(split.some(x=>!x.shared&&x.content.includes('earlier')));assert(split.some(x=>x.shared&&x.content.includes('heard')));assert(split.some(x=>!x.shared&&x.content.includes('私人评论印象')));assert(!split.some(x=>x.shared&&x.content.includes('earlier')));
const recognized={...u,disclosure:'full'};
const withComment={...s,channels:[a,b,recognized,group],streams:[{...replay,comments:[{id:'c-known',name:'anonymous',original:'known comment',translated:'',channelId:u.id,at:now-900,tip:{amount:1,currency:'KRW'},identitySnapshot:{[b.id]:{[u.id]:true}}},{id:'c-unknown',name:'anonymous',original:'unknown comment',translated:'',channelId:u.id,at:now-850,tip:{amount:1,currency:'KRW'},identitySnapshot:{[b.id]:{[u.id]:false}}}]}]};
const mem=memory.ytbMemorySources(withComment,'b').map(x=>x.text).join('\n');assert(mem.includes('用户（频道名user）'));assert(mem.includes('仅知网名，不得关联真人'));assert(mem.includes('known comment'));assert(mem.includes('unknown comment'));
console.log('PASS 089: WVS shared/personal scope and YTB historical identity snapshots');

// Later replay can mark a comment read, but cannot change what was known on the original live.
const later={...withComment,streams:withComment.streams.map(l=>({...l,visits:{[b.id]:{enteredAt:now+10000,replay:true,identities:{[u.id]:true}}},comments:l.comments.map(c=>c.id==='c-unknown'?{...c,readBy:{[b.id]:true}}:c)}))};
const originalMemory=memory.ytbMemorySources(later,'b').filter(x=>!x.cacheKey.endsWith(':replay')).map(x=>x.text).join('\n');assert(originalMemory.includes('仅知网名，不得关联真人'));assert(originalMemory.includes('unknown comment'));
console.log('PASS 089: later disclosure does not rewrite original live identity');

// A departure is exclusive; a genuine stream ending remains inclusive.
const boundaryLines=[{id:'heard-last',kind:'speech',original:'LEFT_BEFORE',at:now-1,speakerId:'ma'},{id:'not-heard',kind:'speech',original:'LEFT_AT_BOUNDARY',at:now,speakerId:'ma'}];
const departedStage={...stream,lines:boundaryLines,comments:[],saved:true,status:'ended',endedAt:now+5000};
const stageMemory=memory.ytbMemorySources({...state,streams:[departedStage]},'b').map(x=>x.text).join('\n');
assert(stageMemory.includes('LEFT_BEFORE'));assert(!stageMemory.includes('LEFT_AT_BOUNDARY'),'departed cohost cannot know the exact departure-time line');
const departedViewer={...departedStage,channelId:a.id,groupRoster:undefined,participants:[],visits:{[b.id]:{enteredAt:start,leftAt:now,identities:{}}}};
const viewerMemory=memory.ytbMemorySources({...state,streams:[departedViewer]},'b').map(x=>x.text).join('\n');
assert(viewerMemory.includes('LEFT_BEFORE'));assert(!viewerMemory.includes('LEFT_AT_BOUNDARY'),'departed viewer cannot know the exact departure-time line');
const endMemory=memory.ytbMemorySources({...state,streams:[{...departedViewer,endedAt:now}]},'b').map(x=>x.text).join('\n');
assert(endMemory.includes('LEFT_AT_BOUNDARY'),'the actual stream ending remains included');
console.log('PASS live audit: exclusive departures, inclusive stream ending for cohosts and viewers');

const stranger=storage.makeYtbChannel('once','npc','ONCE_ONLY'),followed=storage.makeYtbChannel('followed','npc','FOLLOWED');followed.subscribed=true;
const npcLive={...stream,id:'npc-once',channelId:stranger.id,participants:[],groupRoster:undefined,comments:[],lines:[],status:'live',saved:false,newSubscribers:0,totalViewers:10};
const npcState={...storage.emptyYtbState(),channels:[stranger,followed,a,group],streams:[npcLive]};
const endedNpc=runtime.finishYtbStream(npcState,npcLive.id,now);
assert(endedNpc.streams[0].summaryDismissed);assert(!storage.ytbShowsEndSummary(endedNpc,endedNpc.streams[0]));
assert(!storage.ytbShowsEndSummary({...npcState,channels:[followed]}, {...npcLive,channelId:followed.id}));
assert(storage.ytbShowsEndSummary(npcState,{...npcLive,channelId:a.id}));assert(storage.ytbShowsEndSummary(npcState,{...npcLive,channelId:group.id}));
assert.deepEqual(storage.ytbNpcMemberCandidates(npcState).map(c=>c.id),[followed.id]);
const pruned=storage.pruneTransientYtbChannels(npcState);assert(!pruned.channels.some(c=>c.id===stranger.id));assert(!pruned.streams.some(l=>l.channelId===stranger.id));assert(pruned.channels.some(c=>c.id===followed.id));
assert.equal(storage.pruneTransientYtbChannels({...npcState,backgroundId:npcLive.id}).channels.length,npcState.channels.length);
assert.equal(storage.pruneTransientYtbChannels(npcState,[stranger.id]).channels.length,npcState.channels.length);
assert.equal(storage.pruneTransientYtbChannels({...npcState,streams:[{...npcLive,status:'ended',saved:true}]}).channels.length,npcState.channels.length);
const configured={...npcState,channels:[...npcState.channels,{...group,members:[{id:'keep-npc',kind:'npc',personId:stranger.ownerId}]}]};
assert(storage.pruneTransientYtbChannels(configured).channels.some(c=>c.id===stranger.id));
assert(!storage.ytbNpcMemberCandidates(configured).some(c=>c.id===stranger.id));
console.log('PASS NPC lifecycle: no end summary, followed-only cast options, transient cleanup, active/saved/configured record retention');
