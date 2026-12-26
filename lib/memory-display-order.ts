import type { MemoryEntry } from "./memory-types";

/** Presentation only. Never use this ordering for summarization or prompt injection. */
function datePart(value: unknown): string {
    if (typeof value !== "string") return "";
    const match = value.match(/^\d{4}-(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\d|3[01]))?(?=$|[T\s—~])/);
    const day = match?.[0] || "";
    if (day.length !== 10) return day;
    const time = new Date(day + "T12:00:00Z");
    return Number.isFinite(time.getTime()) && time.toISOString().slice(0, 10) === day ? day : "";
}
export function memoryDisplayDate(entry: MemoryEntry): string {
    const recorded = datePart(entry.metadata?.occurredFrom) || datePart(entry.metadata?.timeSpan);
    if (recorded) return recorded;
    const d = new Date(entry.createdAt);
    return Number.isFinite(d.getTime())
        ? `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`
        : "";
}
type DisplayRow = { entry: MemoryEntry; date: string };
/** Keep split parts together in original order; the newest date in the visible batch places the batch. */
export function orderMemoryForDisplay(entries: readonly MemoryEntry[]): DisplayRow[] {
    const groups = new Map<string, { date: string; createdAt: string; items: DisplayRow[] }>();
    for (const entry of entries) {
        const m = entry.metadata;
        const part = Number(m?.splitPart), total = Number(m?.splitTotal);
        const grouped = typeof m?.splitParentId === "string" && !!m.splitParentId &&
            Number.isInteger(part) && part >= 0 && Number.isInteger(total) && total > part;
        const key = grouped ? JSON.stringify(["split", entry.characterId, entry.type, m?.summaryBatchId ?? "", m?.splitParentId, total]) : JSON.stringify(["entry", entry.id]);
        const date = memoryDisplayDate(entry);
        const group = groups.get(key) || { date, createdAt: entry.createdAt, items: [] };
        if (date > group.date) group.date = date;
        if (entry.createdAt > group.createdAt) group.createdAt = entry.createdAt;
        group.items.push({ entry, date });
        groups.set(key, group);
    }
    return [...groups.entries()].sort(([ka,a],[kb,b]) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt) || ka.localeCompare(kb))
        .flatMap(([,group]) => group.items.sort((a,b)=>Number(a.entry.metadata?.splitPart ?? 0)-Number(b.entry.metadata?.splitPart ?? 0)||a.entry.id.localeCompare(b.entry.id))
            .map(({entry})=>({entry,date:group.date})));
}
