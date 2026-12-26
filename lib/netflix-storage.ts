import { kvGet, kvSet, registerKvMigration } from './kv-db';
import {attachNetflixSubtitles} from './netflix-media';
export const NETFLIX_KEY = 'ai_phone_netflix_v1';
registerKvMigration(NETFLIX_KEY);
export type NetflixEpisode = { id: string; title: string; description?:string; season?:string; url: string; fileName?: string; subtitles?: { start: number; end: number; text: string }[]; subtitleName?: string };
export type NetflixFilm = { id: string; title: string; kind: 'movie' | 'series'; description: string; tags?:string; cover?: string; episodes: NetflixEpisode[]; updatedAt: number };
export type NetflixLine = { responseRoundId?:string; quote?:{id:string;name:string;original:string}; episodeId?:string;episodeTitle?:string;id: string; role: 'user' | 'assistant'; characterId?: string; name: string; original: string; translated?: string; at: number; position: number; knownBy: string[] };
export type NetflixReturn = { mode: 'none' | 'raw' | 'summary'; summary: string; fingerprint: string; updatedAt: number; summaryCoverage?: Record<string,string>; appendedLineIds?: string[] };
export type NetflixProfile = { name: string; avatar?: string };
export type NetflixWatch = { hiddenFromWatchHistory?: boolean; filmKind?:NetflixFilm['kind']; tags?:string; episodeDescription?:string; season?:string; sessions?: {startedAt:number;endedAt?:number;episodeId:string;fromPosition:number;toPosition?:number}[]; playbackComplete?: boolean; pausedAt?: number; id: string; filmId: string; episodeId: string; title: string; episodeTitle: string; description: string; cover?: string; participants: string[]; lines: NetflixLine[]; position: number; duration: number; startedAt: number; updatedAt: number; endedAt?: number; returns: Record<string, NetflixReturn> };
export type NetflixState = { profile?: NetflixProfile; partners?: Record<string, NetflixProfile>; films: NetflixFilm[]; watches: NetflixWatch[]; settings: { frameCount: number; interval: number; width: number; summaryPrompt?: string } };
export const DEFAULT_NETFLIX_SUMMARY_PROMPT = `为{{char}}整理以下共同观影对话的事实性记忆。只总结所附对话，不补写剧情或他人的心理。区分影片剧情、用户分享与双方实际互动，影片角色经历不是现实亲历。保留日期和重要关系信息。直接输出中文总结。\n片名：{{title}}\n集数：{{episode}}\n{{dialogue}}`;
export function emptyNetflixState(): NetflixState { return { films: [], watches: [], partners: {}, settings: { frameCount: 3, interval: 5, width: 640 } }; }
let migratedSubtitles=false;
export function loadNetflix(): NetflixState {
  try { const s = JSON.parse(kvGet(NETFLIX_KEY) || 'null'); if (s && Array.isArray(s.films) && Array.isArray(s.watches)) {if(!migratedSubtitles){migratedSubtitles=true;let changed=false;for(const film of s.films as NetflixFilm[])for(const ep of film.episodes||[]){if(ep.subtitles?.length){attachNetflixSubtitles(ep.id,ep.subtitles);delete ep.subtitles;delete ep.subtitleName;changed=true;}}if(changed)kvSet(NETFLIX_KEY,JSON.stringify(s));}return { ...s, partners: s.partners && typeof s.partners === 'object' ? s.partners : {}, settings: { ...emptyNetflixState().settings, ...s.settings } }; } } catch { /* No overwrite on read failure. */ }
  return emptyNetflixState();
}
export function commitNetflix(update: (state: NetflixState) => NetflixState): NetflixState {
  const state = update(loadNetflix()); kvSet(NETFLIX_KEY, JSON.stringify(state));
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('netflix-updated'));
  return state;
}
export function updateNetflixWatch(id: string, update: (watch: NetflixWatch) => NetflixWatch): NetflixState {
  return commitNetflix(s => ({ ...s, watches: s.watches.map(w => {
    if (w.id !== id) return w;
    const next = update(w);
    // Raw return is a live projection of the character's visible transcript.
    // Refresh its ingestion clock only when that transcript actually changes.
    const returns = Object.fromEntries(Object.entries(next.returns).map(([characterId, value]) => {
      const previous = w.returns[characterId];
      if (value.mode !== 'raw' || previous?.mode !== 'raw' || !next.participants.includes(characterId)
        || netflixFingerprint(w, characterId) === netflixFingerprint(next, characterId)) return [characterId, value];
      return [characterId, { ...value, updatedAt: Date.now() }];
    })) as NetflixWatch['returns'];
    return { ...next, returns };
  }) }));
}
export function newNetflixWatch(film: NetflixFilm, episode: NetflixEpisode, participants: string[]): NetflixWatch {
  const now = Date.now();
  return { id: crypto.randomUUID(), filmId: film.id,filmKind:film.kind,tags:film.tags,episodeDescription:episode.description,season:episode.season, episodeId: episode.id, title: film.title, episodeTitle: episode.title, description: film.description, cover: film.cover, participants: [...new Set(participants)], lines: [], position: 0, duration: 0,sessions:[{startedAt:now,episodeId:episode.id,fromPosition:0}], startedAt: now, updatedAt: now, returns: {} };
}
export function visibleNetflixLines(watch: NetflixWatch, characterId: string): NetflixLine[] {
  return watch.lines.filter(line => line.knownBy.includes(characterId));
}
export function netflixTranscript(watch: NetflixWatch, characterId: string): string {
  return formatNetflixTranscript(visibleNetflixLines(watch, characterId),watch.episodeTitle);
}
export function formatNetflixTranscript(lines:NetflixLine[],episodeTitle:string):string {
  return lines.map(l => `[${new Date(l.at).toISOString()} · ${l.episodeTitle||episodeTitle} · ${formatNetflixTime(l.position)}] ${l.name}：${l.quote?`[引用 ${l.quote.name}：${l.quote.original}] `:''}${l.original}${l.translated ? `\n译文：${l.translated}` : ''}`).join('\n');
}
export function netflixFingerprint(watch: NetflixWatch, characterId: string): string {
  // Content identity, deliberately independent of playhead and unrelated characters' messages.
  return JSON.stringify([watch.title, visibleNetflixLines(watch, characterId).map(l => [l.id, l.original, l.translated, l.name,l.episodeId||'',l.at,l.position,l.quote])]);
}

