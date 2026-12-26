// lib/memory-embedding.ts
// Embedding generation + vector/keyword search for memory retrieval.

import type { ApiConfig } from "./settings-types";
import type { MemoryEntry, MemorySearchResult } from "./memory-types";
import { determineBaseUrl, buildRequestHeaders } from "./api-helpers";
import { fetchExternalApi } from "./android-native-api";
import { fetchWebApi } from "./web-api-transport";
import {beginDebugTokenRound,finishDebugTokenRound,failDebugTokenRound,setDebugPromptSnapshot} from "./debug-store";

// ── Provider → Embedding Model Mapping ──

export function getEmbeddingModelForProvider(provider: string): string | null {
    switch (provider) {
        case "OpenAI": return "text-embedding-3-small";
        case "SiliconFlow": return "BAAI/bge-large-zh-v1.5";
        case "TogetherAI": return "BAAI/bge-large-en-v1.5";
        case "Zhipu": return "embedding-2";
        default: return null;
    }
}

/** 常见向量模型命名特征（embedding-3 / text-embedding-* / bge-* / m3e / gte 等） */
const EMBEDDING_MODEL_NAME_RE = /embed|bge-|m3e|text2vec|\be5\b|\bgte\b/i;

export function isEmbeddingModelName(model: string | undefined): boolean {
    return Boolean(model && EMBEDDING_MODEL_NAME_RE.test(model));
}

/** 解析该配置应使用的向量模型：默认模型名看起来像向量模型就直接用
 *  （自定义服务商、以及智谱 embedding-3 等新模型因此可配），否则回退
 *  按服务商的内置映射（老用户绑普通对话配置的行为不变）。 */
export function resolveEmbeddingModel(apiConfig: Pick<ApiConfig, "provider" | "defaultModel">): string | null {
    const model = apiConfig.defaultModel?.trim();
    if (model && isEmbeddingModelName(model)) return model;
    return getEmbeddingModelForProvider(apiConfig.provider);
}

// ── Embedding API ──

type EmbeddingOutcome={value:number[]|null;error?:unknown};
const embeddingRequests=new Map<string,{expires:number;promise:Promise<EmbeddingOutcome>}>();
/** Share identical in-flight work, retain successful recall briefly, and cool down failures. */
export async function generateEmbedding(text:string,apiConfig:ApiConfig,options:{throwOnError?:boolean;nativeTransport?:boolean}={}):Promise<number[]|null>{
    const key=JSON.stringify([apiConfig,resolveEmbeddingModel(apiConfig),text,Boolean(options.nativeTransport)]);
    let entry=embeddingRequests.get(key);
    if(!entry||entry.expires<=Date.now()){
        const next={expires:Infinity,promise:null as unknown as Promise<EmbeddingOutcome>};
        next.promise=requestEmbedding(text,apiConfig,{throwOnError:true,nativeTransport:options.nativeTransport}).then(value=>{
            next.expires=Date.now()+300000;return {value};
        },error=>{next.expires=Date.now()+60000;return {value:null,error};});
        embeddingRequests.set(key,next);entry=next;
        void next.promise.then(()=>{for(const [id,item] of embeddingRequests){if(embeddingRequests.size<=32)break;if(item.expires!==Infinity)embeddingRequests.delete(id);}});
    }
    const result=await entry.promise;
    if(result.error&&options.throwOnError)throw result.error;
    return result.value;
}

async function requestEmbedding(
    text: string,
    apiConfig: ApiConfig,
    options: { throwOnError?: boolean; nativeTransport?: boolean } = {}
): Promise<number[] | null> {
    const fail = (message: string): null => {
        if (options.throwOnError) throw new Error(message);
        console.warn("[MemoryEmbedding]", message);
        return null;
    };

    const embeddingModel = resolveEmbeddingModel(apiConfig);
    if (!embeddingModel) return fail("该配置无可用向量模型（默认模型名不像向量模型，服务商也无内置映射）");
    if (!apiConfig.apiKey) return fail("缺少 API Key");

    const baseUrl = determineBaseUrl(apiConfig);
    if (!baseUrl) return fail("缺少 Base URL");

    const url = baseUrl.endsWith("/embeddings")
        ? baseUrl
        : `${baseUrl.replace(/\/$/, "")}/embeddings`;

    const headers = buildRequestHeaders(apiConfig, baseUrl);

    const tokenId=globalThis.crypto?.randomUUID?.()||`embedding-${Date.now()}-${Math.random()}`;
    if(typeof window!=='undefined'){
        const snapshot={id:tokenId,timestamp:new Date().toISOString(),requestKind:'embedding' as const,provider:apiConfig.provider,providerKind:'embedding',model:embeddingModel,appId:'memory',operation:'记忆向量检索',messages:[{role:'user',content:text}]};
        setDebugPromptSnapshot(snapshot);beginDebugTokenRound(snapshot);
    }
    try {
        const res = await (options.nativeTransport ? fetchExternalApi : fetchWebApi)(url, {
            method: "POST",
            headers,
            body: JSON.stringify({
                model: embeddingModel,
                input: text,
            }),
        });
        if (!res.ok) {
            return fail(`API 错误 ${res.status}: ${await res.text()}`);
        }
        const data = await res.json();
        const embedding = data?.data?.[0]?.embedding;
        if (!Array.isArray(embedding) || embedding.length === 0) {
            return fail("接口未返回向量数据");
        }
        if(typeof window!=='undefined')finishDebugTokenRound(tokenId,data.usage,'');
        return embedding;
    } catch (err) {
        if(typeof window!=='undefined')failDebugTokenRound(tokenId);
        if (options.throwOnError) throw err;
        console.warn("[MemoryEmbedding] fetch error:", err);
        return null;
    }
}


