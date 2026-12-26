const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
let native=true,nativeCalls=[],webCalls=[],status=200,payload={base_resp:{status_code:0},voice_cloning:[{voice_id:'voice-a',description:'我的音色',created_time:123},{}]},networkError;
const output={exports:{},require:id=>{
    assert.equal(id,'./android-tts');
    return {usesAndroidTtsTransport:()=>native,fetchAndroidTts:async(url,init)=>{
        nativeCalls.push({url,init});if(networkError)throw networkError;
        return typeof payload==='string'?new Response(payload,{status}):Response.json(payload,{status});
    }};
},fetch:async(url,init)=>{webCalls.push({url,init});return Response.json(payload,{status});},Response,console};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname,'../lib/minimax-voices.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,output);
const get=output.exports.fetchMinimaxVoices;
(async()=>{
    let voices=await get({apiKey:' test-key '});
    assert.equal(nativeCalls[0].url,'https://api.minimaxi.com/v1/get_voice');
    assert.equal(nativeCalls[0].init.headers.Authorization,'Bearer test-key');
    assert.deepEqual(JSON.parse(nativeCalls[0].init.body),{voice_type:'voice_cloning'});
    assert.equal(webCalls.length,0);assert.equal(voices[0].id,'voice-a');assert.equal(voices[0].name,'我的音色');assert.equal(voices.length,1);
    payload={base_resp:{status_code:'0'},data:{voice_cloning:[{id:'voice-b'}]}};
    voices=await get({apiKey:'key',baseUrl:'https://api.minimax.io/v1/'});
    assert.equal(nativeCalls.at(-1).url,'https://api.minimax.io/v1/get_voice');assert.equal(voices[0].id,'voice-b');
    payload={base_resp:{status_code:1008,status_msg:'余额错误'}};await assert.rejects(()=>get({apiKey:'key'}),/余额错误/);
    payload='not json';await assert.rejects(()=>get({apiKey:'key'}),/格式无效/);
    payload={message:'接口拒绝'};status=401;await assert.rejects(()=>get({apiKey:'key'}),/接口拒绝/);
    status=200;networkError=new Error('native unavailable');await assert.rejects(()=>get({apiKey:'key'}),/native unavailable/);assert.equal(webCalls.length,0,'native failure must not fall back to the website');networkError=undefined;
    const before=nativeCalls.length;await assert.rejects(()=>get({apiKey:' '}),/API Key/);assert.equal(nativeCalls.length,before);
    native=false;payload={ok:true,voices:[{id:'web-voice',name:'网页音色'}]};voices=await get({apiKey:'key',baseUrl:'https://relay.example/v1'});
    assert.equal(webCalls.length,1);assert.equal(webCalls[0].url,'/api/voice/minimax-voices');assert.equal(JSON.parse(webCalls[0].init.body).baseUrl,'https://relay.example/v1');assert.equal(voices[0].id,'web-voice');assert.equal(nativeCalls.length,before);
    console.log('PASS: MiniMax Android voice list uses native get_voice for domestic/global endpoints; no website fallback, trimmed credentials, shape/error handling; browser proxy preserved.');
})().catch(error=>{console.error(error);process.exitCode=1;});
