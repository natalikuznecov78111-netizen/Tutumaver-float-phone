import type { CalendarScheduleItem } from "./calendar-types";

/** Project a shared activity into the current owner's perspective, never substitute all names. */
export function calendarItemForParticipant(
    item: CalendarScheduleItem, sourceId: string, ownerId: string,
    names: ReadonlyMap<string, string>,
): CalendarScheduleItem {
    const own = names.get(ownerId), source = names.get(sourceId);
    const swapCompanion = (text: string) => {
        if (sourceId === ownerId || !own || !source) return text;
        return text.replace(/((?:和|与|跟|同)\s*)([^，。；！？\n]+)/g, (_all, lead: string, phrase: string) => {
            const escaped = own.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            // A participant name is replaced only inside the companion phrase.
            return lead + phrase.replace(new RegExp(escaped, "g"), source);
        });
    };
    let title = swapCompanion(item.title);
    const peers = (item.sharedCharacterIds || []).filter(id => id !== ownerId).map(id => names.get(id)).filter(Boolean);
    if (peers.length && !peers.some(name => title.includes(name!))) title += `（与${peers.join("、")}）`;
    return { ...item, title,
        contentDescription: item.contentDescription ? swapCompanion(item.contentDescription) : item.contentDescription,
        encounterScene: item.encounterScene ? swapCompanion(item.encounterScene) : item.encounterScene };
}
