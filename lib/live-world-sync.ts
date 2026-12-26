import {loadYtbState} from "./ytb-storage";
import {loadWeverseState,updateWeverseLive} from "./weverse-storage";
import {loadCharacters} from "./character-storage";
import {resolveUserIdentity} from "./settings-storage";

import {buildWeverseLiveMemory,weverseLiveFingerprint,splitWeverseLiveMemory,weverseLiveSummaryKey} from "./weverse-live-memory";
import {ensureLiveWorldEvent,loadWorldlineState,saveWorldlineState,type WorldlineEvent} from "./worldline-storage";
import {summarizeLiveText,type LivePlatform} from "./live-summary";

function publicMaterial(platform:LivePlatform,id:string){
 const characters=loadCharacters(),known=new Set(characters.map(c=>c.id));
 if(platform==="ytb"){
  const state=loadYtbState(),live=state.streams.find(l=>l.id===id&&l.saved&&l.status==="ended");
  if(!live||!live.endedAt)return;
  const host=state.channels.find(c=>c.id===live.channelId),end=live.endedAt;
  const visited=Object.keys(live.visits||{}).filter(v=>[...(live.visitHistory?.[v]||[]),live.visits![v]].some(x=>!x.replay&&x.enteredAt<=end));
  const people=[...new Set([...state.channels.filter(c=>c.ownerType==="character"&&(c.id===live.channelId||visited.includes(c.id))).map(c=>c.ownerId),...(live.participants||[]).filter(p=>p.kind==="character"&&p.joinedAt<=end).map(p=>p.personId)])].filter(x=>known.has(x));
  const names=new Map((live.participants||[]).map(p=>[p.id,p.name]));
  const lines=live.lines.filter(l=>l.at<=end).map(l=>`${l.speakerName||names.get(l.speakerId||"")||state.channels.find(c=>c.id===l.speakerId)?.name||host?.name||"主播"} ${l.kind==="action"?"动作":"台词"}：${l.original}`);
  const comments=live.comments.filter(c=>c.at<=end).map(c=>`观众 ${c.name}：${c.original}${c.tip?`（公开SC ${c.tip.amount} ${c.tip.currency}）`:""}`);
  return {worldId:live.worldId,title:live.title,start:live.startedAt,end,people,hasContent:lines.length+comments.length>0,text:[`频道：${host?.name||"YouTube"}；直播：${live.title}`,...lines,...comments].join("\n")};
 }
 const state=loadWeverseState(),live=state.lives.find(l=>l.id===id&&l.status==="ended");
 if(!live||!live.endedAt)return;
 const community=state.communities.find(c=>c.id===live.communityId),end=live.endedAt;
 const name=(id:string)=>community?.memberProfiles?.[id]?.displayName|| (id.startsWith("user:")?"艺人":characters.find(c=>c.id===id)?.name||"艺人");
 const people=[...new Set([...live.participantPresence,...live.viewerPresence].filter(p=>p.joinedAt<=end).map(p=>p.characterId))].filter(x=>known.has(x));
 const lines=live.segments.filter(s=>s.createdAt<=end&&s.kind!=="system").map(s=>`${s.characterId?name(s.characterId):"艺人"} ${s.kind==="action"?"动作":"台词"}：${s.original}`);
 const comments=live.comments.filter(c=>c.createdAt<=end).map(c=>`观众 ${c.authorName}：${c.originalBody||c.body}`);
 return {worldId:live.worldId,title:live.title,start:live.startedAt,end,people,hasContent:lines.length+comments.length>0,text:[`社区：${community?.name||"Weverse"}；直播：${live.title}`,...lines,...comments].join("\n")};
}
const running=new Set<string>();
export async function syncLiveWorldEvent(platform:LivePlatform,id:string,force=false){
 const material=publicMaterial(platform,id);
 if(!material?.hasContent)throw Error("没有可发布的直播内容");
 if(!material.worldId)throw Error("这场直播没有关联世界线");
 const key=platform+":"+id;
 if(running.has(key))throw Error("这场直播正在同步，请稍候");
 const before=loadWorldlineState();
 if(!before.worlds.some(w=>w.id===material.worldId)||before.dismissedLives?.includes(key))
  throw Error("找不到这场直播关联的公开世界线");
 const event=before.worlds.flatMap(w=>w.events).find(e=>e.liveSource?.platform===platform&&e.liveSource.id===id);
 if(!force&&event?.liveSource?.state==="ready")return;
 running.add(key);
 try{
  const detail=await summarizeLiveText(platform,"public",material.text);
  const latest=publicMaterial(platform,id);
  if(!latest||latest.worldId!==material.worldId||latest.text!==material.text)
   throw Error("回放已变化，请重新同步");
  if(!event){
   const created=ensureLiveWorldEvent(material.worldId,{platform,id,state:"ready"},{title:material.title,occurredAt:new Date(material.start).toISOString(),endsAt:new Date(material.end).toISOString(),people:Object.fromEntries(material.people.map(id=>[id,{access:"witnessed" as const,perspective:""}]))},detail);
   if(!created)throw Error("公开世界线已变化，请重新同步");
   return;
  }
  const state=loadWorldlineState(),current=state.worlds.flatMap(w=>w.events).find(e=>e.id===event.id);
  if(!current?.liveSource||current.detail!==event.detail||current.updatedAt!==event.updatedAt)
   throw Error("公开事件已变化，请重新同步");
  const next:WorldlineEvent={...current,detail,liveSource:{...current.liveSource,state:"ready"},updatedAt:new Date().toISOString()};
  saveWorldlineState({...state,worlds:state.worlds.map(w=>({...w,events:w.events.map(e=>e.id===next.id?next:e)}))});
 }finally{running.delete(key);}
}

