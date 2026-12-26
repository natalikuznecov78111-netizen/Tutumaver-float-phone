import { Capacitor, registerPlugin } from "@capacitor/core";

type Status = { enabled: boolean; allowed: boolean };
const native = registerPlugin<{
    status(args: { url: string }): Promise<Status>;
    configure(args: { enabled: boolean; url?: string; token?: string }): Promise<void>;
}>("CloudReminder");

export function supportsCloudReminder() {
    return Capacitor.getPlatform() === "android" && Capacitor.isPluginAvailable("CloudReminder");
}

export async function readCloudReminder(url: string) {
    return native.status({ url });
}

let revision = 0;
export async function stopCloudReminder() {
    revision++;
    if (supportsCloudReminder()) await native.configure({ enabled: false });
}

export async function startCloudReminder() {
    const ticket = ++revision;
    const { personalPushFetch, loadPersonalPushCloudState, isPersonalPushCloudActive } = await import("./personal-push-cloud");
    const url = loadPersonalPushCloudState()?.url;
    if (!url || !isPersonalPushCloudActive()) throw new Error("请先连接个人 Supabase。");
    const { requestNativeNotifications } = await import("./android-notifications");
    if (!await requestNativeNotifications()) throw new Error("需要允许安卓通知权限。");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const response = await personalPushFetch("android-register", { method: "POST", signal: controller.signal })
        .finally(() => clearTimeout(timer));
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.token) throw new Error("请确认网络正常，且已在网页版重新部署离线推送。");
    if (ticket !== revision || !isPersonalPushCloudActive() || loadPersonalPushCloudState()?.url !== url) {
        throw new Error("云端配置已变化，请重新开启。");
    }
    await native.configure({ enabled: true, url, token: data.token });
}