function lineRevision(l:NetflixLine):string {const s=JSON.stringify([l.original,l.translated,l.name,l.episodeId||'',l.at,l.position,l.quote]);let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return s.length+':'+(h>>>0).toString(36);}
function lineCoverage(w:NetflixWatch,id:string):Record<string,string>{return Object.fromEntries(visibleNetflixLines(w,id).map(l=>[l.id,lineRevision(l)]));}
function legacyCoverage(w:NetflixWatch,id:string,r:NetflixReturn):Record<string,string>|undefined {
 if(r.summaryCoverage)return r.summaryCoverage;
 try{const parsed=JSON.parse(r.fingerprint);const rows=parsed.length===3?parsed[2]:parsed[1];if(!Array.isArray(rows))return undefined;const visible=visibleNetflixLines(w,id);const covered:Record<string,string>={};for(const row of rows){const line=visible.find(l=>l.id===row[0]);if(!line||JSON.stringify([line.id,line.original,line.translated,line.name])!==JSON.stringify(row.slice(0,4)))return undefined;covered[line.id]=lineRevision(line);}return covered;}catch{return undefined;}
}
export function netflixReturnStatus(w:NetflixWatch,id:string){
 const r=w.returns[id],lines=visibleNetflixLines(w,id),coverage=r?.mode==='summary'?legacyCoverage(w,id,r):undefined;
 const valid=!!coverage&&Object.entries(coverage).every(([key,version])=>lines.some(l=>l.id===key&&lineRevision(l)===version));
 const appended=valid?lines.filter(l=>!coverage![l.id]&&r?.appendedLineIds?.includes(l.id)):[];
 const pending=r?.mode==='raw'?[]:lines.filter(l=>!valid||(!coverage![l.id]&&!appended.some(a=>a.id===l.id)));
 return {valid,coverage,appended,pending,summary:valid?r!.summary:''};
}
export function netflixMergeInput(w:NetflixWatch,id:string):string {
 const r=w.returns[id],s=netflixReturnStatus(w,id);
 if(r?.mode==='summary'&&s.valid){return '已回传的旧总结（保留已有事实）：\n'+s.summary+'\n新增原文（含已追加但尚未总结部分）：\n'+formatNetflixTranscript([...s.appended,...s.pending].sort((a,b)=>a.at-b.at),w.episodeTitle);}
 return netflixTranscript(w,id);
}
export function appendNetflixReturn(id:string,characterId:string):NetflixState {
 return updateNetflixWatch(id,w=>{if(!w.participants.includes(characterId))throw Error('这位角色没有参与本场观影');const r=w.returns[characterId],s=netflixReturnStatus(w,characterId);if(r?.mode!=='summary'||!s.valid)throw Error('没有有效旧总结，请先选择原文或重新总结');if(!s.pending.length)throw Error('没有新增原文');return {...w,returns:{...w.returns,[characterId]:{...r,summaryCoverage:s.coverage,appendedLineIds:[...s.appended,...s.pending].map(l=>l.id),updatedAt:Date.now()}}};});
}

