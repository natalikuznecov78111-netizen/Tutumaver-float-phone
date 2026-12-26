const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
function moduleFrom(file,mocks={}){const exp={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:exp,require:id=>{if(id==='./ytb-engagement')return moduleFrom('lib/ytb-engagement.ts',{});if(!(id in mocks))throw Error('Unexpected dependency '+id);return mocks[id];},window:{dispatchEvent(){}},Event,Date,Math,JSON,Number,Array,String,Set});return exp;}
(async()=>{
 const {createPullRefreshGesture:make}=moduleFrom('lib/pull-refresh-gesture.ts');
 let g=make();g.begin(0,100,true);g.move(0,190);g.move(0,110);assert.equal(g.release(),false,'pulling back cancels');
 g=make();g.begin(0,100,true);g.move(0,190);assert.equal(g.release(),true);assert.equal(g.release(),false,'one release cannot refresh twice');
 g=make();g.begin(0,100,false);g.move(0,250);assert.equal(g.release(),false,'returning from another slide cannot refresh');
 g=make();g.begin(0,200,true);g.move(0,150);g.move(0,300);assert.equal(g.release(),false,'an upward swipe never re-arms mid-gesture');
 g=make();g.begin(0,100,true);g.move(100,110);g.move(0,250);assert.equal(g.release(),false,'horizontal swipes stay cancelled');
 g=make();g.begin(0,100,true);g.move(0,190);g.cancel();assert.equal(g.release(),false);
 const kv=new Map();let count=0,translations=0,response={},instruction='',fail=false;
 const data=moduleFrom('lib/ytb-shorts.ts',{
  './content-prompt-settings':{contentPrompt:()=>''},'./content-quantity':{contentQuantity:()=>({min:5,max:5}),quantityTarget:r=>r.min,quantityPrompt:r=>String(r.min)},'./memory-event-meta':{revokeMemorySources(){}},'./ytb-video-storage':{updateVideos:f=>f({receipts:[]})},
  './kv-db':{kvGet:k=>kv.get(k),kvSet:(k,v)=>kv.set(k,v),registerKvMigration(){}},
  './ytb-storage':{ytbId:()=>String(Math.random()),YTB_STRANGER_AVATAR:'/avatar.png',loadYtbState:()=>({channels:[{id:'me',ownerType:'user',name:'我',handle:'@me',subscribers:100}]})},
  './content-language':{contentLanguageRule:()=>''},
  './ytb-engine':{generateYtb:async(_,prompt)=>{count++;instruction=prompt;if(fail)throw Error('test failure');return response;}},
  './ytb-video-engine':{translateVideoTexts:async(texts,language)=>{translations++;assert.equal(language,'韩语');assert.equal(texts[0],'中文简介');return ['한국어 소개'];}},
 });
 assert(data.loadShorts().every(x=>x.comments.length===5));assert.equal(count,0,'built-in comments use no generation');
 const comments=Array.from({length:5},(_,i)=>({name:'网友'+i,original:'评论'+i,translated:''}));
 response={shorts:[{creator:'@new',content:'猫从窗边跳下来。',description:'一只猫',comments}]};
 await data.generateShorts();assert.equal(count,1);assert.equal(data.loadShorts()[0].comments.length,5);assert(instruction.includes('自带5条'));
 response={shorts:[{creator:'@partial',content:'一段画面。',comments:[null,{original:'保留这条'},{}]}]};
 const partial=await data.generateShorts();assert.equal(count,2);assert.equal(data.loadShorts()[0].comments.length,1);assert(partial.includes('不足5条'));
 const draft={description:'中文简介',descriptionZh:'',content:'中文画面。',tags:'',language:'none'};
 const plain=await data.translateShortCaption(draft);assert.equal(translations,0);assert.equal(plain.description,'中文简介');assert.equal(plain.descriptionZh,'');
 const translated=await data.translateShortCaption({...draft,language:'ko'});assert.equal(translations,1);assert.equal(translated.description,'한국어 소개');assert.equal(translated.descriptionZh,'中文简介');
 const reverted=await data.translateShortCaption({...translated,language:'none'});assert.equal(translations,1);assert.equal(reverted.description,'中文简介');assert.equal(reverted.descriptionZh,'');
 const published=data.publishShort('me',draft);fail=true;await assert.rejects(()=>data.generateShortComments(published));assert(data.loadShorts().some(x=>x.id===published.id),'comment failure preserves published video');fail=false;
 data.toggleFavorite('me','shorts',published.id);data.toggleFavorite('other','shorts',published.id);data.toggleFavorite('me','videos','video-keep');
 data.deleteShort(published.id);assert(!data.loadShorts().some(x=>x.id===published.id));assert.equal(data.favoritesFor('me').shorts.length,0);assert.equal(data.favoritesFor('other').shorts.length,0);assert.equal(data.favoritesFor('me').videos[0],'video-keep');
 console.log('PASS: release-only refresh, cancel/retract, first-slide boundary, one-shot gestures; bundled/default comments in one generation, partial retention, publish failure preservation; translation API vs Chinese-only; all-user Shorts favorite cleanup.');
})().catch(e=>{console.error(e);process.exitCode=1;});

