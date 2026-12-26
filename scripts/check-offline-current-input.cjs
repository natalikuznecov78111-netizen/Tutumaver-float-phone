// Isolated source-function integration. Native stores/model responses are fixtures; no real network.
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert/strict');
const ts=require('typescript');
const root=path.resolve(__dirname,'..');
const state={budget:1024,timeline:[],scene:null,trace:[],vision:false};
const actor={id:'actor-test',name:'TestActor',description:'Independent test actor',personality:'',scenario:'',first_mes:'',mes_example:''};
const time={systemTime:'2026-12-13',systemWeekday:'Sunday',systemTimeZone:'UTC',characterTime:'2026-12-13',characterWeekday:'Sunday',characterTimeZone:'UTC',timeContext:'',hasDifference:false};
const mocks={
 loadMemoryConfig:()=>({shortTermTokenBudget:state.budget,shortTermAllowedSources:{},automaticRawRetention:0,manualRawRetention:0}),
 loadCharacters:()=>[actor],netflixPausedContext:()=>null,getTwitterPrivateAccountContext:()=>'',
 loadChatOfflineSceneState:()=>state.scene,loadBindingConfig:()=>({}),resolveBinding:()=>({apiConfigId:'test-api'}),
 loadApiConfigs:()=>[{id:'test-api',enableImageRecognition:state.vision}],
 filterUserIdentityForCharacter:x=>x,scopeUserIdentity:x=>x,commonUserRelationship:()=>'',resolveUserIdentity:()=>({id:'test-user',name:'TestUser'}),
 relationshipSuggestionInstruction:()=>'',fixedRelationshipInstruction:()=>'',mediaPreferencePrompt:()=>'',activeLivePrompt:()=>'',isLiveInteractionApp:()=>false,
 readDwellingLayoutCache:()=>null,formatCharacterRelationsForPrompt:()=>'',matchesActiveTags:(tags,active)=>!tags||tags.every(t=>active.includes(t)),
 resolvePromptTimeAware:x=>x===true,formatPromptTimestamp:x=>x,getPromptTimestampOptionsForTimeContext:()=>({}),
 isReadingDiscussMessage:()=>false,isSystemInstructionMessage:()=>false,
};
const real=new Set(['private-access-context','llm-prompt-assembler','macro-engine','character-time','prompt-sanitizer','state-value-parser','token-counter','llm-provider-adapter','api-helpers','generation-parameters','memory-classification','memory-raw-retention','offline-prompt-builder','short-term-assembler','offline-input-integrity','online-input-integrity']);
const cache={};
function replaceFunction(source,name,body){const ast=ts.createSourceFile('x.ts',source,ts.ScriptTarget.Latest,true);const node=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text===name);assert(node?.body,name);return source.slice(0,node.body.pos)+' '+body+source.slice(node.body.end);}
function load(name){name=path.basename(name).replace(/\.ts$/,'');if(cache[name])return cache[name];
 let source=fs.readFileSync(path.join(root,'lib',name+'.ts'),'utf8');
 if(name==='short-term-assembler'){
  // Fixture seam only: app storage loaders are replaced, production filtering/budget algorithm stays intact.
  source=replaceFunction(source,'loadNativeTimeline','{ return globalThis.__state.timeline.map(e=>({...e})); }');
  source=source.replaceAll('const survivingMsgIndices = new Set<number>();','globalThis.__state.trace.push({history:JSON.parse(JSON.stringify(history)),pool:JSON.parse(JSON.stringify(pool)),survivingPool:JSON.parse(JSON.stringify(survivingPool)),budget});\n const survivingMsgIndices = new Set<number>();');
 }
 const mod={exports:{}};cache[name]=mod.exports;
 const req=specifier=>{const key=path.basename(specifier);if(real.has(key))return load(key);return new Proxy({}, {get:(_,k)=>{if(k==='__esModule')return false;if(k in mocks)return mocks[k];return (...args)=>{throw Error('Unmocked dependency '+specifier+'.'+String(k));};}});};
 const code=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 vm.runInNewContext('(function(require,module,exports){'+code+'\n})',{console,Date,URL,TextEncoder,Uint8Array,Buffer,globalThis:{__state:state},crypto:require('crypto').webcrypto})(req,mod,mod.exports);
 return mod.exports;
}
const builder=load('offline-prompt-builder'),short=load('short-term-assembler'),assembler=load('llm-prompt-assembler'),provider=load('llm-provider-adapter');
function extractFunctions(file,names,extra='',context={}){let source=fs.readFileSync(path.join(root,file),'utf8');const ast=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true);const picked=ast.statements.filter(n=>ts.isFunctionDeclaration(n)&&names.includes(n.name?.text)||ts.isVariableStatement(n)&&names.some(name=>n.getText(ast).includes('const '+name+' '))).map(n=>n.getText(ast));const mod={exports:{}};const code=ts.transpileModule(picked.join('\n')+'\n'+extra,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;vm.runInNewContext(code,{exports:mod.exports,module:mod,console,...context});return mod.exports;}
const integrity=load('offline-input-integrity');
const onlineIntegrity=load('online-input-integrity');
const guard=extractFunctions('lib/chat-engine.ts',['EMPTY_GENERATE_CONTINUATION_PROMPT','shouldApplyEmptyGenerateGuard','isRealUserHistoryMessage','isToolFlowHistoryMessage','isBlacklistEventHistoryMessage','appendEmptyGenerateGuardMessage']);
const annotation=extractFunctions('lib/group-chat-engine.ts',['annotateGroupHistory'],'',{loadCharacters:()=>[actor],formatRichMediaForHistory:assembler.formatRichMediaForHistory,stripStateAndInnerForPrompt:load('prompt-sanitizer').stripStateAndInnerForPrompt});
const session={id:'offline-test-session',contactId:actor.id};
const marker=(kind='enabled')=>({id:'test-preset',name:'TestPreset',prompts:[{identifier:'test-system',enabled:true,role:'system',content:'Independent offline reproduction.'},...(kind==='missing'?[]:[{identifier:'shortTermMemory',marker:true,enabled:kind!=='disabled',role:'system',content:''}])],prompt_order:[]});
const results=[];
async function runCase(name,options={}){
 state.budget=options.budget??1024;state.timeline=options.timeline??[];state.scene=options.noScene?null:{active:{storyStartedAt:options.storyAt??'2000-01-01T00:00:00.000Z',startedAt:'2026-12-13T00:00:00.000Z',status:options.sceneStatus??'active'}};state.trace=[];state.vision=!!options.image;
 const text=options.text??'OFFLINE_USER_INPUT_TEST_001';
 const currentSession={...session,isGroup:!!options.group};
 const history=builder.buildOfflinePromptHistory(currentSession,options.turns??[],text,options.image);
 if(options.retryFixed)history.push({id:'offline_retry_fixed',sessionId:session.id,role:'system',status:'sent',createdAt:'2026-12-12T00:00:00.000Z',content:'只重写指定的当前轮。后续已保留内容仅用于保持动作和结果衔接。'});
 const annotated=options.group?annotation.annotateGroupHistory(history,[actor.id],'TestUser'):history;
 // Execute the changed production build* pipeline, not a test reimplementation of its split/reserve/vision wiring.
 const file=options.group?'lib/group-chat-engine.ts':'lib/chat-engine.ts';
 const source=fs.readFileSync(path.join(root,file),'utf8');
 const start=source.indexOf('    const { history: budgetedHistory, currentInput } = splitOfflineInput(');
 const last='    const { history: promptHistory, currentInput: preparedCurrentInput } = splitOfflineInput(preparedHistory);';
 const end=source.indexOf(last,start)+last.length;
 assert(start>=0 && end>start);
 const pipeline=ts.transpileModule('exports.pipeline=async()=>{'+source.slice(start,end)+';return {promptHistory,preparedCurrentInput,unifiedRecentItems,wbActivationContext'+(options.group?'':',recentBlocks')+'};};',{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const imageFns=extractFunctions('lib/chat-engine.ts',['isVisionPromptImageMessage','hasVisionPromptImageData','stripVisionPromptImageData','applyVisionImagePromptLimit'],'',{normalizeVisionImagePromptLimit:x=>x});
 const contextBox={exports:{},...integrity,character:actor,resolvedAppId:'chat',historyForPrompt:history,annotatedHistory:annotated,participantIds:[actor.id],userName:'TestUser',session:currentSession,memConfig:{shortTermTokenBudget:state.budget},options:{excludeOfflineSessionId:session.id},isOfflineMode:true,protectedOnlineInputIds:undefined,isVisionPromptImageMessage:()=>false,usesNativeActions:false,promptTimestampOptions:{},groupPromptTimestampOptions:{},prepareShortTermContext:short.prepareShortTermContext,prepareGroupShortTermContext:short.prepareGroupShortTermContext,
  applyVisionImagePromptLimit:imageFns.applyVisionImagePromptLimit,resolveVisionImagePromptLimit:()=>options.imageLimit??4,
  config:{enableImageRecognition:state.vision},prepareVisionPromptImageMessage:async msg=>{if(options.missingAsset)msg.mediaUrl=undefined;},ChatEngineError:Error};
 vm.runInNewContext(pipeline,contextBox);
 const context=await contextBox.exports.pipeline();
 context.truncatedHistory=context.promptHistory;
 const preset=options.noPreset?null:marker(options.marker);
 if(options.assistantTail)preset.prompts.push({identifier:'assistant-tail',enabled:true,role:'assistant',content:'Follow offline output rules.'});
 const base={history:context.truncatedHistory,currentInput:context.preparedCurrentInput,preset,regexes:options.regexes??[],worldBooks:[],character:actor,userName:'TestUser',userIdentity:null,appId:options.group?'group_chat':'chat',appTags:[options.group?'group_chat':'chat','offline'],timeAware:!!options.timeAware,enableVision:state.vision,unifiedRecentItems:context.unifiedRecentItems,recentBlocks:context.recentBlocks};
 const llm=options.group?assembler.assembleGroupPromptPayload({...base,members:[{character:actor,worldBooks:[],longTermMemories:'',coreMemories:''}],groupName:'TestGroup',memberNames:[actor.name]}):assembler.assemblePromptPayload(base);
 guard.appendEmptyGenerateGuardMessage(llm,{preventEmptyGenerateRambling:true},history);
 // These are the same protocol adapter entry points used by both sendLLM* functions.
 const payloads=[];
 for(const protocol of ['Custom','Anthropic','Google'])for(const stream of [false,true]){
  const request=provider.buildProviderRequest({provider:protocol,baseUrl:protocol==='Custom'?'https://offline-audit.invalid/v1':undefined,apiKey:'SYNTHETIC_TEST_KEY',defaultModel:'test-model',enableImageRecognition:state.vision},preset,provider.toLlmRequestMessages(llm),{stream});
  payloads.push({protocol,stream,providerKind:request.providerKind,body:request.body,messagesForLog:request.messagesForLog});
 }
 const result={name,rawInput:text,group:!!options.group,scene:state.scene,budget:state.budget,builderHistory:history,trace:state.trace,truncatedHistory:context.truncatedHistory,unifiedRecentItems:context.unifiedRecentItems,llmMessages:llm,payloads,guardInjected:JSON.stringify(llm).includes('用户没有发送新消息'),inputSurvives:payloads.map(p=>({protocol:p.protocol,stream:p.stream,hasExactInput:text?JSON.stringify(p.body).includes(JSON.stringify(text).slice(1,-1)):null,hasSentinel:JSON.stringify(p.body).includes('OFFLINE_USER_INPUT_TEST_001')}))};
 if (text && !options.regexes) assert(result.inputSurvives.every(x=>x.hasExactInput),name+' current input must survive');
 if (context.preparedCurrentInput.length) assert(!result.guardInjected,name+' must not claim no input');
 if (options.marker==='disabled'||options.marker==='missing') assert(!JSON.stringify(llm).includes('NEWER_CROSS_APP_MEMORY_002'));
 if(text)assert(!context.truncatedHistory.some(m=>m.offlineCurrentInput), 'current input is not budgeted history');
 if(options.assistantTail)assert(llm.findIndex(m=>JSON.stringify(m.content).includes(text))<llm.findIndex(m=>JSON.stringify(m.content).includes('Follow offline output rules.')));
 if(options.timeAware)assert(JSON.stringify(llm).includes('2000-01-01T00:00:00.002Z'),'current story time retained');
 results.push(result);return result;
}
const cases=[];function run(name,options={}){cases.push([name,options]);}
const recent=[{id:'recent-moment-test',sourceApp:'moments',timestamp:'2026-12-13T01:00:00.000Z',content:'NEWER_CROSS_APP_MEMORY_002',postAuthorType:'user'}];
run('baseline-empty-history');
run('story-clock-retained',{timeAware:true});
run('group-story-clock-retained',{group:true,timeAware:true});
run('clock-and-prefix-do-not-mask-empty-regex',{group:true,timeAware:true,reject:/输入正则清空/,regexes:[{id:'test',rules:[{findRegex:'OFFLINE_USER_INPUT_TEST_001',replaceString:'',placement:[1],promptOnly:true}]}]});
run('old-story-newer-memory-budget-14',{budget:14,timeline:recent});
run('same-input-no-scene-budget-14',{budget:14,timeline:recent,noScene:true});
run('marker-disabled',{marker:'disabled',timeline:recent});
run('marker-missing',{marker:'missing',timeline:recent});
run('group-old-story-newer-memory',{group:true,budget:128,timeline:[{...recent[0],content:'NEWER_MEMORY '.repeat(30)}]});
run('group-marker-disabled',{group:true,marker:'disabled'});
run('group-marker-missing',{group:true,marker:'missing'});
run('retry-with-following-turns',{retryFixed:true});
run('group-retry-with-following-turns',{retryFixed:true,group:true});
run('long-current-input',{budget:128,text:'OFFLINE_USER_INPUT_TEST_001_START '+ 'x'.repeat(1600)+' OFFLINE_USER_INPUT_TEST_001_MIDDLE '+'y'.repeat(1600)+' OFFLINE_USER_INPUT_TEST_001_END'});
run('group-long-current-input',{group:true,budget:128,text:'OFFLINE_USER_INPUT_TEST_001 '+ 'x'.repeat(1600)});
run('minimum-budget',{budget:1});
run('spectator-empty',{text:''});
run('text-interactive-image',{image:{id:'test-image',usage:'interactive',recognition:'direct',ref:'data:image/png;base64,VEVTVA==',description:'TEST_IMAGE_DESCRIPTION'}});
run('text-interactive-image-evicts-text',{budget:30,timeline:recent,image:{id:'test-image',usage:'interactive',recognition:'direct',ref:'data:image/png;base64,VEVTVA==',description:'TEST_IMAGE_DESCRIPTION'}});
run('input-regex-removal',{reject:/输入正则清空/,regexes:[{id:'test-regex',rules:[{id:'rule1',findRegex:'OFFLINE_USER_INPUT_TEST_001',replaceString:'',placement:[1],promptOnly:true}]}]});
run('group-baseline',{group:true});
run('group-input-regex-removal',{group:true,reject:/输入正则清空/,regexes:[{id:'test',rules:[{findRegex:'OFFLINE_USER_INPUT_TEST_001',replaceString:'',placement:[1],promptOnly:true}]}]});
run('group-text-image',{group:true,budget:1,image:{usage:'interactive',recognition:'direct',ref:'data:image/png;base64,VEVTVA==',description:'TEST_IMAGE',prompt:'TEST_IMAGE'}});
run('current-image-limit-rejects',{reject:/互动图片/,imageLimit:0,image:{usage:'interactive',recognition:'direct',ref:'data:image/png;base64,VEVTVA==',description:'TEST_IMAGE',prompt:'TEST_IMAGE'}});
run('missing-current-asset-rejects',{reject:/互动图片/,missingAsset:true,image:{usage:'interactive',recognition:'direct',ref:'data:image/png;base64,VEVTVA==',description:'TEST_IMAGE',prompt:'TEST_IMAGE'}});
run('manual-interactive-image',{budget:1,image:{usage:'interactive',recognition:'manual',description:'MANUAL_IMAGE_DESCRIPTION',prompt:'MANUAL_IMAGE_DESCRIPTION'}});
run('decoration-is-private',{budget:1,image:{usage:'decoration',recognition:'direct',ref:'data:image/png;base64,VEVTVA==',description:'PRIVATE_DECORATION',prompt:'PRIVATE_DECORATION'}});
run('legal-input-regex',{text:'OFFLINE_USER_INPUT_TEST_001',regexes:[{id:'test',rules:[{findRegex:'OFFLINE_USER_INPUT_TEST_001',replaceString:'ALLOWED_REPLACEMENT',placement:[1],promptOnly:true}]}]});

run('long-history',{budget:256,turns:Array.from({length:80},(_,i)=>({id:'turn-'+i,userContent:'OLD_USER_'+i,assistantContent:'OLD_REPLY_'+i,summary:'',createdAt:'2026-12-12T00:00:00.000Z'}))});
run('large-newer-cross-app-memory-default-budget',{budget:100000,timeline:Array.from({length:600},(_,i)=>({...recent[0],id:'memory-'+i,content:'NEWER_CROSS_APP_MEMORY_'+i+' '+ 'x'.repeat(800)}))});
run('ui-minimum-budget-newer-memory',{budget:1000,timeline:[{...recent[0],content:'NEWER_MEMORY '+ 'x'.repeat(3984)}]});
run('assistant-preset-after-history',{assistantTail:true});
run('no-preset-fallback',{noPreset:true});
run('multiline-input',{text:'OFFLINE_USER_INPUT_TEST_001\n{"key":"✓"}'});
run('retry-target-with-image-only',{text:''});
run('paused-scene-prompt-budget',{sceneStatus:'paused',budget:1000,timeline:[{...recent[0],content:'NEWER_MEMORY '+ 'x'.repeat(3984)}]});
run('resumed-scene-prompt-budget',{sceneStatus:'active',budget:1000,timeline:[{...recent[0],content:'NEWER_MEMORY '+ 'x'.repeat(3984)}]});
class CaptureStop extends Error{}
const wireCaptures=[];let wireLabel='';
const captureFetch=async(url,init)=>{wireCaptures.push({label:wireLabel,url,body:JSON.parse(init.body)});throw new CaptureStop('CAPTURED_BEFORE_NETWORK');};
const http=extractFunctions('lib/llm-http.ts',['fetchLlmPayload'],'',{assertOfflineInputIntegrity:integrity.assertOfflineInputIntegrity,assertOnlineInputIntegrity:onlineIntegrity.assertOnlineInputIntegrity,fetch:captureFetch,fetchWebApi:captureFetch});
const send=extractFunctions('lib/chat-engine.ts',['sendLLMRequest','sendLLMStreamRequest'],'',{
 ...integrity,...onlineIntegrity,...load('private-access-context'),console:{log:()=>{}},loadChatSessions:()=>[],loadCharacters:()=>[],
 applyChatPluginLlmRequest:async(preset,messages)=>({preset,messages}),worldlineContextForApp:()=>'',
 toLlmRequestMessages:provider.toLlmRequestMessages,buildProviderRequest:provider.buildProviderRequest,
 publishDebugPromptSnapshot:()=>({id:'test-snapshot'}),AbortController,setTimeout,clearTimeout,DOMException,
 attachExternalAbort:()=>()=>{},fetchLlmPayload:http.fetchLlmPayload,
 failDebugTokenRound:()=>{},recordErrorDiagnostic:()=>{},ChatEngineError:CaptureStop,
});
let activeBuild,activeStream=false,activeScene;
const speech=extractFunctions('lib/offline-dialogue.ts',['offlineSpeechInstruction']);
const genContext={PRIVATE_ACCESS_MARKER:load('private-access-context').PRIVATE_ACCESS_MARKER,buildChatPromptMessages:async()=>activeBuild,buildGroupChatPromptMessages:async()=>activeBuild,
 loadChatOfflineSceneState:()=>activeScene,loadCharacters:()=>[actor],offlineSpeechInstruction:speech.offlineSpeechInstruction,
 isSessionStreamingEnabled:()=>activeStream,sendLLMRequest:send.sendLLMRequest,sendLLMStreamRequest:send.sendLLMStreamRequest};
const singleGenerate=extractFunctions('lib/chat-engine.ts',['generateOfflineChatCompletion'],'',genContext);
const groupGenerate=extractFunctions('lib/group-chat-engine.ts',['generateGroupOfflineChatCompletion'],'',genContext);
(async()=>{
 for(const [name,options] of cases){if(options.reject)await assert.rejects(()=>runCase(name,options),options.reject);else {try{await runCase(name,options);}catch(error){error.message=name+": "+error.message;throw error;}}}
 for(const r of results)for(const protocol of ['Custom','Anthropic','Google'])for(const stream of [false,true]){
  wireLabel=r.name+'/'+protocol+'/'+(stream?'stream':'non-stream');
  const config={provider:protocol,baseUrl:protocol==='Custom'?'https://offline-audit.invalid/v1':undefined,apiKey:'SYNTHETIC_TEST_KEY',defaultModel:'test-model',enableImageRecognition:r.builderHistory.some(m=>!!m.mediaUrl)};
  activeStream=stream;activeScene=r.scene;activeBuild={llmMessages:structuredClone(r.llmMessages),config,character:actor,preset:null,regexes:[],userIdentity:{name:'TestUser'}};
  const fn=r.group?groupGenerate.generateGroupOfflineChatCompletion:singleGenerate.generateOfflineChatCompletion;
  try{await fn({...session,isGroup:r.group,participantIds:[actor.id]},r.builderHistory,{onStreamDelta:()=>{}});assert.fail('Network seam did not stop');}catch(e){assert.equal(e.message,'CAPTURED_BEFORE_NETWORK');}
 }
 for(const r of results){r.httpCaptures=wireCaptures.filter(x=>x.label.startsWith(r.name+'/'));assert.equal(r.httpCaptures.length,6);
  for(let i=0;i<r.httpCaptures.length;i++){if(r.rawInput)assert.equal(JSON.stringify(r.httpCaptures[i].body).includes(JSON.stringify(r.rawInput).slice(1,-1)),r.inputSurvives[i].hasExactInput,r.name+' final wire differs');assert.equal(JSON.stringify(r.httpCaptures[i].body).includes('用户没有发送新消息'),r.guardInjected,r.name+' guard differs');}
 }
 const frontend=[];
 function handler(name,context){const source=fs.readFileSync(path.join(root,'components/chat/chat-room.tsx'),'utf8');const ast=ts.createSourceFile('chat-room.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);let found;function visit(n){if(ts.isVariableDeclaration(n)&&n.name.getText(ast)===name)found=n;ts.forEachChild(n,visit);}visit(ast);assert(found,name);const code=ts.transpileModule('const '+found.getText(ast)+';exports.handler='+name+';',{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;const exports={};vm.runInNewContext(code,{exports,console,...context});return exports.handler;}
 async function invokeFront(name,{group=false,image=null,retry=false,imageOnly=false,index=0,failSync=false,failEngine=false,newDraft=''}={}){
  const input=imageOnly?'':'OFFLINE_USER_INPUT_TEST_001';const target={id:'target',userContent:input,assistantContent:'old',createdAt:'2026-12-12T00:00:00.000Z',userImage:image};
  const turns=retry?[...(index?[{id:'previous',userContent:'before',assistantContent:'before',createdAt:target.createdAt}]:[]),target,{id:'later',userContent:'later',assistantContent:'later',createdAt:target.createdAt}]:[];
  const fsession={...session,isGroup:group,participantIds:[actor.id]};const capture={name,input,toasts:[]};
  state.scene={active:{storyStartedAt:'2000-01-01T00:00:00.000Z',startedAt:'2026-12-13T00:00:00.000Z'}};state.vision=!!image;
  const ref={current:'STALE_PENDING_TEXT'};let draft=input;
  const noop=()=>{};const context={offlineSceneBusy:false,isOfflineGenerating:false,pendingOfflineImage:image,pendingOfflineUserText:'STALE_PENDING_TEXT',session:fsession,
   ensureChatOfflineScene:noop,loadChatOfflineTurns:()=>turns,loadChatOfflineReplyVersionSets:()=>({}),cancelFollowUp:noop,
   setShowPlusMenu:noop,setShowEmojiPanel:noop,setShowStickerPanel:noop,setRichModal:noop,setPendingOfflineUserText:x=>{capture.pending=x;},offlineGenerationInputRef:ref,
   setIsOfflineGenerating:noop,offlineStreamAccumRef:{current:''},setOfflineStreamPreview:noop,
   createOfflineGenerationRun:()=>({runId:'test-run',controller:new AbortController()}),isOfflineGenerationRunActive:()=>true,finishOfflineGenerationRun:()=>true,
   buildOfflinePromptHistory:(...args)=>{if(failSync)throw Error('synthetic-build-failure');return builder.buildOfflinePromptHistory(fsession,...args);},offlineMusicContext:()=>'',
   generateOfflineChatCompletion:async(s,h)=>{capture.engine='single';capture.engineHistory=h;if(failEngine)throw Error('synthetic-api-failure');return {content:'synthetic-reply',summary:''};},
   generateGroupOfflineChatCompletion:async(s,h)=>{capture.engine='group';capture.engineHistory=h;return {content:'synthetic-reply',summary:''};},
   appendChatOfflineTurn:t=>{capture.saved=t;return t;},setPendingOfflineImage:noop,setOfflineTurns:noop,
   isAbortLikeError:()=>false,offlineTextInputRef:{current:{setText:x=>{capture.restored=x;draft=x;},restoreIfEmpty:x=>{if(!draft.trim()){capture.restored=x;draft=x;}}}},showChatToast:x=>capture.toasts.push(x),
   resolveBinding:mocks.resolveBinding,loadBindingConfig:mocks.loadBindingConfig,loadApiConfigs:mocks.loadApiConfigs,
   setActiveOfflineTarget:noop,commitChatOfflineReplyRetry:noop,
  };
  const returned=handler(retry?'handleOfflineRetryFrom':'handleOfflineSend',context)(retry?'target':input);
  if(retry)capture.accepted=await returned;else {capture.accepted=returned;if(returned)draft=newDraft;}
  await new Promise(resolve=>setImmediate(resolve));capture.finalInputRef=ref.current;capture.draft=draft;frontend.push(capture);
 }
 await invokeFront('single-send-with-stale-state');await invokeFront('group-send-with-stale-state',{group:true});
 const image={id:'front-image',usage:'interactive',recognition:'direct',ref:'data:image/png;base64,VEVTVA==',description:'TEST_IMAGE_DESCRIPTION'};
 await invokeFront('image-and-text-send',{image});await invokeFront('retry-text-and-image',{retry:true,image});
 await invokeFront('retry-first-image-only',{retry:true,image,imageOnly:true});await invokeFront('retry-later-image-only',{retry:true,image,imageOnly:true,index:1});
 assert(frontend[0].engineHistory.some(m=>m.content.includes('OFFLINE_USER_INPUT_TEST_001')));assert(frontend[1].engineHistory.some(m=>m.content.includes('OFFLINE_USER_INPUT_TEST_001')));
 assert(frontend[2].engineHistory.some(m=>m.mediaType==='image'));assert(frontend[3].engineHistory.some(m=>m.mediaType==='image'));

 assert(frontend[4].engineHistory.some(m=>m.mediaType==='image'),'first image-only retry reaches engine');
 assert(frontend[5].engineHistory.some(m=>m.mediaType==='image'),'later image-only retry keeps target image');
 assert(!frontend.some(f=>f.toasts.length),'all normal frontend cases accepted');
 await invokeFront('sync-failure-restores-input',{failSync:true});
 await invokeFront('api-failure-restores-input',{failEngine:true});
 await invokeFront('failure-keeps-new-draft',{failEngine:true,newDraft:'NEXT_DRAFT'});
 assert.equal(frontend[6].draft,'OFFLINE_USER_INPUT_TEST_001');
 assert.equal(frontend[7].draft,'OFFLINE_USER_INPUT_TEST_001');
 assert.equal(frontend[8].draft,'NEXT_DRAFT');
 const positive=results.find(r=>r.name==='text-interactive-image');
 const config={provider:'Custom',baseUrl:'https://offline-audit.invalid/v1',apiKey:'SYNTHETIC_TEST_KEY',defaultModel:'test-model',enableImageRecognition:true};
 function request(messages=positive.llmMessages,cfg=config){return integrity.protectOfflineInputRequest(provider.buildProviderRequest(cfg,null,provider.toLlmRequestMessages(messages)),integrity.getOfflineInputRequirement(positive.llmMessages));}
 assert.doesNotThrow(()=>request());
 assert.throws(()=>request(positive.llmMessages.filter(m=>m.role!=='user')),/丢失/,'plugin deletes user input');
 assert.throws(()=>request(positive.llmMessages.map(m=>m.role==='user'?{...m,role:'system'}:m)),/丢失/,'plugin changes semantic role');
 assert.throws(()=>request(positive.llmMessages.map(m=>typeof m.content==='string'?m:{...m,content:m.content.filter(p=>p.type!=='image_url')})),/丢失/,'plugin drops visual');
 assert.throws(()=>request(positive.llmMessages,{...config,enableImageRecognition:false}),/丢失/,'API vision gate cannot silently omit current picture');
 const payload=request();payload.body.messages=payload.body.messages.filter(m=>m.role!=='user');
 const before=wireCaptures.length;
 assert.throws(()=>http.fetchLlmPayload(payload),/丢失/,'HTTP boundary checks after payload mutation');
 assert.equal(wireCaptures.length,before,'corrupt input never reaches fetch');
 const proxyPayload={...request(),serverProxy:true};
 wireLabel='proxy';try{await http.fetchLlmPayload(proxyPayload);}catch(error){assert.equal(error.message,'CAPTURED_BEFORE_NETWORK');}
 assert.equal(wireCaptures.at(-1).url,'/api/llm-proxy');
 assert(!wireCaptures.at(-1).body.body.includes('offlineInputRequirement'));
 const legal=results.find(r=>r.name==='legal-input-regex');assert(JSON.stringify(legal.llmMessages).includes('ALLOWED_REPLACEMENT'));
 // Legacy summary supplementation remains a separate task and keeps all current text/visual parts.
 for(const group of [false,true]){
  let calls=0;
  const built={llmMessages:structuredClone(positive.llmMessages),config,character:actor,preset:null,regexes:[],userIdentity:{name:'TestUser'}};
  const summaryContext={...genContext,buildChatPromptMessages:async()=>built,buildGroupChatPromptMessages:async()=>built,loadChatOfflineSceneState:()=>null,isSessionStreamingEnabled:()=>false,
   stripPresetTexts:text=>text,throwIfAborted:()=>{},
   parseOfflineResponse:raw=>({content:raw.match(/<content>([\s\S]*?)<\/content>/)?.[1]||'',summary:raw.match(/<summary>([\s\S]*?)<\/summary>/)?.[1]||'',rawText:raw,summaryTag:'summary'}),
   sendLLMRequest:async(_config,_preset,messages)=>{calls++;if(calls===1)return '<content>REPLY</content>';
    assert.equal(integrity.getOfflineInputRequirement(messages),undefined,'auxiliary request must not inherit main contract');
    assert(JSON.stringify(messages).includes('OFFLINE_USER_INPUT_TEST_001'),'summary keeps current words');
    assert(JSON.stringify(messages).includes('data:image/png;base64,VEVTVA=='),'summary keeps interactive picture');
    return '<summary>SUMMARY</summary>';
   }};
  const file=group?'lib/group-chat-engine.ts':'lib/chat-engine.ts',name=group?'generateGroupOfflineChatCompletion':'generateOfflineChatCompletion';
  const completed=await extractFunctions(file,[name],'',summaryContext)[name]({...session,isGroup:group,participantIds:[actor.id]},positive.builderHistory);
  assert.equal(completed.summary,'SUMMARY');assert.equal(calls,2);
 }

 console.log(`PASS: ${cases.length} offline assembly cases, ${results.length*6} production generate/send/HTTP requests, ${frontend.length} frontend send/retry cases, protocol/role/vision corruption rejection proxy body integrity and legacy summary isolation.`);
})().catch(e=>{console.error(e);process.exitCode=1;});