export function setNetflixReturn(id: string, characterId: string, mode: NetflixReturn['mode']): NetflixState {
  return updateNetflixWatch(id, watch => {
    if (!watch.participants.includes(characterId)) throw Error('这位角色没有参与本场观影');
    if (mode !== 'none' && !visibleNetflixLines(watch, characterId).length) throw Error('还没有可回传的对话');
    const previous = watch.returns[characterId];
    if (mode === 'summary' && (!previous?.summary.trim() || previous.fingerprint !== netflixFingerprint(watch, characterId))) throw Error('请先生成或保存与当前对话对应的总结');
    return { ...watch, returns: { ...watch.returns, [characterId]: { ...previous, mode, summary: previous?.summary || '', fingerprint: previous?.fingerprint || '', summaryCoverage: mode==='summary'?lineCoverage(watch,characterId):previous?.summaryCoverage, appendedLineIds: [], updatedAt: Date.now() } } };
  });
}
export function saveNetflixSummary(id: string, characterId: string, summary: string, expectedFingerprint?: string): NetflixState {
  return updateNetflixWatch(id, watch => {
    const fingerprint = netflixFingerprint(watch, characterId);
    if (expectedFingerprint !== undefined && expectedFingerprint !== fingerprint) throw Error('对话已修改，本次总结未覆盖当前记录，请重新生成');
    if (!summary.trim()) throw Error('总结不能为空');
    const previous = watch.returns[characterId];
    return { ...watch, returns: { ...watch.returns, [characterId]: { mode: previous?.mode || 'none', summary: summary.trim(), fingerprint, summaryCoverage:lineCoverage(watch,characterId),appendedLineIds:[],updatedAt: Date.now() } } };
  });
}
export function editNetflixLine(id: string, lineId: string, original: string, translated: string): NetflixState {
  if (!original.trim()) throw Error('发言内容不能为空');
  return updateNetflixWatch(id, w => {
    const next = { ...w, updatedAt: Date.now(), lines: w.lines.map(l => l.id === lineId ? { ...l, original: original.trim(), translated: translated.trim() || undefined } : l) };
    return invalidateNetflixSummaries(next);
  });
}
/** New replies carry an explicit round ID; legacy replies share their capture time and playhead. */
export function netflixReplyRound(watch:NetflixWatch,lineId:string):NetflixLine[] {
  const index=watch.lines.findIndex(l=>l.id===lineId),line=watch.lines[index];
  if(!line)return [];
  if(line.role==='user')return [line];
  const same=(other:NetflixLine)=>other.role==='assistant'&&(line.responseRoundId
    ? other.responseRoundId===line.responseRoundId
    : !other.responseRoundId&&other.episodeId===line.episodeId&&other.position===line.position&&Math.abs(other.at-line.at)<=100);
  let start=index,end=index+1;
  while(start>0&&same(watch.lines[start-1]))start--;
  while(end<watch.lines.length&&same(watch.lines[end]))end++;
  return watch.lines.slice(start,end);
}
/** Apply only after a successful edit/generation. A concurrent change must never lose dialogue. */
export function replaceNetflixReplyRound(watch:NetflixWatch,expected:NetflixLine[],replacement:NetflixLine[],expectedTail?:NetflixLine[]):NetflixWatch {
  const start=watch.lines.findIndex(l=>l.id===expected[0]?.id);
  if(start<0||JSON.stringify(watch.lines.slice(start,start+expected.length))!==JSON.stringify(expected)
    ||expectedTail&&JSON.stringify(watch.lines.slice(start))!==JSON.stringify(expectedTail))throw Error('观影对话已改变，原记录保留，请重新操作');
  if(!replacement.length||replacement.some(l=>!l.original.trim()))throw Error('回复内容不能为空');
  return invalidateNetflixSummaries({...watch,lines:[...watch.lines.slice(0,start),...replacement,...(expectedTail?[]:watch.lines.slice(start+expected.length))],updatedAt:Date.now()});
}
export function invalidateNetflixSummaries(w: NetflixWatch): NetflixWatch {
  return { ...w, returns: Object.fromEntries(Object.entries(w.returns).map(([id, value]) => [id, value.mode === 'summary' && !netflixReturnStatus(w,id).valid ? { ...value, mode: 'none', updatedAt: Date.now() } : value])) };
}
export function hideNetflixWatch(id: string): NetflixState { return updateNetflixWatch(id, w => ({ ...w, hiddenFromWatchHistory: true })); }
export function deleteNetflixLine(watchId: string, lineId: string): NetflixState { return updateNetflixWatch(watchId, w => invalidateNetflixSummaries({ ...w, lines: w.lines.filter(l => l.id !== lineId), updatedAt: Date.now() })); }
export function deleteNetflixWatch(id: string): NetflixState { if(pausedWatchId===id)pausedWatchId=undefined;return commitNetflix(s => ({ ...s, watches: s.watches.filter(w => w.id !== id) })); }
export function formatNetflixTime(seconds: number): string {
  const n = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0)); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
}
/** One dynamic projection per watch+character; mode switches update this source. */
export function loadNetflixProjectionEntries(characterId: string, afterTimestamp?: string) {
  return loadNetflix().watches.flatMap(w => {
    const memory = w.returns[characterId];
    if (!w.participants.includes(characterId) || !memory || memory.mode === 'none') return [];
    if (afterTimestamp && memory.updatedAt <= Date.parse(afterTimestamp)) return [];
    const status=netflixReturnStatus(w,characterId);
    const rawLines=memory.mode==='raw'?visibleNetflixLines(w,characterId):status.appended;
    const dialogueRows=rawLines.length?rawLines.map(l=>({id:l.id,timestamp:new Date(l.at).toISOString(),sender:l.name,isUser:l.role==='user',original:l.original,translated:l.translated})):undefined;
    const memoryUnits=(memory.mode==='summary'?1:0)+(dialogueRows?Math.max(1,dialogueRows.filter((r,i)=>i===0||r.isUser!==dialogueRows[i-1].isUser).length):0)||1;
    const body = memory.mode === 'raw' ? netflixTranscript(w, characterId) : status.valid ? [status.summary,status.appended.length?'【追加原文】\n'+formatNetflixTranscript(status.appended,w.episodeTitle):''].filter(Boolean).join('\n') : '';
    if (!body.trim()) return [];
    const returned=memory.mode==='raw'?rawLines:visibleNetflixLines(w,characterId).filter(l=>status.coverage?.[l.id]||status.appended.some(x=>x.id===l.id));
    const times=returned.map(l=>l.at).filter(Number.isFinite).sort((a,b)=>a-b);
    return [{ dialogueRows:memory.mode==='raw'?dialogueRows:undefined,memoryUnits,id: `netflix:${w.id}:${characterId}`, sourceKeys: [`netflix:${w.id}:${characterId}`], timestamp: new Date(times[0]??w.startedAt).toISOString(), occurredTo:new Date(times.at(-1)??w.startedAt).toISOString(), recordedAt: new Date(memory.updatedAt).toISOString(), content: `【Netflix 共同观影 · ${w.title} · ${w.episodeTitle}】\n仅包含该角色参与时知晓的观影对话；影片虚构剧情不是本人现实经历。\n${body}`, shared: false, knownByCharacterIds: [characterId] }];
  });
}

