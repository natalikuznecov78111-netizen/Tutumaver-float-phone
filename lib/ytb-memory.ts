import type { RawMemoryProjection } from './raw-memory-dialogue';
import {ytbVideoProjectionEntries} from './ytb-video-context';
import { loadCharacters } from "./character-storage";
import { resolveUserIdentity } from "./settings-storage";
import { loadYtbState, makeYtbChannel, type YtbState, type YtbMemorySummary, type YtbMessage } from "./ytb-storage";

export type YtbMemorySource = { kind: "stream" | "thread" | "group"; id: string; channelId: string; characterId?:string; fingerprint: string; text: string; at: number; cached?: YtbMemorySummary; shared?: boolean; cacheKey?: string };
export function ytbFingerprint(text: string): string {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return `${text.length}:${(hash >>> 0).toString(16)}`;
}
/** Sources use only witnessed content. Unknown accounts remain channel identities. */
export function ytbMemorySources(state: YtbState, characterId: string, userId?: string): YtbMemorySource[] {
  const account = state.channels.find(c => c.ownerType === "character" && c.ownerId === characterId);
  const real=loadCharacters().find(c=>c.id===characterId);
  const viewer=account||(real?makeYtbChannel(real.id,"character",real.name):undefined);
  if (!viewer) return [];
  const result: YtbMemorySource[] = [];
  const label = (id?: string, known = false, fallback = "网友") => {
    const c = state.channels.find(c => c.id === id);
    if (!c) return fallback;
    if (c.id === viewer.id) return `该角色（频道名${c.name}）`;
    return c.ownerType === "user" && known ? `用户（频道名${c.name}）` : `账号${c.name} ${c.handle}${known ? `（身份已知：${loadCharacters().find(p=>p.id===c.ownerId)?.name||c.name}）` : "（仅知网名，不得关联真人）"}`;
  };
  const add = (kind: YtbMemorySource["kind"], id: string, heading: string, rows: string[], at: number, cached?: YtbMemorySummary, shared = false, cacheKey = viewer.id) => {
    if (!rows.length) return;
    const text = `${heading}\n${rows.join("\n")}`;
    result.push({ kind, id, channelId: viewer.id, characterId, fingerprint: ytbFingerprint(text), text, at, cached, shared, cacheKey });
  };
  for(const live of state.streams){
   if(!live.saved||live.status!=="ended")continue;
   const own=live.channelId===viewer.id,visit=live.visits?.[viewer.id];
   const stage=(live.participants||[]).filter(p=>p.kind==="character"&&p.personId===characterId);
   const allViews=account?[...(live.visitHistory?.[viewer.id]||[]),...(visit?[visit]:[])]:[];
   const views=allViews.filter(v=>!v.replay);
   const end=live.endedAt||live.startedAt;
   const within=(at:number,from:number,to:number)=>at>=from&&(at<to||(to===end&&at===end))&&at<=end;
   const spans=[...(own?[{from:live.startedAt,to:end}]:[]),...stage.map(p=>({from:p.joinedAt,to:p.leftAt??end})),...views.map(v=>({from:v.enteredAt,to:v.leftAt??end}))];
   const seen=(at:number)=>spans.some(p=>within(at,p.from,p.to));
   // Use the knowledge captured at the interaction, never today's disclosure.
   const knownAt=(subject:string|undefined,at:number,snapshot?:Record<string,Record<string,boolean>>,readBy?:Record<string,boolean>)=>Boolean(subject&&(snapshot?.[viewer.id]?.[subject] ?? views.find(v=>within(at,v.enteredAt,v.leftAt??end))?.identities?.[subject] ?? (!allViews.some(v=>v.replay) ? readBy?.[viewer.id] : undefined)));
   const replay=allViews.filter(v=>v.replay).sort((a,b)=>b.enteredAt-a.enteredAt)[0];
   if(replay){const rows=["后来观看了已保存的直播回放，不是在直播现场。",...live.lines.filter(l=>l.at<=end&&!seen(l.at)).map(l=>`${l.speakerName||label(l.speakerId||live.channelId,Boolean(replay.identities?.[l.speakerId||live.channelId]))}：${l.original}`)];add("stream",live.id,`直播《${live.title}》回放观看`,rows,replay.enteredAt,live.memorySummaries?.[`${viewer.id}:replay`],false,`${viewer.id}:replay`);}
   if(!own&&!views.length&&!stage.length)continue;
   const lines=live.lines.filter(l=>seen(l.at));
   const time=(at:number)=>new Date(at).toLocaleTimeString("zh-CN",{hour:"2-digit",minute:"2-digit"});
   const presence:string[]=[];
   if(own)presence.push(`自己于 ${time(live.startedAt)} 开播，${time(end)} 下播。`);
   for(const p of stage)presence.push(`${time(p.joinedAt)} ${p.joinedAt===live.startedAt?"从开场参与":"中途上台"}；${time(p.leftAt??end)} ${(p.leftAt??end)<end?"离开舞台":"下播"}。`);
   for(const v of views)if(!own)presence.push(`${time(v.enteredAt)} 进入观众席；${time(v.leftAt??end)} ${(v.leftAt??end)<end?"离开直播间":"直播结束"}。`);
   const changes:{at:number;text:string}[]=[];
   for(const p of live.participants||[]){
    if(p.kind==="character"&&p.personId===characterId)continue;
    if(p.joinedAt>live.startedAt&&seen(p.joinedAt))changes.push({at:p.joinedAt,text:`${time(p.joinedAt)} ${p.name}加入舞台。`});
    if(p.leftAt!==undefined&&p.leftAt<end&&seen(p.leftAt))changes.push({at:p.leftAt,text:`${time(p.leftAt)} ${p.name}离开舞台。`});
   }
   presence.push(...changes.sort((a,b)=>a.at-b.at).map(x=>x.text));
   const comments=live.comments.filter(c=>seen(c.at)&&!c.entryNotice);
   const important=(c:typeof comments[number])=>!!c.tip||c.channelId===viewer.id||state.channels.some(ch=>ch.id===c.channelId&&ch.ownerType==="user")||lines.some(l=>l.replyTo?.includes(c.id));
   const ordinary=comments.filter(c=>!important(c)).sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id));
   const count=Math.min(5,ordinary.length);
   const sampledIds=new Set(Array.from({length:count},(_,i)=>ordinary[Math.floor((i+.5)*ordinary.length/count)].id));
   const selectedComments=comments.filter(c=>important(c)||sampledIds.has(c.id)).sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id));
   if(live.groupRoster||stage.length){
     const personal:string[]=[...presence],shared:string[]=[];
     const onStage=(at:number)=>stage.some(p=>within(at,p.joinedAt,p.leftAt??end));

     for(const l of lines){
       const member=live.participants?.find(p=>p.id===l.speakerId&&within(l.at,p.joinedAt,p.leftAt??end));
       const speaker=member?.personId===characterId?"自己":l.speakerName||member?.name||state.channels.find(c=>c.id===l.speakerId)?.name||"主播";
       const co=onStage(l.at)&&Boolean(member&&member.kind==="character"&&member.personId!==characterId);
       (co?shared:personal).push(`${speaker}${l.kind==="action"?"做了":"说"}：${l.original}`);
     }
     for(const c of selectedComments)personal.push(`观众 ${label(c.channelId,knownAt(c.channelId,c.at,c.identitySnapshot,c.readBy),c.name)}：${c.original}${c.tip?`（SC ${c.tip.amount} ${c.tip.currency}）`:""}`);
     if(stage.length){for(const e of (state.earnings||[]).filter(e=>e.streamId===live.id)){for(const a of e.allocations||[])if(a.kind==="character"&&a.personId===characterId)personal.push(`本场${e.kind==="tip"?"打赏":"商务"}本人分成 ${a.amount} ${e.currency}`);}}
     if(!personal.length&&!shared.length)personal.push("实际参与或观看过这场直播，没有可用正文。");
     const heading=`直播《${live.title}》实际经历，不得推断未公开身份`;
     add("stream",live.id,heading+"【共同互动】",shared,end,live.memorySummaries?.[`${viewer.id}:shared`],true,`${viewer.id}:shared`);
     add("stream",live.id,heading+"【个人经历】",personal,end,live.memorySummaries?.[`${viewer.id}:personal`],false,`${viewer.id}:personal`);
     continue;
   }
   const personal:string[]=[...presence],shared:string[]=[];const used=new Set<string>();
   for(const c of selectedComments){
    const responses=lines.filter(l=>l.replyTo?.includes(c.id));
    const involved=c.channelId===viewer.id||responses.some(l=>(l.speakerId||live.channelId)===viewer.id);
    const noticed=sampledIds.has(c.id);
    const other=c.channelId===viewer.id?live.channelId:c.channelId;
    const snap=responses[0]?.identitySnapshot||c.identitySnapshot;
    const mutual=Boolean(other && state.channels.some(ch => ch.id === other && ch.ownerType === "character" && ch.ownerId !== characterId));
    const rows=[`${noticed?"留意到的评论（未互动）":"评论互动"}：${label(c.channelId,knownAt(c.channelId,c.at,snap,c.readBy),c.name)}：${c.original}${c.tip?`（SC ${c.tip.amount} ${c.tip.currency}）`:""}`,...responses.map(l=>`${label(l.speakerId||live.channelId,knownAt(l.speakerId||live.channelId,l.at,l.identitySnapshot||snap))}回复：${l.original}`)];
    (involved&&responses.length&&mutual?shared:personal).push(...rows);responses.forEach(l=>used.add(l.id));
   }
   for(let i=0;i<lines.length;i++){
    const l=lines[i],speaker=l.speakerId||live.channelId;
    if(l.kind!=="speech"||speaker===live.channelId||!(own||speaker===viewer.id))continue;
    if(!live.calls.some(c=>c.channelId===speaker&&c.at<=l.at))continue;
    const other=own?speaker:live.channelId,snap=l.identitySnapshot;
    const mutual=state.channels.some(ch => ch.id === other && ch.ownerType === "character" && ch.ownerId !== characterId);
    const dest=mutual?shared:personal;
    if(!used.has(l.id)){dest.push(`连线发言：${label(speaker,knownAt(speaker,l.at,snap))}：${l.original}`);used.add(l.id);}
    const reply=lines[i+1];if(reply&&reply.kind==="speech"&&(reply.speakerId||live.channelId)===live.channelId&&!used.has(reply.id)){dest.push(`主播回应：${reply.original}`);used.add(reply.id);}
   }
   // Everything actually heard in the attendance window, including host monologues/actions.
   for (const l of lines) {
     if (used.has(l.id)) continue;
     const speaker = l.speakerId || live.channelId;
     const known = knownAt(speaker,l.at,l.identitySnapshot);
     const otherCharacter = state.channels.some(ch => ch.id === speaker && ch.ownerType === "character" && ch.ownerId !== characterId);
     const dest = own && otherCharacter ? shared : personal;
     dest.push(`${label(speaker, known)}${l.kind === "action" ? "做了" : "说"}：${l.original}`);
     used.add(l.id);
   }
   if (!personal.length && !shared.length) personal.push(own ? "你开播并已结束、保存了这场直播。没有可用逐字稿，不要编造内容。" : "你曾进入这场直播，现已结束。没有可用片段，不要编造内容。");
   if(own){for(const e of (state.earnings||[]).filter(e=>e.streamId===live.id))personal.push(`本场${e.kind==="tip"?"打赏":"商务"}结算 ${e.amount} ${e.currency}`);}
   const heading=`直播《${live.title}》实际留意或参与的片段`;const at=end;
   add("stream",live.id,heading+"【共同互动】",shared,at,live.memorySummaries?.[`${viewer.id}:shared`],true,`${viewer.id}:shared`);
   add("stream",live.id,heading+"【个人互动与评论印象】",personal,at,live.memorySummaries?.[`${viewer.id}:personal`],false,`${viewer.id}:personal`);
  }
  const conversationSources=(kind:"thread"|"group", item:{id:string;messages:YtbMessage[];memorySummaries?:Record<string,YtbMemorySummary>})=>{
    const shared:string[]=[],personal:string[]=[];
    const used=new Set<string>();
    for(let i=0;i<item.messages.length;i++){
      const m=item.messages[i];if(m.senderId!==viewer.id)continue;
      const prior=item.messages.slice(0,i).filter(p=>p.senderId!==viewer.id&&(m.replyTo?.includes(p.id)||m.quote?.id===p.id)).at(-1)||item.messages.slice(0,i).filter(p=>p.senderId!==viewer.id).at(-1);
      if(!prior)continue;
      const snap=m.identitySnapshot,mutual=state.channels.some(ch => ch.id === prior.senderId && ch.ownerType === "character" && ch.ownerId !== characterId);
      const row=`${label(prior.senderId,Boolean(snap?.[viewer.id]?.[prior.senderId]),prior.name)}：${prior.original}；角色回复：${m.original}`;
      (mutual?shared:personal).push(row);used.add(prior.id);used.add(m.id);
    }
    for(const m of item.messages.filter(m=>!used.has(m.id))) {
      const otherCharacter = state.channels.some(ch => ch.id === m.senderId && ch.ownerType === "character" && ch.ownerId !== characterId);
      (otherCharacter ? shared : personal).push(m.senderId === viewer.id ? `角色自己发言：${m.original}` : `收到${label(m.senderId,Boolean(m.identitySnapshot?.[viewer.id]?.[m.senderId]),m.name)}的消息（尚无回复）：${m.original}`);
    }
    const at=item.messages.at(-1)?.at||0;
    add(kind,item.id,"Youtube 共同互动",shared,at,item.memorySummaries?.[`${viewer.id}:shared`],true,`${viewer.id}:shared`);
    add(kind,item.id,"Youtube 个人互动；未知身份仅按网友记忆",personal,at,item.memorySummaries?.[`${viewer.id}:personal`],false,`${viewer.id}:personal`);
  };
  if(!account)return result;
  for(const t of state.threads)if(t.peerChannelId===viewer.id&&(!userId||t.userChannelId===`user:${userId}`))conversationSources("thread",t);
  for(const g of state.groups)if(g.channelId===viewer.id&&(!userId||g.userChannelId===`user:${userId}`))conversationSources("group",g);
  return result;
}
/** Saved live recordings enter character memory only through a current summary. */
export function projectYtbMemory(state: YtbState, characterId: string, userId?: string):RawMemoryProjection[] {
  const result:RawMemoryProjection[]=ytbMemorySources(state,characterId,userId).filter(s=>s.kind==="stream").flatMap(source=>{
    const cached=source.cached;
    const summary=cached?.draftOnly?(cached.syncedContent?.trim()||""):(cached?.content.trim()||"");
    return summary?[{shared:source.shared,sourceKeys:[`ytb:${source.id}`],id:`youtube:replay:${source.id}:${source.cacheKey||source.channelId}`,timestamp:new Date(source.at).toISOString(),content:summary}]:[];
  });
  const viewer=state.channels.find(c=>c.ownerType==="character"&&c.ownerId===characterId);if(!viewer)return result;
  for(const [kind,items] of [["dm",state.threads],["group",state.groups]] as const){
    for(const item of items){
      const owner="peerChannelId" in item?item.peerChannelId:item.channelId;
      if(owner!==viewer.id||(userId&&item.userChannelId!==`user:${userId}`))continue;
      for(const m of item.messages){
        if(!Number.isFinite(m.at)||!m.original?.trim())continue;
        const c=state.channels.find(x=>x.id===m.senderId);
        const own=m.senderId===viewer.id,known=Boolean(m.identitySnapshot?.[viewer.id]?.[m.senderId]);
        const sender=own?viewer.name:known&&c?.ownerType==="user"?`用户（频道名 ${c.name}）`:`${c?.name||m.name||"网友"}（${known?"已知账号":"仅知网名，不得关联真人"}）`;
        const isUser=m.senderId===item.userChannelId;
        const original=m.original,translated=m.translated||undefined;
        result.push({id:`youtube:${kind}:${item.id}:${m.id}:${viewer.id}`,timestamp:new Date(m.at).toISOString(),sourceKeys:[`ytb:${item.id}`,`ytb:dm:${item.id}:${m.id}`,...(m.videoId?[`ytb:video:${m.videoId}`]:[])],shared:false,dialogue:{sender,isUser,original,translated},memoryStream:`ytb:${kind}:${item.id}`,memorySide:isUser?"user":"assistant",content:`[YouTube ${kind==="dm"?"私信":"社群"}] ${sender}：${original}${translated?`（译：${translated}）`:""}`});
      }
    }
  }
  return result;
}
export function loadYtbProjectionEntries(characterId: string, afterTimestamp?: string):RawMemoryProjection[] {
  return [...projectYtbMemory(loadYtbState(), characterId, resolveUserIdentity(characterId, "ytb")?.id),...ytbVideoProjectionEntries(characterId)].filter(e => !afterTimestamp || e.timestamp > afterTimestamp);
}

