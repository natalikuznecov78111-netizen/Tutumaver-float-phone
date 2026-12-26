import {loadCharacters} from "./character-storage";
import {resolveUserIdentity} from "./settings-storage";
import {loadYtbState,saveYtbState} from "./ytb-storage";
import {loadWeverseState,updateWeverseLive} from "./weverse-storage";
import {ytbMemorySources} from "./ytb-memory";
import {buildWeverseLiveMemory,splitWeverseLiveMemory,weverseLiveFingerprint,weverseLiveSummaryKey} from "./weverse-live-memory";
import {summarizeWeverseLive} from "./live-world-sync";
import {summarizeYtbSources} from "./ytb-summary";
export type LiveMemoryPlatform="ytb"|"weverse";
type Cache={fingerprint:string;content:string;draftOnly?:boolean;syncedContent?:string;syncedFingerprint?:string};
export type LiveMemorySection={key:string;characterId:string;name:string;label:string;fingerprint:string;cache?:Cache;status:"missing"|"pending"|"synced"|"changed"};
export function liveMemorySections(platform:LiveMemoryPlatform,id:string,onlyCharacterId?:string):LiveMemorySection[]{
 const characters=loadCharacters().filter(c=>!onlyCharacterId||c.id===onlyCharacterId);
 const status=(fingerprint:string,cache?:Cache):LiveMemorySection["status"]=>!cache?.content.trim()||cache.fingerprint!==fingerprint?"missing":!cache.draftOnly?"synced":cache.syncedFingerprint===fingerprint&&cache.syncedContent===cache.content?"synced":cache.syncedContent!==undefined?"changed":"pending";
 if(platform==="ytb"){
  const state=loadYtbState();
  return characters.flatMap(c=>ytbMemorySources(state,c.id).filter(s=>s.kind==="stream"&&s.id===id).map(s=>({key:s.cacheKey||s.channelId,characterId:c.id,name:c.name,label:s.cacheKey?.endsWith(":replay")?"回放观看":s.shared?"共同经历":"个人经历",fingerprint:s.fingerprint,cache:s.cached,status:status(s.fingerprint,s.cached)})));
 }
 const state=loadWeverseState(),live=state.lives.find(l=>l.id===id&&l.status==="ended"&&!l.official);if(!live)return [];
 const community=state.communities.find(c=>c.id===live.communityId),all=loadCharacters();
 const names=(cid:string)=>community?.memberProfiles?.[cid]?.displayName?.trim()||(cid.startsWith("user:")?resolveUserIdentity(undefined,"weverse")?.name||"用户":all.find(c=>c.id===cid)?.name||"艺人");
 return characters.flatMap(c=>splitWeverseLiveMemory(buildWeverseLiveMemory(live,c.id,community?.name||"Weverse 社区",names,true)).map(g=>{
  const key=weverseLiveSummaryKey(c.id,g.shared),fingerprint=weverseLiveFingerprint(g.entries),cache=live.memorySummaries?.[key]||live.memorySummaries?.[c.id];
  const valid=cache?.shared===g.shared?cache:undefined;
  return {key,characterId:c.id,name:c.name,label:g.shared?"共同经历":"个人经历",fingerprint,cache:valid,status:status(fingerprint,valid)};
 }));
}
export async function generateLiveMemory(platform:LiveMemoryPlatform,id:string,characterId?:string,force=false){
 if(platform==="ytb")await summarizeYtbSources(loadYtbState,fn=>saveYtbState(fn(loadYtbState())),"stream",id,characterId,force);
 else await summarizeWeverseLive(id,characterId,force);
 const rows=liveMemorySections(platform,id,characterId);
 if(!rows.length)throw Error("没有可生成的角色经历");
 if(rows.some(r=>r.status==="missing"))throw Error("部分摘要尚未生成，请重试");
 return rows;
}
function writeSection(platform:LiveMemoryPlatform,id:string,row:LiveMemorySection,content:string,sync:boolean){
 const cache=row.cache;if(!cache||cache.fingerprint!==row.fingerprint)throw Error("摘要已变化，请重新生成");
 const next={...cache,content,draftOnly:true,syncedContent:sync?content:cache.syncedContent??(!cache.draftOnly?cache.content:undefined),syncedFingerprint:sync?row.fingerprint:cache.syncedFingerprint??(!cache.draftOnly?cache.fingerprint:undefined)};
 if(platform==="ytb"){const state=loadYtbState();saveYtbState({...state,streams:state.streams.map(l=>l.id===id?{...l,memorySummaries:{...l.memorySummaries,[row.key]:{...next,at:Date.now()}}}:l)});}
 else {const live=loadWeverseState().lives.find(l=>l.id===id);if(!live)throw Error("回放已删除");updateWeverseLive(id,{memorySummaries:{...live.memorySummaries,[row.key]:{...next,shared:row.label==="共同经历"}}});}
}
export function editLiveMemory(platform:LiveMemoryPlatform,id:string,key:string,content:string){
 const row=liveMemorySections(platform,id).find(r=>r.key===key);if(!row||row.status==="missing"||!content.trim())throw Error("摘要不可编辑或为空");
 writeSection(platform,id,row,content.trim(),false);
}
export function syncLiveMemory(platform:LiveMemoryPlatform,id:string,characterId?:string){
 const rows=liveMemorySections(platform,id,characterId);let synced=0,skipped=0;
 for(const row of rows){if(row.status==="synced"){skipped++;continue}if(row.status==="missing")continue;writeSection(platform,id,row,row.cache!.content,true);synced++;}
 return {synced,skipped,missing:rows.filter(r=>r.status==="missing").length};
}
export async function batchSyncLiveMemory(characterId:string){
 const jobs=[...loadYtbState().streams.filter(l=>l.saved&&l.status==="ended").map(l=>({platform:"ytb" as const,id:l.id})),...loadWeverseState().lives.filter(l=>l.status==="ended"&&!l.official).map(l=>({platform:"weverse" as const,id:l.id}))];
 let synced=0,skipped=0;const failed:string[]=[];
 for(const {platform,id} of jobs){const rows=liveMemorySections(platform,id,characterId);if(!rows.length)continue;
  try{if(rows.some(r=>r.status==="missing"))await generateLiveMemory(platform,id,characterId);}
  catch{failed.push(platform+":"+id);}
  let result;try{result=syncLiveMemory(platform,id,characterId);}catch{if(!failed.includes(platform+":"+id))failed.push(platform+":"+id);continue;}synced+=result.synced;skipped+=result.skipped;
  if(result.missing&&!failed.includes(platform+":"+id))failed.push(platform+":"+id);
 }
 return {synced,skipped,failed};
}
