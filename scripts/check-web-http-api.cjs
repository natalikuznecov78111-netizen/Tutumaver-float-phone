// Client -> deployed relay -> upstream fixtures; no user credentials or external network.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),ts=require('typescript');
function load(file,mocks={},globals={}){
 const output={exports:{}};
 const noop=new Proxy({}, {get:()=>()=>{}});
 const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 vm.runInNewContext(code,{module:output,exports:output.exports,require:id=>id in mocks?mocks[id]:id.startsWith('node:')?require(id):noop,
  console:{log(){},warn(){}},URL,Headers,Request,Response,ReadableStream,Uint8Array,TextEncoder,TextDecoder,FormData,Blob,DOMException,AbortController,setTimeout,clearTimeout,encodeURIComponent,decodeURIComponent,...globals});
 return output.exports;
}
let resolved=[],native=false,nativeCalls=0,mode='json',calls=[],browserCalls=[],agents=[];
const target=load('lib/http-api-proxy-target.ts',{'node:dns/promises':{lookup:async host=>{resolved.push(host);return [{address:host==='private.example'?'127.0.0.1':'8.8.8.8',family:4}];}}});
class Agent{constructor(options){this.options=options;agents.push(this);}async close(){this.closed=true;}}
let pushTail;
const route=load('app/api/http-api-proxy/route.ts',{'@/lib/http-api-proxy-target':target,undici:{Agent,fetch:async(url,init)=>{
 calls.push({url:String(url),...init});
 // The actual socket must reuse the already validated public DNS result.
 init.dispatcher.options.connect.lookup('api.example',{all:true},(error,addresses)=>{assert.equal(error,null);assert.equal(addresses[0].address,'8.8.8.8');});
 if(mode==='redirect')return new Response('',{status:302,headers:{location:'http://127.0.0.1/secret'}});
 if(mode==='unauthorized')return new Response('invalid upstream key',{status:401});
 if(mode==='stream')return new Response(new ReadableStream({start(output){output.enqueue(new TextEncoder().encode('data: FIRST\n\n'));pushTail=()=>{output.enqueue(new TextEncoder().encode('data: SECOND\n\n'));output.close();};}}),{headers:{'content-type':'text/event-stream'}});
 if(mode==='embedding')return Response.json({data:[{embedding:[1,2]}]});
 return Response.json({data:[{id:'model-test'}],choices:[{message:{content:'SUMMARY'}}]});
}}});
const browserFetch=async(url,init={})=>{
 browserCalls.push({url,init});
 if(url==='/api/http-api-proxy')return route.POST(new Request('https://phone.example'+url,init));
 return new Response('direct');
};
const web=load('lib/web-api-transport.ts',{'@capacitor/core':{Capacitor:{isNativePlatform:()=>native}}},{fetch:browserFetch,window:{location:{origin:'https://phone.example'}}});
const nativeApi=load('lib/android-native-api.ts',{'./web-api-transport':web,'@capacitor/core':{Capacitor:{isNativePlatform:()=>native,getPlatform:()=> 'android'},CapacitorHttp:{request:async()=>{nativeCalls++;return {status:200,data:'{}',headers:{'content-type':'application/json'}};}}}},{fetch:browserFetch,atob});
const http=load('lib/llm-http.ts',{'./web-api-transport':web,'./offline-input-integrity':{assertOfflineInputIntegrity(){}}},{fetch:browserFetch});
const config={provider:'Custom',baseUrl:'http://api.example/v1',apiKey:'SYNTHETIC_KEY',defaultModel:'test-model'};
const helper=load('lib/api-helpers.ts',{'./web-api-transport':web,'./android-native-api':nativeApi});
const embedding=load('lib/memory-embedding.ts',{'./web-api-transport':web,'./android-native-api':nativeApi,'./api-helpers':helper});
(async()=>{
 let res=await nativeApi.fetchExternalApi('http://api.example/v1/models',{headers:{authorization:'Bearer SYNTHETIC_KEY'}});
 assert.equal((await res.json()).data[0].id,'model-test');assert.equal(calls.at(-1).method,'GET');assert.equal(calls.at(-1).headers.authorization,'Bearer SYNTHETIC_KEY');
 assert(calls.at(-1).url.startsWith('http://'),'scheme is preserved');
 const body={messages:[{role:'user',content:'HTTP_INPUT_001\n完整正文'}],stream:true};
 res=await http.fetchLlmPayload({url:'http://api.example/v1/chat/completions',headers:{'content-type':'application/json',authorization:'Bearer SYNTHETIC_KEY'},body,providerKind:'openai-compatible',messagesForLog:[]});
 await res.text();assert.equal(new TextDecoder().decode(calls.at(-1).body),JSON.stringify(body),'main generation forwarded without reserialization/truncation');
 const summary=await helper.simpleLLMCall(config,[{role:'user',content:'summary test'}]);assert.equal(summary.content,'SUMMARY');
 mode='embedding';assert.deepEqual(Array.from(await embedding.generateEmbedding('embedding test',{...config,defaultModel:'text-embedding-3-small'},{throwOnError:true})),[1,2]);
 mode='stream';res=await web.fetchWebApi('http://api.example/v1/chat/completions',{method:'POST',body:'{}'});
 assert.equal(res.headers.get('content-type'),'text/event-stream');
 const reader=res.body.getReader();assert(new TextDecoder().decode((await reader.read()).value).includes('FIRST'),'first chunk available before response completes');pushTail();assert(new TextDecoder().decode((await reader.read()).value).includes('SECOND'));await reader.read();assert(agents.at(-1).closed);
 mode='json';const form=new FormData();form.append('prompt','FORM_BODY_001');await (await web.fetchWebApi('http://api.example/v1/images/edits',{method:'POST',body:form})).text();
 assert(calls.at(-1).headers['content-type'].includes('multipart/form-data; boundary='));assert(new TextDecoder().decode(calls.at(-1).body).includes('FORM_BODY_001'));
 mode='unauthorized';res=await web.fetchWebApi('http://api.example/v1/models');assert.equal(res.status,401);assert.equal(await res.text(),'invalid upstream key','upstream 401 is not misreported as app login');
 mode='redirect';res=await web.fetchWebApi('http://api.example/v1/models');assert.equal(res.status,502);assert((await res.text()).includes('重定向'));assert.equal(calls.at(-1).redirect,'manual');
 const before=calls.length;
 for(const url of ['http://127.0.0.1/v1','http://2130706433/v1','http://10.0.0.1/v1','http://169.254.169.254/v1','http://localhost/v1','http://private.example/v1','http://[::1]/v1','http://[::ffff:127.0.0.1]/v1']){res=await web.fetchWebApi(url);assert.equal(res.status,400,url);}
 assert.equal(calls.length,before,'private targets never reach upstream');
 const denied=await route.POST(new Request('https://phone.example/api/http-api-proxy',{method:'POST',headers:{origin:'https://unrelated.example'}}));assert.equal(denied.status,403);
 mode='json';const reverseProxy=await route.POST(new Request('http://internal:3000/api/http-api-proxy',{method:'POST',headers:{host:'phone.example','x-forwarded-proto':'https',origin:'https://phone.example','x-rabbit-api-url':'http://api.example/v1/models'}}));assert.equal(reverseProxy.status,200);await reverseProxy.text();
 const aborted=new AbortController();aborted.abort();await assert.rejects(()=>web.fetchWebApi('http://api.example/v1',{signal:aborted.signal}),/取消/);
 await web.fetchWebApi('https://api.example/v1');assert.equal(browserCalls.at(-1).url,'https://api.example/v1','HTTPS retains direct transport');
 native=true;await nativeApi.fetchExternalApi('http://api.example/v1');assert.equal(nativeCalls,1,'Android keeps native HTTP');await web.fetchWebApi('http://api.example/v1');assert.equal(browserCalls.at(-1).url,'http://api.example/v1','web relay does not intercept native fetch');native=false;
 const staticWeb=load('lib/web-api-transport.ts',{'@capacitor/core':{Capacitor:{isNativePlatform:()=>false}}},{fetch:async()=>new Response('<html>static</html>'),window:{location:{origin:'https://static.example'}}});
 await assert.rejects(()=>staticWeb.fetchWebApi('http://api.example/v1'),/纯静态托管/);
 assert(target.isPublicApiAddress('8.8.8.8'));assert(target.isPublicApiAddress('2606:4700:4700::1111'));assert(!target.isPublicApiAddress('2001:db8::1'));
 console.log('PASS: hosted HTTP models/main generation/summary/embeddings, raw body and multipart, incremental SSE, upstream 401, redirects, DNS pinning/private targets, origin gate, cancellation, HTTPS/native isolation and static deployment errors.');
})().catch(error=>{console.error(error);process.exitCode=1});
