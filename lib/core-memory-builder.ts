import {memoryRunState,withMemoryRun,memoryRunFailed,memoryRunSucceeded,memoryRunSignal} from "./memory-runtime";
import {acknowledgeCoreEvents} from "./memory-storage";
import { memoryDateLabel } from "./memory-event-meta";
import type { MemoryEntry } from "./memory-types";
import { DEFAULT_CORE_MEMORY_PROMPT } from "./memory-types";
import {
    loadMemoryConfig,
    loadMemoryEntriesByType,
    saveMemoryEntry,
    getCoreMemoryCounter,
    setLastCoreSummarizedTimestamp,
} from "./memory-storage";
import { resolveAuxiliaryApiConfig } from "./settings-storage";
import { simpleLLMCall } from "./api-helpers";


type CoreTimelineItem = {
    id: string;
    timestamp: string;
    content: string;
    sourceApp: MemoryEntry["sourceApp"];
    sourceSessionIds: string[];
};

function formatCoreTimelineForSummarization(
    entries: CoreTimelineItem[],
): { eventsText: string; earliest: string; latest: string; count: number } | null {
    if (entries.length === 0) return null;
    return {
        eventsText: entries.map(entry => `- ${entry.content}`).join("\n"),
        earliest: entries[0].timestamp,
        latest: entries[entries.length - 1].timestamp,
        count: entries.length,
    };
}

async function runCoreMemoryUnlocked(
    characterId: string,
    characterName: string,
    options?: { force?: boolean; automatic?: boolean },
): Promise<{ success: boolean; error?: string; rebuiltCount?: number }> {
    const config = loadMemoryConfig();
    const counterAtStart=getCoreMemoryCounter(characterId);
    const allLongTermEntries = await loadMemoryEntriesByType(characterId, "long_term");
    const previousCore=await loadMemoryEntriesByType(characterId,"core");
    const covered=new Set(previousCore.flatMap(e=>Array.isArray(e.metadata?.sourceLongTermIds)?e.metadata!.sourceLongTermIds as string[]:[]));

    if (allLongTermEntries.length === 0) {
        return { success: false, error: "没有可用于总结核心记忆的长期记忆" };
    }

    const apiConfig = resolveAuxiliaryApiConfig("memorySummaryApiConfigId");
    if (!apiConfig) {
        return { success: false, error: "未配置记忆总结 API（请在绑定配置 → 辅助API绑定中设置）" };
    }

    const entries = allLongTermEntries
        .filter(entry => !covered.has(entry.id)&&(!options?.automatic||!memoryRunState(characterId).baseline||entry.createdAt>=memoryRunState(characterId).baseline!))
        .map(entry => ({
            id: entry.id,
            timestamp: entry.createdAt,
            content: `${memoryDateLabel(entry)} ${entry.content}`,
            sourceApp: entry.sourceApp,
            sourceSessionIds: Array.isArray(entry.metadata?.sourceSessionIds)
                ? entry.metadata.sourceSessionIds.map(String)
                : [],
        }))
        .sort((a, b) => a.timestamp.localeCompare(b.timestamp));

    if (entries.length === 0) {
        if (!options?.force) acknowledgeCoreEvents(characterId,counterAtStart);
        return { success: false, error: "没有新的长期记忆需要总结" };
    }

    const pendingCount=entries.length;let chars=0;const limited=entries.filter(entry=>{if(chars+entry.content.length>16000)return false;chars+=entry.content.length;return true;}).slice(0,20);
    if(!limited.length)return {success:false,error:"核心提炼素材单条过长，请先在记忆库拆分保存"};
    const formatted = formatCoreTimelineForSummarization(limited);
    if (!formatted) return { success: false, error: "格式化核心记忆数据失败" };

    const { eventsText, earliest, latest } = formatted;
    const promptTemplate = config.coreMemoryPrompt?.trim() || DEFAULT_CORE_MEMORY_PROMPT;
    const prompt = promptTemplate
        .replace(/\{\{char\}\}/gi, characterName)
        .replace(/\{\{earliest\}\}/gi, earliest)
        .replace(/\{\{latest\}\}/gi, latest)
        .replace(/\{\{events\}\}/gi, eventsText)
        .replace(/\{\{longTermMemories\}\}/gi, eventsText) + "\n每条核心记忆正文最多5000字。信息较多时按主题分段，保留事实，不截断。";

    const result = await simpleLLMCall(
        apiConfig,
        [{ role: "user", content: prompt }],
        {appId:"memory", temperature: 0.3,signal:memoryRunSignal(characterId),label:`${options?.automatic?"自动":"手动"}核心记忆·${characterName}·本轮1组` },
    );

    if (memoryRunSignal(characterId)?.aborted)return {success:false,error:"核心提炼已暂停，原文与已有进度保留"};
    if (result.error || !result.content) {
        return { success: false, error: result.error || "核心记忆总结失败" };
    }
    if (result.wasTruncated) {
        return { success: false, error: "核心记忆总结结果疑似被截断，已取消入库，请稍后重试" };
    }

    const summary = result.content.trim();
    if (!summary) {
        return { success: false, error: "核心记忆总结结果为空" };
    }

    const now = new Date().toISOString();
    const sourceCounts = new Map<string, number>();
    for (const entry of limited) {
        sourceCounts.set(entry.sourceApp, (sourceCounts.get(entry.sourceApp) || 0) + 1);
    }
    let dominantSource: MemoryEntry["sourceApp"] = "chat";
    let maxCount = 0;
    for (const [src, count] of sourceCounts) {
        if (count > maxCount) {
            dominantSource = src as MemoryEntry["sourceApp"];
            maxCount = count;
        }
    }
    const sourceSessionIds = Array.from(new Set(limited.flatMap(entry => entry.sourceSessionIds)));

    const coreEntry: MemoryEntry = {
        id: `mem_core_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        characterId,
        sourceApp: dominantSource,
        type: "core",
        content: summary,
        importance: 0.95,
        createdAt: now,
        updatedAt: now,
        metadata: {
            summarizedLongTermEntries: limited.length,
            sourceLongTermIds: limited.map(entry => entry.id),
            timeSpan: `${earliest} ~ ${latest}`,
            sourceSessionIds,
        },
    };
    await saveMemoryEntry(coreEntry);

    setLastCoreSummarizedTimestamp(characterId, latest);
    if(limited.length===pendingCount)acknowledgeCoreEvents(characterId,counterAtStart);

    return { success: true, rebuiltCount: 1 };
}

export async function maybeRunCoreMemoryPipeline(
    characterId: string,
    characterName: string,
): Promise<void> {
    const config=loadMemoryConfig();if(!config.autoBuildCoreEnabled||memoryRunState(characterId).paused||(memoryRunState(characterId).retryAfter||0)>Date.now())return;
    if(getCoreMemoryCounter(characterId)<config.coreSummarizationInterval)return;
    await runCoreMemoryPipeline(characterId,characterName,{automatic:true});
}

export async function runCoreMemoryPipeline(characterId:string,characterName:string,options?:{force?:boolean;automatic?:boolean}):ReturnType<typeof runCoreMemoryUnlocked>{
 return withMemoryRun(characterId,async()=>{try{const result=await runCoreMemoryUnlocked(characterId,characterName,options);if(memoryRunSignal(characterId)?.aborted)return result;if(result.success)memoryRunSucceeded(characterId);else memoryRunFailed(characterId,result.error||'核心提炼失败');return result;}catch(error){memoryRunFailed(characterId,String(error));throw error;}},{success:false,error:'该角色已有记忆任务进行中，请稍后继续'});
}

