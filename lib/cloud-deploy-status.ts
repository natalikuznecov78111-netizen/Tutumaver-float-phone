// 个人云离线推送部署状态
import { kvGet, kvSet } from "./kv-db";

import { loadCloudBackupConfig, normalizeBackupUrl } from "./cloud-backup/config";

function scheduleKey() {
    return "ai_phone_push_cloud_scheduled_v2:" + normalizeBackupUrl(loadCloudBackupConfig().url || "");
}

export function savePushCloudScheduled(on: boolean): void {
    kvSet(scheduleKey(), on ? "1" : "0");
}

/** 仅缓存当前项目已确认的开关，旧版自动开启状态不作为模型调用授权。 */
export function loadPushCloudScheduled(): boolean {
    return kvGet(scheduleKey()) === "1";
}