const runningWeverseSummaries=new Set<string>();
export async function summarizeWeverseLive(id:string,onlyCharacterId?:string,force=false){

 const state=loadWeverseState(),live=state.lives.find(l=>l.id===id&&l.status==="ended");
 if(!live||live.official)return;
 const characters=loadCharacters(),community=state.communities.find(c=>c.id===live.communityId);
 const names=(id:string)=>community?.memberProfiles?.[id]?.displayName|| (id.startsWith("user:")?resolveUserIdentity(undefined,"weverse")?.name||"用户":characters.find(c=>c.id===id)?.name||"艺人");
 const ids=[...new Set([...(live.participantPresence?.length?live.participantPresence.map(p=>p.characterId):live.hostCharacterIds||[]),...(live.viewerPresence||[]).map(p=>p.characterId)])].filter(cid=>characters.some(c=>c.id===cid)&&(!onlyCharacterId||onlyCharacterId===cid));
 const errors:unknown[]=[];
 for(const cid of ids){
  const entries=buildWeverseLiveMemory(live,cid,community?.name||"Weverse",names,true);
  const groups=splitWeverseLiveMemory(entries);
  for(const group of groups){
   const cacheKey=weverseLiveSummaryKey(cid,group.shared),key=id+":"+cacheKey;
   const fingerprint=weverseLiveFingerprint(group.entries);
   const previous=loadWeverseState().lives.find(l=>l.id===id)?.memorySummaries;
   const cached=previous?.[cacheKey]||previous?.[cid];
   if((!force&&cached?.shared===group.shared&&cached.fingerprint===fingerprint&&cached.content.trim())||runningWeverseSummaries.has(key))continue;
   runningWeverseSummaries.add(key);
   try{
    const content=await summarizeLiveText("weverse","memory",group.entries.map(e=>e.content).join("\n"),Math.floor(3000/groups.length));
    const latest=loadWeverseState().lives.find(l=>l.id===id&&l.status==="ended");if(!latest)return;
    const current=buildWeverseLiveMemory(latest,cid,community?.name||"Weverse",names,true).filter(e=>Boolean(e.shared)===group.shared);
    if(weverseLiveFingerprint(current)!==fingerprint)continue;
    updateWeverseLive(id,{memorySummaries:{...latest.memorySummaries,[cacheKey]:{fingerprint,content,shared:group.shared,draftOnly:true,syncedContent:cached?.syncedContent??(cached&&!cached.draftOnly?cached.content:undefined),syncedFingerprint:cached?.syncedFingerprint??(cached&&!cached.draftOnly?cached.fingerprint:undefined)}}});
   }catch(e){errors.push(e);}finally{runningWeverseSummaries.delete(key);}
  }
 }
 if(errors.length)throw errors[0];
}