// ── Vector math ──

export function cosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length || a.length === 0) return 0;
    let dot = 0, magA = 0, magB = 0;
    for (let i = 0; i < a.length; i++) {
        dot += a[i] * b[i];
        magA += a[i] * a[i];
        magB += b[i] * b[i];
    }
    const denom = Math.sqrt(magA) * Math.sqrt(magB);
    return denom === 0 ? 0 : dot / denom;
}

// ── Search ──

export async function searchMemories(
    query: string,
    memories: MemoryEntry[],
    apiConfig: ApiConfig | null,
    topK: number
): Promise<MemorySearchResult[]> {
    if (memories.length === 0) return [];

    // Try vector search if the config resolves to an embedding model
    const model=apiConfig?resolveEmbeddingModel(apiConfig):null;
    const withEmbeddings=memories.filter(m=>m.embedding?.length&&(!m.metadata?.embeddingModel||m.metadata.embeddingModel===model));
    if (apiConfig && model && withEmbeddings.length) {
        const queryEmbedding = await generateEmbedding(query, apiConfig);
        if (queryEmbedding) {
            if (withEmbeddings.length > 0) {
                const scored = withEmbeddings.map(entry => ({
                    entry,
                    score: cosineSimilarity(queryEmbedding, entry.embedding!),
                }));
                scored.sort((a, b) => b.score - a.score);
                return scored.slice(0, topK);
            }
        }
    }

    // Fallback: keyword search
    return keywordSearch(query, memories, topK);
}

// ── Keyword fallback ──

export function keywordSearch(
    query: string,
    memories: MemoryEntry[],
    topK: number
): MemorySearchResult[] {
    const queryTokens = extractTokens(query);
    if (queryTokens.length === 0) {
        // Return most recent
        return memories.slice(-topK).reverse().map(entry => ({ entry, score: 0.5 }));
    }

    const scored: MemorySearchResult[] = memories.map(entry => {
        const entryTokens = extractTokens(entry.content);
        if (entryTokens.length === 0) return { entry, score: 0 };
        let matched = 0;
        for (const qt of queryTokens) {
            if (entryTokens.some(et => et.includes(qt) || qt.includes(et))) {
                matched++;
            }
        }
        return { entry, score: matched / queryTokens.length };
    });

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, topK).filter(r => r.score > 0);
}

/** Extract tokens: split on punctuation/whitespace, plus CJK bigrams */
function extractTokens(text: string): string[] {
    const lower = text.toLowerCase();
    // Latin words
    const words = lower.match(/[a-zA-Z0-9]+/g) || [];
    // CJK bigrams
    const cjk = lower.match(/[\u2E80-\u9FFF\uF900-\uFAFF\uAC00-\uD7AF]+/g) || [];
    const bigrams: string[] = [];
    for (const seg of cjk) {
        for (let i = 0; i < seg.length - 1; i++) {
            bigrams.push(seg.slice(i, i + 2));
        }
        if (seg.length === 1) bigrams.push(seg);
    }
    return [...words, ...bigrams];
}

/** Check keyword overlap ratio between two texts */
export function keywordOverlapRatio(textA: string, textB: string): number {
    const tokensA = new Set(extractTokens(textA));
    const tokensB = new Set(extractTokens(textB));
    if (tokensA.size === 0 || tokensB.size === 0) return 0;
    let overlap = 0;
    for (const t of tokensA) {
        if (tokensB.has(t)) overlap++;
    }
    return overlap / Math.min(tokensA.size, tokensB.size);
}

