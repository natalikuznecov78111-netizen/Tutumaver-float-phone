const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
function load(file,stubs={}){const m={exports:{}};const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;new Function('require','module','exports',code)(id=>{assert(id in stubs,id);return stubs[id]},m,m.exports);return m.exports;}
let enabled=true,sent=[],group=false,buildOptions,reported;
const adapter=load('lib/llm-provider-adapter.ts',{'./online-input-integrity':load('lib/online-input-integrity.ts'),'./personality-prompt-engine':{getPersonalityReport:()=>undefined},'./generation-parameters':{resolveEnabledGenerationParameters:()=>new Set()},'./api-helpers':{buildChatCompletionsUrl:url=>url+'/chat/completions',buildRequestHeaders:()=>({}),determineBaseUrl:c=>c.baseUrl,isNativeAnthropicApi:c=>c.provider==='anthropic',isNativeGoogleApi:c=>c.provider==='gemini'}});
const request=async(config,preset,messages)=>{
 sent=messages;
 for(const provider of ['openai','anthropic','gemini']){
  const payload=adapter.buildProviderRequest({...config,provider,baseUrl:'https://test.invalid',apiKey:'test',defaultModel:'test'},preset,messages);
  const body=JSON.stringify(payload.body);
  for(const frame of frames)assert.equal(body.includes(frame.url.split(',')[1]),enabled,'final '+provider+' payload must match vision setting and exact frame bytes');
 }
 return JSON.stringify(group?[{characterId:'a',original:'A'},{characterId:'b',original:'B'}]:[{original:'one',translated:'一'},{original:'two',translated:'二'}]);
};
const source=ts.createSourceFile('group.ts',fs.readFileSync('lib/group-chat-engine.ts','utf8'),ts.ScriptTarget.Latest,true);
const node=source.statements.find(s=>ts.isFunctionDeclaration(s)&&s.name?.text==='generateGroupRawCompletion');
const code=ts.transpileModule(node.getText(source).replace(/^export /,''),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText;
const generateGroupRawCompletion=new Function('buildGroupChatPromptMessages','sendLLMRequest',code+';return generateGroupRawCompletion')(async()=>({llmMessages:[],config:{enableImageRecognition:enabled,defaultModel:'test'},preset:null,regexes:[]}),request);
const engine=load('lib/netflix-engine.ts',{'./group-chat-engine':{generateGroupRawCompletion},'./chat-engine':{buildChatPromptMessages:async(session,history,options)=>{assert.equal(session.visionImagePromptLimit,0);buildOptions=options;return{config:{enableImageRecognition:enabled},preset:null,llmMessages:[],regexes:[]}},sendLLMRequest:request},'./chat-storage':{loadChatSessions:()=>[{id:'linked',contactId:'a',visionImagePromptLimit:0,visionImagePromptLimitUsesGlobal:false}]},'./character-storage':{loadCharacters:()=>[{id:'a',name:'A'},{id:'b',name:'B'}]},'./settings-storage':{},'./api-helpers':{},'./bilingual-text':{},'./netflix-storage':{visibleNetflixLines:w=>w.lines,formatNetflixTime:n=>String(n)}});
const frames=[1,2,3].map(n=>({at:n,url:'data:image/jpeg;base64,'+Buffer.from('unique-frame-'+n).toString('base64')}));
const base={id:'watch',title:'本地影片',episodeTitle:'正片',episodeId:'ep',lines:[],participants:['a'],updatedAt:1,position:3,duration:10};
const parts=()=>sent.flatMap(m=>Array.isArray(m.content)?m.content:[]).filter(p=>p.type==='image_url');
(async()=>{
 for(const participants of [['a'],['a','b']]){
  group=participants.length>1;enabled=true;reported=undefined;
  const replies=await engine.summonNetflixRoom({...base,participants},frames,'字幕','播放中',new AbortController().signal,n=>reported=n);
  assert.equal(reported,3);assert.deepEqual(parts().map(p=>p.image_url.url),frames.map(f=>f.url));assert(parts().every(p=>p.image_url.detail==='high'));
  assert.equal(new Set(replies.map(l=>l.responseRoundId)).size,1);assert(replies[0].responseRoundId);
  if(!group)assert(!buildOptions.attachedImages,'explicit video frames do not pass through Chat image limits/compression');
  enabled=false;await engine.summonNetflixRoom({...base,participants},frames,'字幕','播放中',new AbortController().signal,n=>reported=n);assert.equal(reported,0);assert.equal(parts().length,0);
 }
 const media=load('lib/netflix-media.ts');let drawn;
 const video={readyState:2,videoWidth:1920,videoHeight:1080,currentTime:15,seeking:false};
 const canvas={width:0,height:0,getContext:()=>({drawImage:(...args)=>drawn=args}),toDataURL:()=>frames[0].url};
 global.document={createElement:name=>{assert.equal(name,'canvas');return canvas;}};
 const captured=media.captureNetflixFrame(video,640);assert.equal(drawn[0],video);assert.deepEqual(drawn.slice(1),[0,0,640,360]);assert.equal(captured.at,15);assert.equal(captured.url,frames[0].url);assert.equal(canvas.width,0);
 assert.throws(()=>media.captureNetflixFrame({...video,seeking:true},640),/正在跳转/);
 canvas.toDataURL=()=> 'data:,';assert.throws(()=>media.captureNetflixFrame(video,640));
 console.log('PASS Netflix frame pipeline: exact player element, frame time/size, invalid/seeking guards; all three exact frame bytes preserved for single/group, Chat limit zero bypass, high detail, vision-off report, shared response round IDs. No external API or device decoder test.');
})().catch(e=>{console.error(e);process.exitCode=1});
