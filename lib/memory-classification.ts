import type { NativeTimelineEntry } from "./short-term-assembler";
export function isSharedMemoryEvent(e: NativeTimelineEntry): boolean {
    return e.shared === true || (e.sourceApp === "moments" && e.postAuthorType === "user")
        || (e.sourceApp === "chat" && e.sourceDetail === "group")
        || e.sourceDetail === "interview_shared_issue" || e.sourceDetail === "worldline_shared_event";
}
export function timelineEntryKey(e: NativeTimelineEntry): string { return `${e.sourceApp}:${e.sourceDetail || ""}:${e.groupSessionId || ""}:${e.id}`; }

/** Only daily continuity contributes to the automatic short -> long threshold. */
export function isAutomaticMemorySource(source: string): boolean {
    return ["chat", "group_chat", "moments", "phone", "sms", "chat_offline"].includes(source);
}
export function isAutomaticMemoryEvent(entry: NativeTimelineEntry): boolean {
    return !entry.transient && isAutomaticMemorySource(entry.sourceApp);
}

/** Lightweight revision identity, never a separate copy of the conversation. */
export function memoryRawVersion(text: string): string {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
    return text.length + ":" + (h >>> 0).toString(36);
}
export function chatMemoryRawVersion(m: {content: string; role: string; mediaType?: string; senderCharacterId?: string; mediaData?: {label?: string}}): string {
    const revision = [m.content, m.role, m.mediaType || "", m.senderCharacterId || ""];
    // Audio transcripts and image descriptions live in label, often with empty content.
    // Track their text without making TTS URLs or playback metadata part of coverage.
    if (m.mediaType && m.mediaData?.label) revision.push(m.mediaData.label);
    return memoryRawVersion(JSON.stringify(revision));
}
export function memoryEventVersion(entry: NativeTimelineEntry): string {
    return entry.rawVersion || memoryRawVersion(entry.content);
}
export function rawCoverageForTimeline(entries: readonly NativeTimelineEntry[]): Record<string,string> {
    return Object.fromEntries(entries.map(e => [timelineEntryKey(e), memoryEventVersion(e)]));
}

/** A social post and its later comments form one selectable event. Individual row IDs remain unchanged. */
export function memorySelectionKey(e:NativeTimelineEntry):string{return e.memoryEventGroup||timelineEntryKey(e);}

