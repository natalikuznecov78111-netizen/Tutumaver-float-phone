import type { ChatMessage } from "./chat-storage";
import type { LLMMessage } from "./llm-prompt-assembler";
import type { LlmRequestMessage, LlmRequestPayload } from "./llm-provider-adapter";

const ASSEMBLY_ERROR = "本轮线上消息未能完整组装，未发送请求。请检查输入正则或重新发送。";
const REQUEST_ERROR = "本轮线上文字或图片在请求转换中丢失，已停止发送。请检查聊天插件及 API 识图设置后重试。";

function isOnlineUserInput(message: ChatMessage): boolean {
    const historyRole = message.mediaData?.appHistoryRole;
    return message.role === "user" && !message.isRetracted && !message.offlineCurrentInput
        && (!historyRole || historyRole === "user") && !message.mediaData?.callAudienceIds
        && !message.nativeToolCalls?.length && !message.nativeToolResult
        && !message.mediaType?.startsWith("tool_") && message.mediaType !== "memory_write_request"
        && message.mediaType !== "music_notify" && message.mediaType !== "system_instruction"
        && !(message.mediaType === "app_card" && message.mediaData?.appName === "reverse_phone")
        && Boolean(message.content.trim() || message.mediaType || message.mediaUrl);
}

/** Only call from an explicitly requested online reply/reroll, or a queued reply to user input.
 * Older user rows are not a turn. Non-user events and tool results are boundaries.
 */
export function currentOnlineInputIds(history: readonly ChatMessage[], sessionId: string): string[] {
    const ids: string[] = [];
    for (let i = history.length - 1; i >= 0; i--) {
        const message = history[i];
        if (message.sessionId !== sessionId) break;
        if (isOnlineUserInput(message)) {
            ids.push(message.id);
            continue;
        }
        if (message.role === "user" && message.isRetracted) continue;
        // These two adjacent UI rows are not a conversational turn. Dice preserves the existing user card + result format.
        if (message.role === "system" && !message.mediaType) {
            const previous = history[i - 1];
            if (previous?.sessionId === sessionId && previous.mediaType === "dice" && isOnlineUserInput(previous)
                && message.content === `🎲 掷出了 ${previous.mediaData?.diceFace} 点`) continue;
            if (/^⚠️ (?:发送|重试)失败:/.test(message.content)) continue;
        }
        break;
    }
    return ids.reverse();
}

/** Request-only IDs are supplied from the original, untrimmed chat snapshot. */
export function resolveOnlineInputIds(
    history: readonly ChatMessage[], ids: readonly string[] | undefined, sessionId: string,
): ReadonlySet<string> | undefined {
    if (!ids?.length) return undefined;
    const requested = new Set(ids);
    const found = new Set(history.filter(message => requested.has(message.id)
        && message.sessionId === sessionId && isOnlineUserInput(message)).map(message => message.id));
    if (found.size !== requested.size) throw new Error(ASSEMBLY_ERROR);
    return found;
}

/** Preserve activation already present in normal prompts; include current input if a newer event displaced it. */
export function withOnlineInputActivation(context: string, history: readonly ChatMessage[], ids?: ReadonlySet<string>): string {
    if (!ids?.size) return context;
    return [context, ...history.flatMap(message => ids.has(message.id) && message.content.trim()
        && !context.includes(message.content) ? [message.content] : [])].filter(Boolean).join("\n");
}

type InputContent = { texts: string[]; images: string[] };
type RequiredPart = { value: string; count: number };
export type OnlineInputRequirement = { texts: RequiredPart[]; images: RequiredPart[] };
type RenderedInput = { text: string; images: string[] };

function contentFromMessages(messages: readonly Pick<LLMMessage | LlmRequestMessage, "role" | "content">[]): InputContent {
    const result: InputContent = { texts: [], images: [] };
    for (const message of messages) {
        if (message.role !== "user") continue;
        if (typeof message.content === "string") result.texts.push(message.content);
        else if (Array.isArray(message.content)) for (const part of message.content) {
            if (part?.type === "text" && typeof part.text === "string") result.texts.push(part.text);
            if (part?.type === "image_url" && typeof part.image_url?.url === "string") result.images.push(part.image_url.url);
        }
    }
    return result;
}

