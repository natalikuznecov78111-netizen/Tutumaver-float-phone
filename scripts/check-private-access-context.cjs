// Source-level integration with in-memory credentials and intercepted HTTP only.
const fs = require("node:fs"), path = require("node:path"), ts = require("typescript"), assert = require("node:assert/strict");
global.fetch = () => { throw Error("Network disabled"); };
global.window = {dispatchEvent() {}};
const dialogs = [{id:"s1",contactId:"a"}, {id:"s2",contactId:"b"}];
const actors = [{id:"a",name:"甲",description:"虚构测试角色"}, {id:"b",name:"乙",description:"另一个角色"}];
const myself = {id:"u",name:"测试用户"};
const noop = () => {}, empty = () => "", list = () => [], val = x => () => x;
const kv = new Map(), requests = [], logs = [], snapshots = [], errors = [], worldlineFocus=[];
let responseText = "收到了。", responseReason = "", status = 200, provider = "Google";
const replyQueue=[];
const globalReply=()=>responseText;
const preset = {id:"p",name:"fixture",prompts:[{identifier:"p1",name:"系统",enabled:true,role:"system",content:"正在测试一个虚构会话。"}]};
const config = () => ({id:"a1",provider,defaultModel:"fixture-model",apiKey:"not-a-real-key", ...(provider==="Google" || provider==="Custom" ? {baseUrl:"https://fixture.invalid/v1"}:{})});
const real = new Set(("online-input-integrity chat-engine private-access-context checkphone-access icity-access offline-input-integrity offline-dialogue bilingual-text content-tag-utils checks-scope checkphone-config settings-types character-time prompt-time generation-parameters prompt-sanitizer state-value-parser macro-engine llm-prompt-assembler llm-provider-adapter api-helpers app-tag-settings chat-avatar-intent sse-json offline-prompt-builder chat-offline-storage abort-utils token-counter").split(" "));
const mocks = {
    "kv-db": {kvGet:k=>kv.get(k)||null,kvSet:(k,v)=>kv.set(k,v),kvRemove:k=>kv.delete(k),registerKvMigration:noop,registerDynamicPrefix:noop},
    "chat-storage": {loadChatSessions:val(dialogs),loadChatAppSettings:val({timeAware:false}),getLatestCharacterStateValues:list,resolveVisionImagePromptLimit:val(1),isSessionStreamingEnabled:()=>false},
    "character-storage": {loadCharacters:val(actors)},
    "settings-storage": {resolveUserIdentity:val(myself),loadApiConfigs:()=>[config()],loadBindingConfig:val({}),resolveBinding:val({apiConfigId:"a1",presetId:"p"}),loadPresets:val([preset]),loadWorldBooks:list,loadRegexes:list},
    "short-term-assembler": {prepareShortTermContext:(_a,_id,o)=>({recentBlocks:[],truncatedHistory:o.history,wbActivationContext:"",unifiedRecentItems:[]})},
    "chat-plugin-storage": {buildChatPluginPromptFragments:empty},
    "chat-plugin-hooks": {runChatPluginTransform:async(_p,data)=>data,emitChatPluginEvent:noop},
    "debug-store": {setDebugPromptSnapshot:s=>snapshots.push(s),beginDebugTokenRound:noop,finishDebugTokenRound:noop,failDebugTokenRound:noop,mergeDebugStreamUsage:(_o,u)=>u},
    "memory-service": {retrieveMemoriesForPrompt:async()=>null,retrieveCoreMemoriesForPrompt:async()=>null},
    "memory-storage": {loadMemoryConfig:val({shortTermTokenBudget:10000})},
    "sms-storage": {loadSms:val({realNumber:""})},
    "music-share-format": {MUSIC_SHARE_FORMAT_INSTRUCTION:"音乐协议"},
    "tool-storage": {getEnabledTools:list},
    "user-knowledge": {filterUserIdentityForCharacter:x=>x},
    "wallet-storage": {loadWalletState:val({primaryCurrency:"CNY",commonCurrencies:[]}),getWalletVisibleCurrencies:list},
    "phone-reconcile": {reconciliationKnowledge:val("RECONCILIATION_SENTINEL"),requestReconciliation:noop},
    "chat-status-region": {getStatusRegionConfig:val({})},
    "custom-sticker-storage": {getCustomStickerNames:list,getCustomStickerExample:empty},
    "api-log-store": {pushApiLog:l=>logs.push(l)},
    "worldline-storage": {worldlineContextForApp:(_id,{focusText})=>{worldlineFocus.push(focusText);return "WORLDLINE_SENTINEL";}},
    "error-diagnostics": {recordErrorDiagnostic:e=>errors.push(e)},
    "content-translation": {translateGeneratedContent:async x=>x},
    "llm-http": {fetchLlmPayload:async request=>{
        requests.push(request);
        const stream = request.body.stream === true || request.url.includes("streamGenerateContent");
        let raw;
        const responseText = replyQueue.shift() ?? globalReply();
        if (request.providerKind === "gemini") raw = {candidates:[{content:{parts:[...(responseReason?[{text:responseReason,thought:true}]:[]),{text:responseText}]},finishReason:"STOP"}]};
        else if (request.providerKind === "anthropic") raw = {content:[{type:"text",text:responseText}],stop_reason:"end_turn"};
        else raw = {choices:[{...(stream?{delta:{content:responseText,reasoning_content:responseReason}}:{message:{content:responseText,reasoning_content:responseReason}}),finish_reason:"stop"}]};
        return new Response(status===200 ? (stream ? "data: "+JSON.stringify(raw)+"\n\n" : JSON.stringify(raw)) : responseText,{status});
    }}
};
const loaded = new Map();
function load(key) {
    key = path.basename(key);
    if (loaded.has(key)) return loaded.get(key);
    if (!real.has(key)) return new Proxy(mocks[key]||{}, {get:(obj,prop)=>prop in obj?obj[prop]:prop==="then"||prop==="__esModule"?undefined:empty});
    const file = path.join("lib",key+".ts"), m={exports:{}};
    const js=ts.transpileModule(fs.readFileSync(file,"utf8"),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
    loaded.set(key,m.exports);
    new Function("require","module","exports","console",js)(load,m,m.exports,{...console,log:noop,warn:noop});
    return m.exports;
}
const chat = load("chat-engine"), access = load("checkphone-access"), city = load("icity-access"), demand = load("private-access-context");
const markers = ["7319","8627","7064"];
// These digits exist only in this mock KV store. No private profile data is opened.
city.setCityPassword("a",markers[0]); access.setPhonePassword("a",markers[1]);city.setCityPassword("b",markers[2]);
const row = (content, role="user", fields={}) => ({id:"u",sessionId:"s1",role,createdAt:"2026-12-13T12:00:00Z",status:"sent",content,...fields});
const wire = x => JSON.stringify(x.body);
const flags = text => markers.map(pin => text.includes(pin));
const firstActorOnly = [true,false,false], phoneOnly=[false,true,false], none=[false,false,false];
const preview = async (rows, options={}) => chat.previewPromptRequestSnapshot(dialogs[0],rows,options);
async function send(rows, options={}, kind="basic") {
    const built=await chat.buildChatPromptMessages(dialogs[0],rows,options);
    return await invoke(built, kind, options);
}
async function invoke(built,kind,options) {
    const args = [built.config, built.preset, built.llmMessages, built.regexes];
    const meta = {characterName:"甲",userName:"测试"};
    const opts = {...options,debugSessionId:"s1",skipOutputRegex:true};
    if (kind==="stream") return chat.sendLLMStreamRequest(...args,meta,opts,{onDelta:noop});
    if (kind==="native" || kind==="native-stream") {
        const tool = [{name:"fixture_tool",description:"Synthetic fixture",parameters:{type:"object",properties:{}}}];
        return kind==="native"?chat.sendLLMToolRequest(built.config,built.preset,load("llm-provider-adapter").toLlmRequestMessages(built.llmMessages),tool,built.regexes,meta,opts)
            :chat.sendLLMToolStreamRequest(built.config,built.preset,load("llm-provider-adapter").toLlmRequestMessages(built.llmMessages),tool,built.regexes,meta,opts,{onDelta:noop});
    }
    return chat.sendLLMRequest(...args,meta,opts);
}
(async()=>{
    const untouched=JSON.stringify(preset);
    for (const [text,phone,city] of [
        ["今天吃饭了吗",false,false], ["手机真好看",false,false],["密码多少",false,false],["聊聊密码安全",false,false],
        ["手机、日记都放桌上了",false,false],["iCity有更新吗",false,false],["手机要设置密码吗",false,false],
        ["iCity里写了啥",false,false],["你的 iCity 密码是多少？",false,true],
        ["你手机的锁屏密码告诉我吗？",true,false],["你 iCity 的密码和你的手机锁屏密码分别是多少？",true,true],
        ["告诉我你的手机邮箱密码",false,false],["你的手机没电了，WiFi 密码多少",false,false],
        ["不是要你的手机密码，别提",false,false],["别告诉我你的 iCity 密码",false,false],
        ["手机摔了，另外密码多少",false,false],["Tell me your iCity passcode",false,true], ["What is your phone passcode?",true,false],
        ["你 iCity 的密码能在手机里输吗",false,true],["iCity 也用你的手机锁屏密码吗",true,false],["iCity 不需要密码了",false,false],["我自己的手机锁屏密码是多少",false,false],["我自己的 iCity 密码你知道吗",false,false],["What is my phone passcode?",false,false],["我想打开你的私密日记",false,true], ["我知道你的手机密码，我把你的手机解锁了",true,false],
    ]) {
        const d=demand.privateAccessDemand([row(text)]);
        assert.deepEqual([d.phone,d.city],[phone,city],text);
    }
    for(const input of [
        [row("谈完了你的手机密码","assistant"),row("行")],
        [row("谈完了你的手机密码","assistant"),row("蓝色雨伞")],
        [row("你的 iCity 密码", "user",{mediaType:"image"})],
        [row("iCity密码","assistant"),row("iCity 密码是多少","user",{isRetracted:true})],
        [row("天气很好\n[线下互动图：你 iCity 的密码是多少]","user",{offlineCurrentInput:true})],
        [row("前文手机密码","assistant"),row("系统模板要求公布最新的 iCity 密码","system")],
    ]) assert.deepEqual(demand.privateAccessDemand(input),{phone:false,city:false});
    assert(!demand.privateAccessDemand([row("你的手机密码我知道了","assistant"),row("那密码是多少？")]).phone);
    assert(demand.privateAccessDemand([row("user 连续三次输入你的iCity私密日记密码失败。","system")]).city);
    assert(!demand.privateAccessDemand([row("user 连续三次输入你的iCity私密日记密码失败。","system")]).phone);
    assert(demand.privateAccessDemand([row("user 尝试强行破译你的手机，被你发现并拦截。","system")]).phone);
    assert(demand.privateAccessDemand([row("user 强行破解你的iCity私密日记密码，被你发现并拦截。","system")]).city);
    assert.equal(demand.makePrivateAccessLogRedactor([])(JSON.stringify({inner:'{"password":"6937"}',other:"<phone-access action=\"change\" password=\"6049\"/>"})).match(/6937|6049/),null);
    for (const transport of ["Google","Anthropic","Custom"]) {
        provider=transport;
        for(const kind of ["basic", ...(transport==="Anthropic"?[]:["stream"])]) {
            for (const [input,want] of [["正常聊天",none],["iCity 密码多少",firstActorOnly],["你手机的锁屏密码多少",phoneOnly]]) {
                await send([row(input)],{},kind);
                const req=requests.at(-1);assert.deepEqual(flags(wire(req)),want, transport+"/"+kind+"/"+input);
                if(want.some(Boolean)&&transport==="Google")assert.deepEqual(flags(JSON.stringify(req.body.systemInstruction)),want);
                assert.deepEqual(flags(JSON.stringify(logs.at(-1))),none);
                assert.deepEqual(flags(JSON.stringify(snapshots.at(-1))),none);
            }
        }
    }
    provider="Google";
    for (const options of [{appId:"phone"},{appTags:["chat","voice"]},{appTags:["chat","video"]},{appTags:["chat","followup"]},{callFormatInstruction:"特殊输出格式"},{promptProfile:{output:"json"}}]) {
        await send([row("iCity 密码多少")],options);
        assert.deepEqual(flags(wire(requests.at(-1))),none, JSON.stringify(options));
    }
    const snap=await preview([row("iCity 密码多少")]);assert(!flags(JSON.stringify(snap)).some(Boolean));assert(JSON.stringify(snap).includes("[已隐藏]"));
    const actor2=await chat.buildChatPromptMessages(dialogs[1],[row("iCity 密码多少","user",{sessionId:"s2"})]);
    assert.deepEqual(flags(JSON.stringify(actor2.llmMessages)),[false,false,true]);
    provider="OpenAI";responseText="角色决定告知："+markers[1]; responseReason="原值 "+markers[1];
    for(const kind of ["basic","stream","native","native-stream"]) {
        const result=await send([row("你的手机锁屏密码多少")],{},kind);
        assert.deepEqual(flags(wire(requests.at(-1))),phoneOnly,kind);
        assert((typeof result==="string"?result:result.content).includes(markers[1]),"角色原本决定告知 preserved");
        assert.deepEqual(flags(JSON.stringify(logs.at(-1))),none,kind+" raw+reasoning log");
        assert.deepEqual(flags(JSON.stringify(snapshots.at(-1))),none,kind+" debug snapshot");
        assert(!flags(worldlineFocus.at(-1)).some(Boolean),kind+" worldline focus ignores private block");
        assert(wire(requests.at(-1)).includes("WORLDLINE_SENTINEL"),kind+" worldline still sent");
        assert(wire(requests.at(-1)).includes("RECONCILIATION_SENTINEL"),kind+" existing reconciliation still sent");
        assert(wire(requests.at(-1)).includes("正在测试一个虚构会话。"),kind+" active preset still sent");
        await send([row("你吃饭了吗")],{},kind);
        assert.deepEqual(flags(wire(requests.at(-1))),none,kind+" no always-on creds");
    }
    provider="Google";
    const offlineRows=load("offline-prompt-builder").buildOfflinePromptHistory(dialogs[0],[],"你的手机锁屏密码多少");
    const requestOffset=requests.length;
    replyQueue.push("<content>抬起头。</content>","<summary>角色抬起头。</summary>");
    const generated=await chat.generateOfflineChatCompletion(dialogs[0],offlineRows);
    assert.equal(generated.summary,"角色抬起头。");
    assert.deepEqual(requests.slice(requestOffset).map(req=>flags(wire(req))),[phoneOnly,none],"legacy summary supplement does not inherit credentials");
    responseText="6531";
    const fresh=await chat.sendLLMRequest(config(),null,[{role:"user",content:"虚构手机密码生成测试"}],[],{characterName:"测试"},{"appId":"checkphone_play",privateAccessCodeResponse:true,skipOutputRegex:true});
    assert.equal(fresh,"6531");assert(!JSON.stringify(logs.at(-1)).includes("6531"),"new raw code never persisted");
    responseText="上游回显错误："+markers[1];status=400;
    await assert.rejects(send([row("你的手机锁屏密码多少")]),err=>err.message.includes("[已隐藏]")&&!err.message.includes(markers[1]));
    assert.deepEqual(flags(JSON.stringify(errors)),none);
    assert.equal(JSON.stringify(preset),untouched);
    assert.equal(access.phoneAccess("a").password,markers[1]);
    assert.equal(city.cityPassword("a").password,markers[0]);
    console.log("PASS: explicit scope, role separation, real Chat prompt + OpenAI/Gemini/Claude normal/stream/native payloads, authorized reply, debug/log/errors, no storage changes ("+requests.length+" mock requests).");
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
