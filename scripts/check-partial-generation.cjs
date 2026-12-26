const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('node:assert/strict');
const ts=require(process.env.TYPESCRIPT_PATH||'typescript');
const root=path.resolve(__dirname,'..');
let response={},calls=0,uid=0;const kv=new Map();
const noop=()=>undefined;
const settings={loadBindingConfig:()=>({appDefaults:{},characterBindings:[]}),resolveBinding:()=>({apiConfigId:'api'}),loadApiConfigs:()=>[{id:'api',apiKey:'test'}],loadPresets:()=>[],loadWorldBooks:()=>[],resolveUserIdentity:()=>null};
const mocks={
 './settings-storage':settings,'./kv-db':{kvGet:k=>kv.get(k),kvSet:(k,v)=>kv.set(k,v),registerDynamicPrefix:noop},
 './error-diagnostics':{recordErrorDiagnostic:noop},'jsonrepair':{jsonrepair:x=>x},
 './chat-engine':{sendLLMRequest:async()=>{calls++;return JSON.stringify(response)},buildChatPromptMessages:async()=>({config:{},preset:null,llmMessages:[],regexes:[],character:{name:'C'}})},
 './chat-storage':{createOrGetSession:()=>({id:'session'}),loadChatMessages:()=>[]},
 './character-storage':{loadCharacters:()=>[]},'./character-world-storage':{loadCharacterWorldGroups:()=>[]},
 './native-online-voice':{nativeOnlineVoice:()=>''},
 './content-prompt-settings':{contentPrompt:()=>''},'./content-quantity':{contentQuantity:()=>({min:3,max:5}),quantityPrompt:()=> '3至5'},
 './content-language':{assertContentLanguage:texts=>{if(texts.some(t=>t==='bad-language'))throw Error('language')},contentLanguageRule:()=>''},
 './novel-storage':{novelId:()=>String(++uid),novelCommunityLanguage:()=>({mode:'any'})},'./novel-styles':{NOVEL_STYLES:[]},
 './llm-prompt-assembler':{isWorldBookEntryActivated:()=>true},'./question-box-storage':{newBoxId:()=>String(++uid),loadBoxState:()=>({socialSourcesByCharacter:{}})},
 './ytb-engine':{generateYtb:async()=>{calls++;return response}},'./ytb-history':{newYtbFan:()=>({id:String(++uid)}),fanSum:rows=>rows.reduce((n,r)=>n+r.amount,0),validateYtbHistory:noop},
 './bilingual-text':{splitBilingualText:t=>t.includes(' | ')?{original:t.split(' | ')[0],translated:t.split(' | ')[1]}:null},
};
const cache={};
function load(name,extra=''){
 if(cache[name]&&!extra)return cache[name];
 const source=fs.readFileSync(path.join(root,'lib',name+'.ts'),'utf8')+extra;
 const out=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true},reportDiagnostics:true});
 assert.equal((out.diagnostics||[]).filter(d=>d.category===1).length,0,name+' syntax');
 const module={exports:{}};
 const req=id=> id==='./generation-batch-result'?load('generation-batch-result'):id==='./content-translation'?load('content-translation'):mocks[id]||{};
 vm.runInNewContext(out.outputText,{module,exports:module.exports,require:req,console,Date,Math,Set,Map,JSON,Number,String,Array,Object,Error,RegExp,Promise},{filename:name});
 if(!extra)cache[name]=module.exports;return module.exports;
}
const batch=load('generation-batch-result');
const report=r=>batch.batchReportOf(r);
async function main(){
 const browser=load('browser-collection');
 const video=i=>({title:'title'+i,titleZh:'标题',author:'作者',description:'简介',descriptionZh:'简介',tags:[],pairing:'BG',comments:[{author:'A',text:'B',translation:'C'},null]});
 response={items:[video(0),null,...Array.from({length:5},(_,i)=>video(i+1))]};
 let n=calls,r=await browser.generateBrowserVideos('user','');assert.equal(calls-n,1);assert.equal(r.length,6);assert.equal(report(r).invalid,1);assert.equal(r[0].comments.length,1);assert.equal(browser.loadBrowserCollection('user').items.length,6);
 response={items:Array.from({length:12},(_,i)=>video(i))};r=await browser.generateBrowserVideos('user','search');assert.equal(r.length,12);assert.equal(report(r).invalid,0);
 response={items:[null]};await assert.rejects(()=>browser.generateBrowserVideos('user',''));assert.equal(browser.loadBrowserCollection('user').items.length,12);
 // Original index 1 remains the favorite after original row 0 is rejected.
 response={items:[null,video(1)],searchHistory:['search',null],favoriteIds:[],favoriteIndexes:[1]};r=await browser.generateBrowserVideos('role','');assert.equal(r.length,1);assert.equal(browser.loadBrowserCollection('role').favorites[0].id,r[0].id);
 const novel=load('novel-engine');response={posts:[{text:'有效帖文',comments:[{text:'一条回复'},null]},null,{text:'bad-language'}]};n=calls;r=await novel.generateNovelPosts('zone',{people:[]},{books:[],posts:[]},7);assert.equal(calls-n,1);assert.equal(r.length,1);assert.equal(r[0].comments.length,1);assert.equal(report(r).invalid,2);
 const box=load('question-box-engine');const session={ownerId:'user',questions:[],maxQuestions:7,participantIds:[]};response={questions:[{text:'中文问题'},null,{text:'English'},...Array.from({length:8},()=>({text:'另一道问题'}))]};n=calls;r=await box.generateBoxQuestions(session,7);assert.equal(calls-n,1);assert.equal(r.length,9);assert.equal(report(r).returned,11);assert.equal(report(r).invalid,2);
 response={questions:[{text:'English'}]};r=await box.generateBoxQuestions(session,7);assert.equal(r.length,0);assert.equal(report(r).invalid,1);
 const fans=load('ytb-history-engine');response={views:10,subscribers:2,sc:0,business:0};const history=await fans.generateYtbHistory({}, {fans:[]},{views:'',subscribers:'',sc:'',business:''},'');assert.equal(history.views,10);const one={id:'old',name:'Old',handle:'@old',amount:4};response={fans:[null,{id:'extra',name:'Other',amount:1},{id:'old',name:'Updated',amount:4}]};n=calls;r=await fans.generateYtbFans({members:[]},{fans:[one],sc:4,includeUser:false,currency:'USD'},{channels:[]},'user',one);assert.equal(calls-n,1);assert.equal(r.fans.length,1);assert.equal(r.fans[0].name,'Updated');assert.equal(report(r).invalid,1);assert.equal(report(r).ignored,1);assert.equal(r.sc,4);
 // Parser-only export tests actual calendar implementation without running model APIs.
 const request={characterIds:['a','b'],fromDate:'2026-12-01',toDate:'2026-12-05',mode:'separate',sharedPairs:[],existingMode:'replan'};
 // Date and schedule normalizers are dependencies of the real parser.
 const dateMock={normalizeTime:s=>/^\d{2}:\d{2}$/.test(s)?s:'',formatIsoDate:d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
 mocks['./calendar-utils']=dateMock;mocks['./calendar-storage']={normalizeGeneratedScheduleItems:rows=>rows.map((r,i)=>({...r,id:'i'+i}))};
 const cal2=load('calendar-engine','\nexport {parseRangeScheduleResponse as testParse};');
 const item={date:'2026-12-02',startTime:'12:00',endTime:'13:00',title:'活动'};
 r=cal2.testParse(JSON.stringify({characters:[{characterId:'a',items:[item,null]}]}),request,[{id:'a',name:'A'},{id:'b',name:'B'}]);assert.equal(r.length,1);assert.equal(r[0].ownerId,'a');assert.equal(r[0].items.length,1);assert.equal(r.incomplete,true);assert.equal(r.missingOwners,1);assert.equal(report(r).invalid,1);
 assert.throws(()=>cal2.testParse(JSON.stringify({characters:[{characterId:'a',items:[null]}]}),request,[]));
 settings.resolveBinding=()=>({apiConfigId:'api',translationApiConfigId:'api'});response={texts:['only-one']};const translation=load('content-translation');n=calls;const original='First | 第一条\nSecond | 第二条';r=await translation.translateGeneratedContent(original,'chat');assert.equal(r,original);assert.equal(calls-n,1);
 const values=batch.withBatchReport([1,2],{requested:7,returned:6,invalid:0,kept:6});assert.equal(JSON.stringify(values),'[1,2]');assert.match(batch.formatBatchReport(report(values)),/返回 6 条，其中 0 条不合格，保留 6 条/);
 console.log('PASS: partial, excess, all-invalid, favorite indexes, short comments, language isolation, mixed questions, single fan scope, calendar preservation, translation fallback; no extra API calls.');
}
main().catch(e=>{console.error(e);process.exitCode=1});
