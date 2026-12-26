import { summarizeLiveText } from "./live-summary";

import { generateYtb } from "./ytb-engine";
import { ytbMemorySources, type YtbMemorySource } from "./ytb-memory";
import { loadYtbState, saveYtbRecording, saveYtbState, type YtbState, type YtbMemorySummary } from "./ytb-storage";

const activeSummaries=new Set<string>();
/** Generated once per changed source; the callback rechecks the fingerprint before storing. */
export async function summarizeYtbSources(get: () => YtbState, commit: (fn: (s: YtbState) => YtbState) => void, kind: YtbMemorySource["kind"], id: string, onlyCharacterId?: string, force = false) {

  const state = get();
  const sources = (kind==="stream"?[...new Set([...state.channels.filter(c=>c.ownerType==="character").map(c=>c.ownerId),...state.streams.filter(l=>l.id===id).flatMap(l=>(l.participants||[]).filter(p=>p.kind==="character").map(p=>p.personId))])]:state.channels.filter(c=>c.ownerType==="character").map(c=>c.ownerId)).filter(cid=>!onlyCharacterId||cid===onlyCharacterId).flatMap(cid=>ytbMemorySources(state,cid)).filter(s => s.kind === kind && s.id === id && !s.cacheKey?.endsWith(":legacy"));
  const failures:unknown[]=[];
  const sectionsPerRole = new Map<string, number>();
  for (const source of sources) {
    const role = source.characterId || source.channelId;
    sectionsPerRole.set(role, (sectionsPerRole.get(role) || 0) + 1);
  }
  for (const source of sources) {
    const key=kind+":"+id+":"+(source.cacheKey||source.channelId);
    const current=get();
    const latest=ytbMemorySources(current,source.characterId||current.channels.find(c=>c.id===source.channelId)?.ownerId||"").find(x=>x.id===id&&x.kind===kind&&x.cacheKey===source.cacheKey);
    if(!latest||latest.fingerprint!==source.fingerprint||(!force&&latest.cached?.fingerprint===source.fingerprint&&latest.cached.content.trim())||activeSummaries.has(key))continue;
    activeSummaries.add(key);
    try {
    // Split long recordings; avoid sending a whole fan-chat history or exceeding a request's context.
    const paragraphs: string[] = [];
    if(kind==="stream")paragraphs.push(await summarizeLiveText("ytb","memory",source.text,Math.floor(3000/(sectionsPerRole.get(source.characterId || source.channelId) || 1))));
    else for (let start = 0; start < source.text.length; start += 14000) {
      const out = await generateYtb<{ summary?: string }>(null,
        '将以下已筛选的亲历记录整理为简短的第三人称中文记忆摘要，返回 {"summary":"摘要"}。只写实际事实，不编造情绪、关系或身份。不逐句复述问答；例如问喝什么、回答珍珠奶茶，合成“直播中他提到今天喝了珍珠奶茶”。以主播/该角色说了什么、做了什么和重要互动为主，省略粉丝姓名和重复闲聊。已知是用户的互动保留关键意思；身份未知的账号只能称网友或网名，不能称用户或推断真人。不能把问题里的猜测写成事实。每段尽量不超过300字。',
        source.text.slice(start, start + 14000), {operation:"summarizeYtbSources", publicOnly: true });
      if (out.summary?.trim()) paragraphs.push(out.summary.trim());
    }
    if (!paragraphs.length) throw new Error("记忆摘要未生成，请稍后重试保存或刷新会话。");
    const previous=latest.cached;
    const summary: YtbMemorySummary = { fingerprint: source.fingerprint, content: paragraphs.join("\n"), at: Math.max(Date.now(), source.at), draftOnly:true, syncedContent:previous?.syncedContent??(previous&&!previous.draftOnly?previous.content:undefined), syncedFingerprint:previous?.syncedFingerprint??(previous&&!previous.draftOnly?previous.fingerprint:undefined) };
    commit(p => {
      const owner = p.channels.find(c => c.id === source.channelId);
      const cid=source.characterId||owner?.ownerId;
      const current = cid ? ytbMemorySources(p, cid).find(s => s.id === id && s.kind === kind && s.cacheKey === source.cacheKey) : undefined;
      if (current?.fingerprint !== source.fingerprint) return p;
      if (kind === "stream") return { ...p, streams: p.streams.map(s => s.id === id ? { ...s, memorySummaries: { ...s.memorySummaries, [source.cacheKey || source.channelId]: summary } } : s) };
      if (kind === "thread") return { ...p, threads: p.threads.map(t => t.id === id ? { ...t, memorySummaries: { ...t.memorySummaries, [source.cacheKey || source.channelId]: summary } } : t) };
      return { ...p, groups: p.groups.map(g => g.id === id ? { ...g, memorySummaries: { ...g.memorySummaries, [source.cacheKey || source.channelId]: summary } } : g) };
    });
    }catch(e){failures.push(e);}finally{activeSummaries.delete(key);}
  }
  if(failures.length)throw failures[0];
}

/** Finalize unattended recordings once, then summarize using persisted replay data. */
export function syncAutomaticallyEndedYtb(previous: YtbState, ended: YtbState): YtbState {
  const active = new Set(previous.streams.filter(stream => stream.status === "live").map(stream => stream.id));
  const endedIds = ended.streams.filter(stream => {
    const owner = ended.channels.find(channel => channel.id === stream.channelId)?.ownerType;
    return active.has(stream.id) && stream.status === "ended" && (owner === "character" || owner === "group");
  }).map(stream => stream.id);
  if (!endedIds.length) return ended;
  queueMicrotask(() => {
    const commit = (update: (state: YtbState) => YtbState) => saveYtbState(update(loadYtbState()));
    for (const id of endedIds) void summarizeYtbSources(loadYtbState, commit, "stream", id).catch(() => {
      // The saved replay retains the manual retry entry.
    });
  });
  return endedIds.reduce((state, id) => saveYtbRecording(state, id), ended);
}