/** Session-local presence. Never stored as an independent memory or replayed on cold start. */
let pausedWatchId:string|undefined;
export function pausedNetflixWatch():NetflixWatch|undefined {
 return pausedWatchId?loadNetflix().watches.find(w=>w.id===pausedWatchId&&w.pausedAt&&!w.endedAt&&!w.hiddenFromWatchHistory):undefined;
}
function closeWatchSession(w:NetflixWatch,at:number){const sessions=w.sessions||[{startedAt:w.startedAt,episodeId:w.episodeId,fromPosition:0}];return sessions.map((s,i)=>i===sessions.length-1&&!s.endedAt?{...s,endedAt:at,toPosition:w.position}:s);}
export function closeNetflixSession(w:NetflixWatch):NetflixWatch{return {...w,sessions:closeWatchSession(w,Date.now())};}
export function resumeNetflixSession(w:NetflixWatch):NetflixWatch {const sessions=closeWatchSession(w,Date.now());return {...w,hiddenFromWatchHistory:false,pausedAt:undefined,endedAt:undefined,sessions:[...sessions,{startedAt:Date.now(),episodeId:w.episodeId,fromPosition:w.position}]};}
export function pauseNetflixWatch(id:string):void{
 const previous=pausedNetflixWatch();if(previous&&previous.id!==id)throw Error('请先结束或继续当前暂离的观影');
 pausedWatchId=id;updateNetflixWatch(id,w=>({...closeNetflixSession(w),pausedAt:Date.now(),updatedAt:Date.now()}));
}
export function clearNetflixPause(id:string):void{
 if(pausedWatchId===id)pausedWatchId=undefined;
 if(loadNetflix().watches.some(w=>w.id===id&&w.pausedAt))updateNetflixWatch(id,w=>({...w,pausedAt:undefined}));
}
export function netflixPausedContext(characterId:string){
 const w=pausedNetflixWatch();if(!w||!w.participants.includes(characterId))return null;
 const r=netflixReturnStatus(w,characterId),memory=w.returns[characterId];
 const lines=memory?.mode==='raw'?[]:r.pending.slice(-12);
 const recent=formatNetflixTranscript(lines,w.episodeTitle);
 return {id:`netflix:paused:${w.id}:${characterId}`,timestamp:new Date(w.pausedAt!).toISOString(),content:`【当前在场 · Netflix 暂离】你与用户正在共同观看《${w.title}》· ${w.episodeTitle}，停在 ${formatNetflixTime(w.position)}。用户暂时离开放映室，视频已暂停，本场没有结束；不要假设离开的原因或虚构后续剧情。${recent?'\n你刚刚实际参与的、尚未正式回传的对话：\n'+recent:''}`,knownByCharacterIds:[characterId],shared:false};
}
