// Offline fixtures run real ChatRoom entry, both prompt assembly paths, and actual wire serialization.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const compilerOptions = { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS };
const normalized = object => JSON.parse(JSON.stringify(object));
const source = file => ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
function execute(code, env = {}) {
    const exports = {};
    vm.runInNewContext(ts.transpileModule(code, { compilerOptions }).outputText, { console, exports, ...env });
    return exports;
}
function extract(file, names, env = {}) {
    const ast = source(file);
    const found = new Map();
    function visit(node) {
        if (ts.isFunctionDeclaration(node) && names.includes(node.name?.text)) found.set(node.name.text, node.getText(ast));
        if (ts.isVariableDeclaration(node) && names.includes(node.name.getText(ast))) found.set(node.name.getText(ast), "const " + node.getText(ast) + ";");
        ts.forEachChild(node, visit);
    }
    visit(ast);
    for (const name of names) assert(found.has(name), name);
    return execute([...found.values()].join("\n") + "\nObject.assign(exports,{" + names.join(",") + "});", env);
}
const common = {
    actor: { id: "actor", name: "测试角色", persona: "tester", personality: "" },
    session: { id: "chat", contactId: "actor", participantIds: ["actor"] },
    timeline: [],
    budget: 1000,
};
const memoryConfig = () => ({ shortTermTokenBudget: common.budget, shortTermAllowedSources: {}, automaticRawRetention: 0, manualRawRetention: 0 });
const mocks = {
    loadMemoryConfig: memoryConfig,
    loadCharacters: () => [common.actor],
    getTwitterPrivateAccountContext: () => "",
    netflixPausedContext: () => null,
    filterUserIdentityForCharacter: x => x,
    scopeUserIdentity: x => x,
    commonUserRelationship: () => "",
    resolveUserIdentity: () => ({ id: "user", name: "测试我" }),
    relationshipSuggestionInstruction: () => "",
    fixedRelationshipInstruction: () => "",
    mediaPreferencePrompt: () => "",
    activeLivePrompt: () => "",
    isLiveInteractionApp: () => false,
    readDwellingLayoutCache: () => null,
    formatCharacterRelationsForPrompt: () => "",
    matchesActiveTags: (tags, active) => !tags || tags.every(tag => active.includes(tag)),
    resolvePromptTimeAware: x => x === true,
    formatPromptTimestamp: x => x,
    getPromptTimestampOptionsForTimeContext: () => ({}),
    isReadingDiscussMessage: () => false,
    isSystemInstructionMessage: () => false,
};
const real = new Set(['private-access-context',"llm-prompt-assembler","macro-engine","character-time","prompt-sanitizer","state-value-parser","token-counter","llm-provider-adapter","api-helpers","generation-parameters","memory-classification","memory-raw-retention","short-term-assembler","offline-input-integrity","online-input-integrity","llm-http"]);
const cache = new Map();
let wire = [];
class Captured extends Error {}
const capture = async (url, init) => {
    wire.push({ url, body: JSON.parse(init.body) });
    throw new Captured("MOCK_WIRE");
};
function load(name) {
    if (cache.has(name)) return cache.get(name);
    let code = read("lib/" + name + ".ts");
    if (name === "short-term-assembler") {
        const node = source("lib/" + name + ".ts").statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === "loadNativeTimeline");
        assert(node?.body);
        code = code.slice(0, node.body.pos) + " { return globalThis.__fixture.timeline.map(e => ({ ...e })); }" + code.slice(node.body.end);
    }
    const mod = { exports: {} };
    cache.set(name, mod.exports);
    const requireLocal = specifier => {
        const key = path.basename(specifier).replace(/\.ts$/, "");
        if (real.has(key)) return load(key);
        if (key === "web-api-transport") return { fetchWebApi: capture };
        return new Proxy({}, { get: (_, name) => name === "__esModule" ? false : (mocks[name] ?? (() => { throw new Error("Unmocked " + specifier + "." + String(name)); })) });
    };
    const js = ts.transpileModule(code, { compilerOptions }).outputText;
    vm.runInNewContext("(function(require,module,exports){" + js + "\n})", {
        console, Date, URL, Buffer, Uint8Array, TextEncoder, fetch: capture,
        globalThis: { __fixture: common }, crypto: require("node:crypto").webcrypto,
    })(requireLocal, mod, mod.exports);
    return mod.exports;
}
const asm = load("llm-prompt-assembler");
const short = load("short-term-assembler");
const integrity = load("online-input-integrity");
const offline = load("offline-input-integrity");
const provider = load("llm-provider-adapter");
const http = load("llm-http");
const engineName = "lib/chat-engine.ts";
const groupName = "lib/group-chat-engine.ts";
const guard = extract(engineName, ["EMPTY_GENERATE_CONTINUATION_PROMPT", "shouldApplyEmptyGenerateGuard", "isRealUserHistoryMessage", "isToolFlowHistoryMessage", "isBlacklistEventHistoryMessage", "appendEmptyGenerateGuardMessage"]);
const annotation = extract(groupName, ["annotateGroupHistory"], { ...mocks, formatRichMediaForHistory: asm.formatRichMediaForHistory });
const vision = extract(engineName, ["isVisionPromptImageMessage", "hasVisionPromptImageData", "stripVisionPromptImageData", "applyVisionImagePromptLimit"], { normalizeVisionImagePromptLimit: n => n });
const cfg = (protocol = "Custom", enableImageRecognition = false) => ({provider: protocol, baseUrl: protocol === "Custom" ? "https://synthetic-test.invalid/v1" : undefined, apiKey: "SYNTHETIC", defaultModel: "test", enableImageRecognition, preventEmptyGenerateRambling: true});
const row = (id, role, content, extra = {}) => ({id, role, content, sessionId: common.session.id, createdAt: "2026-12-12T00:00:00.000Z", status: "sent", ...extra});
const old = row("old-user", "user", "已答的历史用户句。", { createdAt: "2026-12-10T00:00:00.000Z" });
const assistant = row("old-ai", "assistant", "历史角色回复。", { createdAt: "2026-12-11T00:00:00.000Z" });
const current = row("user-1", "user", "NOW_A 原话中文🙂\n新一行。");
const long = row("user-2", "user", "NOW_B" + "安".repeat(2100) + "MIDDLE_SENTINEL" + "字".repeat(2100) + "END_SENTINEL");
const photoA = "data:image/png;base64,YWJj";
const photoB = "data:image/png;base64,ZGVm";
const marker = value => ({ id: "test-preset", name: "测试预设", prompts: [
    { identifier: "head", enabled: true, role: "system", content: "HEAD_TEST_PRESET" },
    ...(value === "missing" ? [] : [{ identifier: "shortTermMemory", marker: true, enabled: value !== "disabled", role: "system", content: "" }]),
    { identifier: "tail", enabled: true, role: "system", content: "DEPTH_TAIL_TEST_PRESET" },
] });
function prompt(userHistory, opts = {}) {
    common.timeline = opts.timeline || [];
    common.budget = opts.budget ?? 1000;
    const ids = integrity.resolveOnlineInputIds(userHistory, opts.ids ?? integrity.currentOnlineInputIds(userHistory, common.session.id), common.session.id);
    const config = cfg("Custom", !!opts.vision);
    const history = opts.group ? annotation.annotateGroupHistory(userHistory, [common.actor.id], "测试我") : userHistory;
    const options = { protectedOnlineInputIds: ids };
    const recent = opts.group ? short.prepareGroupShortTermContext([common.actor.id], history, options)
        : short.prepareShortTermContext(common.actor.id, "chat", { ...options, history });
    const preparedHistory = vision.applyVisionImagePromptLimit(recent.truncatedHistory.map(msg => ({ ...msg })), opts.imageLimit ?? 4, ids);
    const worldBookActivationContext = integrity.withOnlineInputActivation(recent.wbActivationContext, userHistory, ids);
    const preset = opts.noPreset ? null : marker(opts.marker);
    const params = {
        character: common.actor, history: preparedHistory, protectedOnlineInputIds: ids, preset,
        regexes: opts.regexes || [], worldBooks: opts.worldBooks || [], userName: "测试我", appId: "chat",
        appTags: [opts.group ? "group_chat" : "chat", "text"], timeAware: !!opts.timeAware,
        enableVision: config.enableImageRecognition, unifiedRecentItems: recent.unifiedRecentItems,
        recentBlocks: recent.recentBlocks, worldBookActivationContext,
    };
    const messages = opts.group ? asm.assembleGroupPromptPayload({ ...params, members: [
        { character: common.actor, worldBooks: params.worldBooks, longTermMemories: "", coreMemories: "" },
    ], groupName: "测试群", memberNames: "测试角色" }) : asm.assemblePromptPayload(params);
    if (!ids?.size) guard.appendEmptyGenerateGuardMessage(messages, config, userHistory);
    return { recent, ids, messages, config, preset, requirement: integrity.getOnlineInputRequirement(messages) };
}
const tools = [{ name: "test_tool", description: "Mock only", parameters: { type: "object" } }];
const actualUsers = request => (request.body.contents || request.body.messages).filter(m => m.role === "user");
const protocolTools = domains => domains.includes("native");
let plugin = messages => messages;
const wireSend = extract(engineName, ["sendLLMRequest", "sendLLMStreamRequest", "sendLLMToolRequest", "sendLLMToolStreamRequest"], {
    ...offline, ...integrity, loadChatSessions: () => [], loadCharacters: () => [],
    applyChatPluginLlmRequest: async (preset, messages) => ({ preset, messages: plugin(messages) }),
    ...load("private-access-context"), worldlineContextForApp: () => "", toLlmRequestMessages: provider.toLlmRequestMessages, buildProviderRequest: provider.buildProviderRequest,
    publishDebugPromptSnapshot: () => ({ id: "mock-debug" }), createStreamingTimestampStripper: () => ({}), createSseJsonParser: () => ({}), AbortController, setTimeout, clearTimeout, DOMException,
    attachExternalAbort: () => () => {}, fetchLlmPayload: http.fetchLlmPayload, failDebugTokenRound: () => {},
    recordErrorDiagnostic: () => {}, ChatEngineError: Captured, console: { log() {} },
});
const build = (result, protocol = "Custom", input = result.messages, opts = {}) => provider.buildProviderRequest(
    cfg(protocol, result.config.enableImageRecognition), result.preset, provider.toLlmRequestMessages(input),
    { onlineInputRequirement: result.requirement, ...opts },
);
async function send(result, protocol, route, more = []) {
    const apiConfig = cfg(protocol, result.config.enableImageRecognition);
    const messages = [...result.messages, ...more];
    const opts = { appId: "chat", onlineInputRequirement: result.requirement };
    if (protocolTools(route)) {
        const fn = route.endsWith("stream") ? wireSend.sendLLMToolStreamRequest : wireSend.sendLLMToolRequest;
        return fn(apiConfig, result.preset, provider.toLlmRequestMessages(messages), tools, [], {}, opts);
    }
    const fn = route === "stream" ? wireSend.sendLLMStreamRequest : wireSend.sendLLMRequest;
    return fn(apiConfig, result.preset, messages, [], {}, opts);
}
async function frontend(wasGroup, history, eventOnly) {
    const seen = [];
    const session = { ...common.session, isGroup: wasGroup };
    const noop = () => {};
    const fn = extract("components/chat/chat-room.tsx", ["triggerAIResponse"], {
        ...integrity, session, AbortController, console, theaterMode: false,
        maybeHoldBusyReply: async (_history, ids) => { seen.push({ busyIds: ids }); return false; },
        loadChatMessages: () => history, isGeneratingRef: { current: false }, activeGenerationRuns: new Map(),
        createGenerationRun: () => ({ runId: "test-ui", controller: new AbortController() }),
        isGenerationRunActive: () => false, finishGenerationRun: () => false,
        setIsGenerating: noop, setPendingGenerate: noop, setGenerationLock: noop, clearGenerationLock: noop,
        streamAccumRef: { current: "" }, setStreamPreview: noop, window: { requestAnimationFrame: noop },
        generateChatCompletion: async (_session, supplied, options) => { seen.push({ ids: options.currentOnlineInputIds, supplied }); return { parts: [] }; },
        generateGroupChatCompletion: async (_session, supplied, _callbacks, options) => { seen.push({ ids: options.currentOnlineInputIds, supplied }); return []; },
        isAbortLikeError: () => false,
    }).triggerAIResponse;
    await fn(eventOnly);
    assert.equal(seen.length, 2);
    assert.deepEqual(seen[1].supplied, history);
    return seen[1].ids;
}
async function actualBuilderPipeline(history, group, submittedIds, options = {}) {
    // Source extracted instead of a JS reimplementation; storage and actual image loads are mocked.
    const file = group ? groupName : engineName;
    const whole = read(file);
    const start = whole.indexOf("    const protectedOnlineInputIds = ");
    const finish = "    const { history: promptHistory, currentInput: preparedCurrentInput } = splitOfflineInput(preparedHistory);";
    const end = whole.indexOf(finish,start) + finish.length;
    assert(start >= 0 && end > start);
    const session = { ...common.session, isGroup: group };
    const code = "exports.run = async () => {" + whole.slice(start, end)
        + "; return { promptHistory, preparedCurrentInput, protectedOnlineInputIds, unifiedRecentItems }; };";
    return execute(code, {
        ...integrity, ...offline, ...vision, ...short, character: common.actor, session, history, historyForPrompt: history, publicHistory: history,
        participantIds: session.participantIds, userName: "测试我", annotateGroupHistory: annotation.annotateGroupHistory,
        effectiveAppTags: ["chat","text"], activeAppTags: ["group_chat","text"], resolvedAppId: "chat",
        isOfflineMode: false, promptProfile: undefined, options: { currentOnlineInputIds: submittedIds },
        usesNativeActions: false, config: cfg("Custom", !!options.vision), resolveVisionImagePromptLimit: () => 4, memConfig: memoryConfig(),
        prepareVisionPromptImageMessage: async message => { if (options.dropImage) message.mediaUrl = undefined; }, promptTimestampOptions: {}, groupPromptTimestampOptions: {}, ChatEngineError: Error,
    }).run();
}
async function cloudBailout(result) {
    // Run the actual normal-chat entry including its detached emergency snapshot.
    let armed;
    const core = extract(engineName, ["generateChatCompletionCore", "mergeAppTags"], {
        ...integrity, buildProviderRequest: provider.buildProviderRequest, toLlmRequestMessages: provider.toLlmRequestMessages,
        buildChatPromptMessages: async () => ({ llmMessages: result.messages, character: common.actor, config: result.config,
            preset: result.preset, regexes: [], userIdentity: { name: "测试我" }, toolsEnabled: false }),
        getMaxToolRounds: () => 1, isSessionStreamingEnabled: () => false, sendLLMRequest: wireSend.sendLLMRequest,
        require: specifier => {
            assert.equal(specifier, "./push-bailout-client");
            return { armReplyBailout: async params => { armed = params; return null; } };
        },
    });
    await assert.rejects(() => core.generateChatCompletionCore(
        common.session, [current], { appTags: ["chat","text"] }, undefined, { closed: false, superseded: false },
    ), /MOCK_WIRE/);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(armed.replyAfter.localMessageId, current.id);
    assert(actualUsers(armed.request).some(m => JSON.stringify(m).includes("NOW_A")));
    assert(armed.request.onlineInputRequirement);
    // Even a snapshot mutated before it reaches cloud scheduling is rejected by the real adapter.
    assert.throws(() => build(result, "Custom", result.messages.map(m => m.role === "user" ? { ...m, role: "assistant" } : m)), /丢失/);
}
async function actualNativeLoop(result, isGroup) {
    const run = isGroup ? "runNativeGroupToolLoop" : "generateNativeChatCompletion";
    const engine = isGroup ? groupName : engineName;
    const enabledTools = [{ id: "mock-tool", name: "test_tool" }];
    const nativeBuild = extract(engine, isGroup ? [run] : [run,"mergeAppTags"], {
        ...integrity, loadChatSessions: () => [], getEnabledTools: () => enabledTools,
        normalizeNativeExpandedToolSourceIds: () => [], buildNativeChatTools: () => ({ definitions: tools }),
        isNativeSingleTool: () => true, nativeToolSourceKey: tool => tool.id, toLlmRequestMessages: provider.toLlmRequestMessages,
        getMaxToolRounds: () => 1, isSessionStreamingEnabled: () => false,
        sendLLMToolRequest: (config,preset,messages,toolDefs,regexes,meta,options) => {
            assert(options.onlineInputRequirement, "the native loop propagates the turn requirement");
            return wireSend.sendLLMToolRequest(config,preset,messages,toolDefs,regexes,meta,options);
        },
    });
    await assert.rejects(() => nativeBuild[run]({
        session: { ...common.session, isGroup }, llmMessages:result.messages, character:common.actor, config:result.config,
        preset:result.preset, regexes:[], nameToId:new Map(), memberNames:[], enabledTools, userName:"测试我", appTags:["group_chat"],
        options: {appTags:["chat","text"]},
    }), /MOCK_WIRE/);
}
const newer = [{ id: "event", sourceApp: "moments", timestamp: "2026-12-13T00:00:00.000Z", content: "NEWER_MEMORY " + "x".repeat(3995) }];
const userHistory = [old, assistant, current, long];
const routes = ["completion", "stream", "native", "native-stream"];
(async () => {
    for (const group of [false, true]) {
        const ids = await frontend(group, userHistory, false);
        assert.deepEqual(normalized(ids), [current.id, long.id]);
        assert.equal(await frontend(group, userHistory, true), undefined, "system-mode trigger cannot activate the raw tail");
        assert.deepEqual(normalized(await frontend(group, [old, assistant], false)), []);
        const protectedResult = prompt(userHistory, { group, ids, timeline: newer, budget: 1000 });
        assert.deepEqual(normalized(protectedResult.recent.truncatedHistory.map(m => m.id)), [current.id, long.id]);
        const pipeline = await actualBuilderPipeline(userHistory, group, ids);
        assert.deepEqual(normalized(pipeline.promptHistory.map(m => m.id)), [current.id, long.id]);
        assert.equal(pipeline.protectedOnlineInputIds.size, 2);
        await actualNativeLoop(protectedResult, group);
        assert(protectedResult.recent.truncatedHistory.some(m => m.content.includes("MIDDLE_SENTINEL")), "never fit/truncate current text");
        const baselineResult = prompt([current], { group, timeline: newer, budget: 1000, ids: [] });
        assert(!actualUsers(build(baselineResult)).some(m => JSON.stringify(m).includes("NOW_A")), "the historical reproduction still fails with no turn signal");
        for (const protocol of ["Custom","Anthropic","Google"]) for (const route of routes) {
            const before = wire.length;
            await assert.rejects(() => send(protectedResult, protocol, route), /MOCK_WIRE/);
            assert.equal(wire.length, before + 1);
            const users = actualUsers({ body: wire.at(-1).body });
            const json = JSON.stringify(users);
            assert(json.includes("NOW_A") && json.includes("MIDDLE_SENTINEL") && json.includes("END_SENTINEL"));
            if (group) assert(json.includes("[测试我]: "));
            assert(!JSON.stringify(wire.at(-1).body).includes("onlineInputRequirement"));
        }
        const roomy = { group, timeline: newer, budget: 15000, timeAware: true };
        const high = prompt([old, assistant, current], roomy);
        const unprotectedHigh = prompt([old, assistant, current], { ...roomy, ids: [] });
        for (const protocol of ["Custom","Anthropic","Google"]) {
            assert.deepEqual(normalized(build(high, protocol).body), normalized(build(unprotectedHigh, protocol).body), "no order/protocol changes when input already fits");
        }
        for (const mode of ["disabled","missing"]) {
            const result = prompt([old, assistant, current], { group, marker: mode, timeline: newer, budget: 15000 });
            const body = JSON.stringify(build(result).body);
            assert(body.includes("NOW_A") && !body.includes(old.content) && !body.includes("NEWER_MEMORY") && !body.includes("<shortTermMemory>"));
        }
        const pic = row("pic-a", "user", "", { mediaType: "image", mediaUrl: photoA, mediaData: { label: "图片一" } });
        const picB = row("pic-b", "user", "", { mediaType: "image", mediaUrl: photoB, mediaData: { label: "图片二" } });
        const images = prompt([old, assistant, current, pic, picB], { group, vision: true, imageLimit: 2 });
        assert.equal(images.requirement.images.length, 2);
        for (const protocol of ["Custom","Anthropic","Google"]) assert.doesNotThrow(() => build(images, protocol));
        const limitedImages = prompt([pic, picB], { group, vision: true, imageLimit: 1 });
        assert.deepEqual(normalized(limitedImages.requirement.images.map(part => part.value)), [photoB]);
        const limitedBody = JSON.stringify(actualUsers(build(limitedImages)));
        assert(!limitedBody.includes(photoA) && limitedBody.includes(photoB) && limitedBody.includes("图片一"));
        const zeroImages = prompt([pic, picB], { group, vision: true, imageLimit: 0 });
        assert.equal(zeroImages.requirement.images.length, 0);
        const zeroBody = JSON.stringify(actualUsers(build(zeroImages)));
        assert(!zeroBody.includes("base64") && zeroBody.includes("图片一") && zeroBody.includes("图片二"));
        const described = row("manual-photo", "user", "", { mediaType: "image", mediaData: {label: "我手填的文字照片"} });
        const manualPipeline = await actualBuilderPipeline([described], group, [described.id], { vision: true });
        assert.equal(manualPipeline.promptHistory[0].mediaUrl, undefined);
        assert(JSON.stringify(actualUsers(build(prompt([described], { group, vision: true })))).includes("我手填的文字照片"));
        await assert.rejects(() => actualBuilderPipeline([pic], group, [pic.id], { vision: true, dropImage: true }), /图片未能完整读取/);
        const lowVision = prompt([pic], { group, vision: false });
        assert(build(lowVision).body.messages.some(m => m.role === "user" && String(m.content).includes("图片一")));
        assert.throws(() => prompt([current], { group, timeAware: true, regexes: [{rules: [
            {findRegex: "NOW_A[\\s\\S]*", replaceString: "", placement: [1], promptOnly: true},
        ]}] }), /未能完整组装/);
        const allowed = prompt([current], { group, regexes: [{rules: [{findRegex: "NOW_A", replaceString: "INTENDED_REGEX", placement: [1], promptOnly: true}]}] });
        assert(JSON.stringify(actualUsers(build(allowed))).includes("INTENDED_REGEX"));
    }
    await cloudBailout(prompt([current]));
    const prune = load("memory-raw-retention").pruneSummarizedRaw;
    const versions = load("memory-classification");
    const inputHistory = [current, long];
    const items = inputHistory.map((m,historyIndex) => ({kind:"history",timestamp:m.createdAt,historyIndex}));
    for (const appId of ["chat","group_chat"]) {
        const prefix = appId === "chat" ? "chat:direct::" : "chat:group:chat:";
        const recalls = [{ id: common.actor.id, entries: [{ type:"long_term",metadata:{rawCoverage:{[prefix+current.id]:versions.chatMemoryRawVersion(current)}} }] }];
        assert.equal(prune(items,inputHistory,recalls,memoryConfig(),appId).length, 1);
        assert.equal(prune(items,inputHistory,recalls,memoryConfig(),appId,new Set([current.id,long.id])).length, 2);
    }
    const duplicate = prompt([row("old-identical", "user", current.content), assistant, current], { budget: 5000 });
    const expectedCount = duplicate.requirement.texts[0].count;
    assert.equal(expectedCount, 2);
    assert.throws(() => build(duplicate, "Custom", duplicate.messages.filter(m => m.role !== "user").concat([{role:"user",content:current.content}])), /角色|丢失/);
    const ready = prompt([current, row("pic", "user", "", {mediaType:"image",mediaUrl:photoA})], { vision: true });
    const initial = wire.length;
    plugin = messages => messages.map(m => m.role === "user" ? {...m,role:"system"} : m);
    for (const route of routes) await assert.rejects(() => send(ready, "Google", route), /丢失/);
    plugin = messages => messages.map(m => Array.isArray(m.content) ? {...m,content:m.content.filter(part => part.type !== "image_url")} : m);
    await assert.rejects(() => send(ready, "Custom", "completion"), /丢失/);
    plugin = messages => messages;
    assert.equal(wire.length, initial, "no request reached transport after plugin corruption");
    const corruptRequest = build(ready);
    corruptRequest.body.messages = corruptRequest.body.messages.filter(m => m.role !== "user");
    assert.throws(() => http.fetchLlmPayload(corruptRequest), /丢失/);
    assert.equal(wire.length, initial);
    const modified = {...build(ready), serverProxy: true};
    await assert.rejects(() => http.fetchLlmPayload(modified), /MOCK_WIRE/);
    assert.equal(wire.at(-1).url, "/api/llm-proxy");
    assert(!wire.at(-1).body.body.includes("onlineInputRequirement"));
    assert.throws(() => build(prompt([row("remote-pic", "user", "", {mediaType:"image",mediaUrl:"https://fixture.invalid/photo.jpg"})], {vision:true}), "Anthropic"), /丢失/);
    const textTool = prompt([current]);
    await assert.rejects(() => send(textTool, "Custom", "native", [
        { role: "assistant", content: "", toolCalls: [{ id: "call_test", name: "test_tool", args: {} }] },
        { role: "tool", content: "MOCK_TOOL_RETURN", name: "test_tool", toolCallId: "call_test" },
    ]), /MOCK_WIRE/);
    const toolsBody = wire.at(-1).body.messages;
    assert.equal(toolsBody.findIndex(m => m.tool_call_id === "call_test"), toolsBody.findIndex(m => m.tool_calls?.length) + 1);
    assert(toolsBody.some(m => m.role === "user" && String(m.content).includes("NOW_A")));
    for (const tail of [row("auto", "system", "自动跟进"), row("tool", "tool", "工具结果", {mediaType:"tool_result"}), assistant]) {
        const history = [old, tail];
        assert.deepEqual(normalized(integrity.currentOnlineInputIds(history, common.session.id)), []);
        const untouched = prompt(history, { budget: 1 });
        assert.equal(untouched.requirement, undefined);
    }
    const dice = row("dice", "user", "🎲", { mediaType:"dice", mediaData:{diceFace: 4} });
    assert.deepEqual(normalized(integrity.currentOnlineInputIds([old, assistant, current, dice, row("dice-system", "system", "🎲 掷出了 4 点")], common.session.id)), [current.id, dice.id]);
    assert.deepEqual(normalized(integrity.currentOnlineInputIds([old, assistant, current, {...long,isRetracted:true}], common.session.id)), [current.id]);
    assert.deepEqual(normalized(integrity.currentOnlineInputIds([old, assistant, current, row("system", "system", "⚠️ 发送失败: synthetic")], common.session.id)), [current.id]);
    assert.equal(integrity.withOnlineInputActivation("previous", [current], new Set([current.id])), "previous\n"+current.content);
    console.log("PASS: ChatRoom 1:1/group online intent, full text under budget, pinned pictures, presets/regex, API and native-tool routes, provider order, proxy, empty/followup/tool boundaries.");
})().catch(error => { console.error(error); process.exitCode = 1; });
