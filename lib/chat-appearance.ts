import {kvGet,kvSet,registerKvMigration} from "./kv-db";
const KEY = "chat-night-mode-v1";
let globalNight = false;
export const CHAT_APPEARANCE_OPEN = "chat-appearance-open";
export const CHAT_APPEARANCE_UPDATED = "chat-appearance-updated";
registerKvMigration(KEY);
export function chatFollowsGlobal(): boolean {
    const saved = kvGet(KEY);
    return saved !== "dark" && saved !== "light";
}
export function loadChatNightMode(): boolean {
    const saved = kvGet(KEY);
    return saved === "dark" || (saved !== "light" && globalNight);
}
function notifyAppearance() {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new Event(CHAT_APPEARANCE_UPDATED));
    window.dispatchEvent(new Event("chat-app-settings-updated"));
}
export function syncGlobalChatAppearance(dark: boolean): void {
    if (globalNight === dark) return;
    globalNight = dark;
    if (chatFollowsGlobal()) notifyAppearance();
}
export function saveChatNightMode(dark: boolean): void {
    kvSet(KEY, dark ? "dark" : "light");
    notifyAppearance();
}
export function restoreChatGlobalAppearance(): void {
    kvSet(KEY, "system");
    notifyAppearance();
}
export function openChatAppearance(): void { window.dispatchEvent(new Event(CHAT_APPEARANCE_OPEN)); }