function textCount(texts: readonly string[], value: string): number {
    return texts.reduce((count, text) => count + text.split(value).length - 1, 0);
}

function imageCount(images: readonly string[], value: string): number {
    return images.reduce((count, image) => count + Number(image === value), 0);
}

export function recordOnlineInputRequirement(
    messages: LLMMessage[], ids: ReadonlySet<string> | undefined, rendered: ReadonlyMap<string, RenderedInput>,
): void {
    if (!ids?.size) return;
    const expected = [...ids].map(id => rendered.get(id));
    if (!messages.length || expected.some(input => !input || (!input.text.trim() && !input.images.length))) {
        throw new Error(ASSEMBLY_ERROR);
    }
    const actual = contentFromMessages(messages);
    const inputs = expected.filter((input): input is RenderedInput => !!input);
    // Count across all original user blocks so a pre-existing copy of identical text/photo cannot satisfy a dropped current copy.
    const requirement: OnlineInputRequirement = {
        texts: [...new Set(inputs.map(input => input.text).filter(value => value.trim()))]
            .map(value => ({ value, count: textCount(actual.texts, value) })),
        images: [...new Set(inputs.flatMap(input => input.images))]
            .map(value => ({ value, count: imageCount(actual.images, value) })),
    };
    if ([...requirement.texts, ...requirement.images].some(part => part.count === 0)) throw new Error(ASSEMBLY_ERROR);
    messages[0]._debugMeta = { ...messages[0]._debugMeta, onlineInput: requirement };
}

export function getOnlineInputRequirement(messages: readonly LLMMessage[]): OnlineInputRequirement | undefined {
    const requirement = messages.find(message => message._debugMeta?.onlineInput)?._debugMeta?.onlineInput;
    return requirement && { texts: requirement.texts.map(part => ({ ...part })), images: requirement.images.map(part => ({ ...part })) };
}

function assertContent(actual: InputContent, requirement: OnlineInputRequirement): void {
    if (requirement.texts.some(part => textCount(actual.texts, part.value) < part.count)
        || requirement.images.some(part => imageCount(actual.images, part.value) < part.count)) throw new Error(REQUEST_ERROR);
}

/** Before conversion: a system/assistant/tool block is never evidence of the user's own input. */
export function assertOnlineInputMessages(messages: readonly LlmRequestMessage[], requirement?: OnlineInputRequirement): void {
    if (requirement) assertContent(contentFromMessages(messages), requirement);
}

/** After conversion: verify the actual wire body, never a debug rendering or a fallback/demoted source system message. */
export function assertOnlineInputIntegrity(payload: LlmRequestPayload): void {
    const requirement = payload.onlineInputRequirement;
    if (!requirement) return;
    const actual: InputContent = { texts: [], images: [] };
    const messages = payload.providerKind === "gemini" ? payload.body.contents : payload.body.messages;
    if (Array.isArray(messages)) for (const message of messages) {
        if (message?.role !== "user") continue;
        const content = payload.providerKind === "gemini" ? message.parts : message.content;
        if (typeof content === "string") actual.texts.push(content);
        else if (Array.isArray(content)) for (const part of content) {
            if (typeof part?.text === "string") actual.texts.push(part.text);
            if (typeof part?.image_url?.url === "string") actual.images.push(part.image_url.url);
            if (part?.type === "image" && part.source?.type === "base64") {
                actual.images.push(`data:${part.source.media_type};base64,${part.source.data}`);
            }
            if (part?.inlineData?.mimeType?.startsWith("image/")) {
                actual.images.push(`data:${part.inlineData.mimeType};base64,${part.inlineData.data}`);
            }
        }
    }
    assertContent(actual, requirement);
}
