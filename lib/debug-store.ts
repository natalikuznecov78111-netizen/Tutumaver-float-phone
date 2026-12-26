// lib/debug-store.ts
// Lightweight global store: ChatRoom writes current session+messages, DebugPromptPanel reads.

import {debugRequestApp,debugRequestTask} from "./debug-request-catalog";
import type { ChatSession, ChatMessage } from "./chat-storage";
import type { LLMContentPart } from "./llm-prompt-assembler";
import { estimateTokens } from "./token-counter";


export type DebugChatState = { session: ChatSession; messages: ChatMessage[] } | null;
export type DebugPromptSnapshot = {
    id: string;
    timestamp: string;
    requestKind: "completion" | "native-tools" | "native-tools-stream" | "embedding";
    operation?: string;
    provider: string;
    providerKind: string;
    model: string;
    appId: string;
    appTags?: string[];
    sessionId?: string;
    characterName?: string;
    presetName?: string;
    messages: { role: string; content: string | LLMContentPart[]; marker?: string }[];
    tools?: { name: string; description?: string }[];
    
    toolPayload?: string;
};

let _state: DebugChatState = null;
const _listeners = new Set<() => void>();
let _promptSnapshot: DebugPromptSnapshot | null = null;
const _promptListeners = new Set<() => void>();

export function setDebugChatState(s: DebugChatState): void {
    _state = s;
    _listeners.forEach(fn => fn());
}

export function getDebugChatState(): DebugChatState {
    return _state;
}

export function subscribeDebugChatState(fn: () => void): () => void {
    _listeners.add(fn);
    return () => { _listeners.delete(fn); };
}

export function setDebugPromptSnapshot(snapshot: DebugPromptSnapshot): void {
    _promptSnapshot = snapshot;
    _promptListeners.forEach(fn => fn());
}

export function getDebugPromptSnapshot(): DebugPromptSnapshot | null {
    return _promptSnapshot;
}

export function subscribeDebugPromptSnapshot(fn: () => void): () => void {
    _promptListeners.add(fn);
    return () => { _promptListeners.delete(fn); };
}

export type DebugTokenUsage = { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
export type DebugTokenRound = { snapshot: DebugPromptSnapshot; id: string; timestamp: string; appId: string; model: string; inputEstimate: number; outputEstimate?: number; usage?: DebugTokenUsage; multimodal: boolean;  messages: DebugPromptSnapshot["messages"]; toolPayload?: string; status: "pending" | "complete" | "failed" | "cancelled" };
export function estimateDebugPromptTokens(messages: DebugPromptSnapshot["messages"], tools?: unknown): number {
    return 2 + messages.reduce((sum, m) => sum + 4 + estimateTokens(typeof m.content === "string" ? m.content : m.content.filter(p => p.type === "text").map(p => p.text).join("\n")), 0) + (tools ? estimateTokens(JSON.stringify(tools)) : 0);
}
let tokenRounds: DebugTokenRound[] = [];
export type DebugRequestCounts={total:number;byApp:Record<string,number>;byTask:Record<string,number>};
let requestCounts:DebugRequestCounts={total:0,byApp:{},byTask:{}};
export function getDebugRequestCounts():DebugRequestCounts{return requestCounts;}
const tokenListeners = new Set<() => void>();
export function getDebugTokenRounds(): DebugTokenRound[] { return tokenRounds; }
export function subscribeDebugTokenRounds(fn: () => void): () => void { tokenListeners.add(fn); return () => { tokenListeners.delete(fn); }; }
function emitTokenRounds() { tokenListeners.forEach(fn => fn()); }
export function beginDebugTokenRound(snapshot: DebugPromptSnapshot, tools?: unknown, sentMessages = snapshot.messages): void {
    const round: DebugTokenRound = {
        snapshot,
        id: snapshot.id,
        timestamp: snapshot.timestamp,
        appId: snapshot.appId,
        model: snapshot.model,
        messages: snapshot.messages,
        toolPayload: snapshot.toolPayload,
        inputEstimate: estimateDebugPromptTokens(sentMessages, tools),
        
        multimodal: sentMessages.some(m => Array.isArray(m.content) && m.content.some(p => p.type !== "text")),
        status: "pending",
    };
    if(tokenRounds.some(r=>r.id===snapshot.id))return;
    const app=debugRequestApp(snapshot),task=app+":"+debugRequestTask(snapshot);
    const byApp={...requestCounts.byApp,[app]:(requestCounts.byApp[app]||0)+1};
    const byTask={...requestCounts.byTask,[task]:(requestCounts.byTask[task]||0)+1};
    if(snapshot.appId==='content_translation'&&app!=='content_translation'){
      byApp.content_translation=(byApp.content_translation||0)+1;
      const translationTask='content_translation:'+debugRequestTask(snapshot);
      byTask[translationTask]=(byTask[translationTask]||0)+1;
    }
    requestCounts={total:requestCounts.total+1,byApp,byTask};
    // Bound retained prompt text; cumulative counts survive history eviction.
    let chars=0;
    tokenRounds = [round, ...tokenRounds].slice(0, 80).filter((r,index)=>{
      chars+=r.messages.reduce((n,m)=>n+(typeof m.content==='string'?m.content.length:JSON.stringify(m.content).length),0)+(r.toolPayload?.length||0);
      return index===0||chars<=2_000_000;
    });
    emitTokenRounds();
}
export function finishDebugTokenRound(id: string, usage?: DebugTokenUsage, output?: string, failed = false): void {
    tokenRounds = tokenRounds.map(r => r.id === id ? {...r,usage,outputEstimate:output === undefined ? undefined : estimateTokens(output),status:failed ? "failed" : "complete"} : r);
    emitTokenRounds();
}
/** Merge incremental provider usage without treating absent fields as zero. */
export function mergeDebugStreamUsage(previous: DebugTokenUsage, value: unknown): DebugTokenUsage {
    if (!value || typeof value !== "object") return previous;
    const v = value as {usage?:Record<string,unknown>;message?:{usage?:Record<string,unknown>};usageMetadata?:Record<string,unknown>};
    const u = v.usage ?? v.message?.usage ?? v.usageMetadata;
    if (!u) return previous;
    const next = {...previous};
    const put = (key: keyof DebugTokenUsage, n: unknown) => { if(typeof n === "number" && Number.isFinite(n) && n >= 0) next[key] = n; };
    put("prompt_tokens",u.prompt_tokens ?? u.input_tokens ?? u.promptTokenCount);
    put("completion_tokens",u.completion_tokens ?? u.output_tokens ?? u.candidatesTokenCount);
    put("total_tokens",u.total_tokens ?? u.totalTokenCount);
    return next;
}

export function failDebugTokenRound(id: string, cancelled = false): void {
    const round = tokenRounds.find(r => r.id === id);
    if (!round || round.status === "failed" || round.status === "cancelled") return;
    tokenRounds = tokenRounds.map(r => r.id === id ? {...r, status: cancelled ? "cancelled" : "failed"} : r);
    emitTokenRounds();
}

