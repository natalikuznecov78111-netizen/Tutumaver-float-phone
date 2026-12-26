import type { ChatMessage } from "./chat-storage";
import type { LLMMessage } from "./llm-prompt-assembler";
import type { LlmRequestPayload } from "./llm-provider-adapter";
import { estimateTokens } from "./token-counter";

/** Request-only provenance. Never inferred from story timestamps or the final message's role. */
export function isCurrentOfflineInput(message: ChatMessage): boolean {
    return message.role === "user" && message.offlineCurrentInput === true;
}

export function splitOfflineInput(history: ChatMessage[]) {
    return {
        history: history.filter(message => !isCurrentOfflineInput(message)),
        currentInput: history.filter(isCurrentOfflineInput),
    };
}

/** Zero retains the existing unlimited-history setting; one means no room for ordinary records. */
export function offlineHistoryBudget(budget: number, currentInput: ChatMessage[]): number {
    if (budget <= 0 || !currentInput.length) return budget;
    return Math.max(1, budget - currentInput.reduce((sum, message) => sum + estimateTokens(message.content) + 4, 0));
}

export type OfflineInputRequirement = {
    texts: { value: string; count: number }[];
    images: { value: string; count: number }[];
};

type UserContent = { texts: string[]; images: string[] };
function messageContent(messages: readonly LLMMessage[]): UserContent {
    const result: UserContent = { texts: [], images: [] };
    for (const message of messages) {
        if (message.role !== "user") continue;
        if (typeof message.content === "string") result.texts.push(message.content);
        else for (const part of message.content) {
            if (part.type === "text") result.texts.push(part.text);
            if (part.type === "image_url") result.images.push(part.image_url.url);
        }
    }
    return result;
}

function occurrences(texts: readonly string[], value: string): number {
    return texts.reduce((sum, text) => sum + (text.split(value).length - 1), 0);
}

/** Expected text is captured AFTER the configured input regex, before plugins/protocol conversion. */
export function recordOfflineInputRequirement(messages: LLMMessage[], texts: string[], images: string[]): void {
    if (!texts.length && !images.length) return;
    const content = messageContent(messages);
    const requirement: OfflineInputRequirement = {
        texts: [...new Set(texts)].filter(Boolean).map(value => ({ value, count: occurrences(content.texts, value) })),
        images: [...new Set(images)].map(value => ({ value, count: content.images.filter(image => image === value).length })),
    };
    if (!messages.length || [...requirement.texts, ...requirement.images].some(part => part.count === 0)) {
        throw new Error("本轮线下输入组装不完整，未发送请求，请重试");
    }
    messages[0]._debugMeta = { ...messages[0]._debugMeta, offlineInput: requirement };
}

export function getOfflineInputRequirement(messages: LLMMessage[]): OfflineInputRequirement | undefined {
    const requirement = messages.find(message => message._debugMeta?.offlineInput)?._debugMeta?.offlineInput;
    return requirement ? {
        texts: requirement.texts.map(part => ({ ...part })),
        images: requirement.images.map(part => ({ ...part })),
    } : undefined;
}

/** Read only user-semantic content from the actual provider body, never from a debug preview. */
function providerUserContent(payload: LlmRequestPayload): UserContent {
    const result: UserContent = { texts: [], images: [] };
    const messages = payload.providerKind === "gemini" ? payload.body.contents : payload.body.messages;
    if (!Array.isArray(messages)) return result;
    for (const message of messages) {
        if (!message || message.role !== "user") continue;
        const content = payload.providerKind === "gemini" ? message.parts : message.content;
        if (typeof content === "string") result.texts.push(content);
        else if (Array.isArray(content)) for (const part of content) {
            if (typeof part?.text === "string") result.texts.push(part.text);
            if (typeof part?.image_url?.url === "string") result.images.push(part.image_url.url);
            if (part?.type === "image" && part.source?.type === "base64") {
                result.images.push(`data:${part.source.media_type};base64,${part.source.data}`);
            }
            if (part?.inlineData) result.images.push(`data:${part.inlineData.mimeType};base64,${part.inlineData.data}`);
        }
    }
    return result;
}

export function assertOfflineInputIntegrity(payload: LlmRequestPayload): void {
    const requirement = payload.offlineInputRequirement;
    if (!requirement) return;
    const actual = providerUserContent(payload);
    if (requirement.texts.some(part => occurrences(actual.texts, part.value) < part.count)
        || requirement.images.some(part => actual.images.filter(image => image === part.value).length < part.count)) {
        // No user text, image data, or secrets in the diagnostic.
        throw new Error("本轮线下文字或互动图片在请求转换中丢失，已停止发送。请检查输入正则、插件及 API 识图设置后重试");
    }
}

export function protectOfflineInputRequest(payload: LlmRequestPayload, requirement?: OfflineInputRequirement): LlmRequestPayload {
    if (requirement) payload = { ...payload, offlineInputRequirement: requirement };
    assertOfflineInputIntegrity(payload);
    return payload;
}
