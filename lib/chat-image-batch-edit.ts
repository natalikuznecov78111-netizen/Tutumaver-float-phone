import type { ChatMessage } from "./chat-storage";

export type ImageBatchScope = { sessionId: string; kind: "batch" | "round"; id: string };
export type ImageBatchEditRow =
    | { kind: "text"; id: string; content: string; sender?: string }
    | { kind: "image" | "other"; id: string };
export type ImageBatchEdit = { scope: ImageBatchScope; rows: ImageBatchEditRow[] };
export type ImageBatchTextPatch = { id: string; expected: string; content: string };

export function imageBatchScopeOf(message: ChatMessage, group: boolean): ImageBatchScope | null {
    if (message.role !== "assistant") return null;
    if (group && message.responseRoundId) return { sessionId: message.sessionId, kind: "round", id: message.responseRoundId };
    return message.responseBatchId ? { sessionId: message.sessionId, kind: "batch", id: message.responseBatchId } : null;
}

export function matchesImageBatchScope(message: ChatMessage, scope: ImageBatchScope): boolean {
    return message.sessionId === scope.sessionId && message.role === "assistant"
        && (scope.kind === "round" ? message.responseRoundId : message.responseBatchId) === scope.id;
}

export function isBatchImage(message: ChatMessage): boolean {
    return message.mediaType === "image" || (message.mediaType === "media_file" && message.mediaData?.fileType === "image");
}

export function usesStoredTextForImageBatch(rows: readonly ChatMessage[]): boolean {
    return rows.some(m => isBatchImage(m) || m.imageBatchTextEdited === true);
}

function isEditableImageBatchText(row: ChatMessage): boolean {
    return row.role === "assistant" && !row.isRetracted && !!row.content.trim()
        && (!row.mediaType || row.mediaType === "quote");
}

/** The editor contains only rendered text and immutable slot IDs, never a raw
 * reply/template string or image metadata/prompt. Keep the actual row order. */
export function planImageBatchEdit(rows: readonly ChatMessage[], scope: ImageBatchScope): ImageBatchEdit | null {
    const batch = rows.filter(m => matchesImageBatchScope(m, scope));
    if (!usesStoredTextForImageBatch(batch)) return null;
    return { scope, rows: batch.filter(row => !row.isRetracted)
        .filter(row => isBatchImage(row) || !!row.content.trim() || (!!row.mediaType && row.mediaType !== "tool_call" && row.mediaType !== "tool_result"))
        .map(row => isBatchImage(row) ? {kind:"image",id:row.id}
            : isEditableImageBatchText(row) ? {kind:"text",id:row.id,content:row.content,sender:row.senderName}
                : {kind:"other",id:row.id}) };
}

/** Only patch the exact stored text IDs; an edited or deleted row conflicts.
 * No existing image is rewritten, even if regeneration finishes after open. */
export function prepareImageBatchTextRows(rows: readonly ChatMessage[], scope: ImageBatchScope, patches: readonly ImageBatchTextPatch[]): ChatMessage[] {
    const byId = new Map(rows.filter(m => matchesImageBatchScope(m, scope)).map(m => [m.id,m]));
    const touched = new Set<string>();
    const next: ChatMessage[] = [];
    for (const patch of patches) {
        const old = byId.get(patch.id);
        if (touched.has(patch.id) || !old || !isEditableImageBatchText(old) || old.content !== patch.expected) {
            throw new Error("这次回复已经变化，请关闭后重新进入编辑。");
        }
        touched.add(patch.id);
        const content = patch.content.trim();
        if (!content) throw new Error("文字不能留空。如需删除，请在聊天里单独删除那条。");
        if (content !== old.content) next.push({ ...old, content, imageBatchTextEdited: true });
    }
    return next;
}

/** Raw-regex preview must not reparse any image-bearing/previously protected
 * reply and display old directives in place of the stored image or text. */
export function storedImageBatchKeys(rows: readonly ChatMessage[], group: boolean): Set<string> {
    return new Set(rows.flatMap(row => {
        const scope = imageBatchScopeOf(row, group);
        return scope && (isBatchImage(row) || row.imageBatchTextEdited) ? [`${scope.kind}:${scope.id}`] : [];
    }));
}

export function isStoredImageBatchMessage(row: ChatMessage, group: boolean, keys: ReadonlySet<string>): boolean {
    const scope = imageBatchScopeOf(row, group);
    return !!scope && keys.has(`${scope.kind}:${scope.id}`);
}
