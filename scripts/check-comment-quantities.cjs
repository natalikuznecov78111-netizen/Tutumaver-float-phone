const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),ts=require('typescript');
const kv=new Map(),modules={},noop=()=>{};let response={},calls=0,prompt='',serial=0;const drafts=[];
const me={id:'user:a',ownerId:'a',ownerType:'user',name:'我',handle:'@me',subscribers:10};const state={channels:[me],deals:[]};
const mocks={
 './kv-db':{kvGet:k=>kv.get(k),kvSet:(k,v)=>kv.set(k,v),registerKvMigration:noop},
 './content-prompt-settings':{contentPrompt:()=>''},'./content-language':{contentLanguageRule:()=>'',assertContentLanguage:rows=>{if(rows.includes('INVALID_LANGUAGE'))throw Error('language')}},
 './memory-event-meta':{revokeMemorySources:noop},'./ytb-storage':{loadYtbState:()=>state,ytbId:()=>`id${++serial}`,YTB_STRANGER_AVATAR:''},
 './ytb-engine':{channelPublic:()=>'',generateYtb:async(_c,p)=>{calls++;prompt=p;return response}},
 './ytb-video-storage':{updateVideos:noop,loadVideoState:()=>({videos:[],categories:[]}),putVideoDraft:d=>drafts.push(d),newVideoDraft:id=>({id:`d${++serial}`,channelId:id,comments:[],titleZh:'',descriptionZh:'',contentZh:'',categoryByChannel:{}}),videoSnapshot:v=>v},
 './calendar-storage':{loadOwnerCalendarPlans:()=>[]},'./short-term-assembler':{loadNativeTimeline:()=>[]},'./worldline-storage':{worldlineEventsForCharacter:()=>[],worldlineContextForApp:()=>''},
 './settings-storage':{loadBindingConfig:()=>({}),resolveBinding:()=>({apiConfigId:'api'}),loadApiConfigs:()=>[{id:'api'}],loadPresets:()=>[],loadWorldBooks:()=>[],resolveUserIdentity:()=>null},
 './character-storage':{loadCharacters:()=>[]},'./character-world-storage':{loadCharacterWorldGroups:()=>[]},'./native-online-voice':{nativeOnlineVoice:()=>''},
 './chat-engine':{sendLLMRequest:async(_a,_b,m)=>{calls++;prompt=m[0].content;return JSON.stringify(response)}},
 './novel-storage':{novelId:()=>`n${++serial}`,novelCommunityLanguage:()=>({mode:'any'})},'./novel-styles':{NOVEL_STYLES:[]},'jsonrepair':{jsonrepair:x=>x},
};
function load(name){if(modules[name])return modules[name];const exports={};modules[name]=exports;vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/'+name+'.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:id=>['./content-quantity','./generation-batch-result','./ytb-engagement'].includes(id)?load(id.slice(2)):mocks[id]||{},window:{dispatchEvent:noop},Event,Date,Math:Object.assign(Object.create(Math),{random:()=>0}),JSON,Number,String,Array,Set,Map,Object});return exports}
(async()=>{
 const q=load('content-quantity');for(const key of ['xInitial','forumInitial','yInitialComments','yShortInitial','novelReplies','novelComments','novelReviews'])assert.equal(JSON.stringify(q.contentQuantity(key)),JSON.stringify({min:8,max:10}),key);
 for(const key of ['xMore','yVideoComments','yShortMore','novelChapterMore','novelReviewMore'])assert.equal(q.contentQuantity(key).min,5,key);
 for(const key of ['forumMore','novelPostMore'])assert.equal(q.contentQuantity(key).min,8,key);
 assert.equal(q.contentQuantity('wQuietComments').min,4);assert.equal(q.contentQuantity('wNormalComments').min,8);assert.equal(q.contentQuantity('wLivelyComments').min,10);
 q.setContentQuantity('yShortInitial',{min:12,max:12});assert.equal(q.contentQuantity('yShortInitial').min,12);q.setContentQuantity('yShortMore',{min:3,max:3});assert.equal(q.contentQuantity('yShortMore').min,3);
 const shorts=load('ytb-shorts'),five=Array.from({length:5},(_,i)=>({original:`有效${i}`,text:`有效${i}`,rating:4}));
 response={shorts:[{creator:'@stranger',content:'猫在窗台上打了个滚。',comments:[...five,null,{},{}]}]};let before=calls;await shorts.generateShorts();assert.equal(calls-before,1);assert(prompt.includes('自带12–12条'));const item=shorts.loadShorts()[0];assert.equal(item.comments.length,5);
 response={comments:[{original:'追加一条'},{original:'追加二条'}]};before=calls;await shorts.generateShortComments(item);assert.equal(calls-before,1);assert(prompt.includes('生成3条'));assert.equal(shorts.loadShorts()[0].comments.length,7);
 // A tiny simulated total cannot reduce the configured initial request to five.
 q.setContentQuantity('yShortInitial',{min:8,max:10});const own=shorts.publishShort(me.id,{content:'我拍到了猫猫。',description:'',descriptionZh:'',tags:'',language:'none'});response={comments:five};before=calls;await shorts.generateShortComments(own,{initial:true});assert.equal(calls-before,1);assert(prompt.includes('生成8条'));assert.equal(shorts.loadShorts().find(s=>s.id===own.id).comments.length,5);
 const video=load('ytb-video-engine');response={videos:[{title:'测试',content:'中文画面',duration:'12:34',views:1,comments:[...five,null,{},{}]}]};before=calls;const ds=await video.generateVideoDrafts(me,{historical:false,allowedCollaborators:[],language:'none'},state);assert.equal(calls-before,1);assert(prompt.includes('8–10'));assert.equal(ds[0].comments.length,5);
 response={comments:[...five,null,{},{}]};before=calls;const first=await video.generateVideoComments({...ds[0],participantIds:[me.id]},me,state,8);assert.equal(calls-before,1);assert.equal(first.length,5);assert.equal(load('generation-batch-result').batchReportOf(first).kept,5);
 q.setContentQuantity('yVideoComments',{min:2,max:2});response={comments:[{original:'新的'}]};await video.generateVideoComments({...ds[0],comments:[],participantIds:[me.id]},me,state);assert(prompt.includes('2–2'),'manual retry uses append even if the first batch had zero valid rows');
 const novel=load('novel-engine'),ns={books:[],posts:[]};response={posts:[{text:'帖子',comments:[...five,null,{},{}]}]};before=calls;const posts=await novel.generateNovelPosts('zone',{people:[]},ns,1);assert.equal(calls-before,1);assert(prompt.includes('8–10'));assert.equal(posts[0].comments.length,5);
 response={comments:[...five,null,{text:'INVALID_LANGUAGE',rating:5},{}]};before=calls;const replies=await novel.generateNovelPostReplies(posts[0],ns);assert.equal(calls-before,1);assert.equal(replies.length,5);assert(prompt.includes('8–10'));
 const book={title:'小说',chapters:[{id:'chapter',published:true,text:'正文',comments:[]}],reviews:[]};before=calls;const cs=await novel.generateNovelComments(book,'chapter',8,ns);assert.equal(calls-before,1);assert.equal(cs.length,5,'one bad language must not discard five valid rows');
 assert.equal(novel.novelCommentQuantityKey(book,'chapter'),'novelComments');book.chapters[0].commentsInitialized=true;assert.equal(novel.novelCommentQuantityKey(book,'chapter'),'novelChapterMore');assert.equal(novel.novelCommentQuantityKey(book),'novelReviews');book.reviewsInitialized=true;assert.equal(novel.novelCommentQuantityKey(book),'novelReviewMore');
 console.log('PASS: configured defaults and independent overrides; 8 requested/5 retained, invalid rows dropped, one request only; manual next uses append after partial/empty first; tiny simulated totals do not truncate; WVS defaults unchanged.');
})().catch(e=>{console.error(e);process.exitCode=1});
