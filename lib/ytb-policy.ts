import { loadCharacterWorldGroups } from "./character-world-storage";
import type { YtbChannel, YtbState, YtbStream } from "./ytb-storage";

/** Relationship is an interest signal, not a network interaction permission. */
export function ytbKnowEachOther(a: YtbChannel, b: YtbChannel): boolean {
  if (a.id === b.id) return true;
  if(a.ownerType==="group"||b.ownerType==="group"){
    const group=a.ownerType==="group"?a:b,other=group===a?b:a;
    if(other.ownerType==="group"||other.ownerType==="npc")return false;
    return (group.members||[]).some(m=>m.kind==="character"&&ytbKnowEachOther({...group,id:m.id,ownerType:"character",ownerId:m.personId},other));
  }
  if (a.ownerType === "npc" || b.ownerType === "npc") return false;
  const node = (c: YtbChannel) => c.ownerType === "user" ? `user:${c.ownerId}` : c.ownerId;
  const first = node(a), second = node(b);
  return loadCharacterWorldGroups().some(g => g.relations.some(r =>
    (r.fromCharacterId === first && r.toCharacterId === second) || (r.fromCharacterId === second && r.toCharacterId === first)));
}
/** Directional: revealing A to B never reveals B to A or to the public. */
export function ytbRecognizes(subject: YtbChannel | undefined, viewer: YtbChannel): boolean {
  if (!subject || subject.ownerType === "npc" || subject.ownerType === "group") return false;
  if (subject.id === viewer.id) return true;
  if (subject.disclosure === "full") return true;
  return Boolean(subject.disclosedAccounts?.includes(viewer.id) || subject.knownAccounts?.includes(viewer.id) || subject.mutualAccounts?.includes(viewer.id) || subject.disclosedTo?.includes(viewer.ownerId));
}
export function ytbCanVisit(host: YtbChannel, viewer: YtbChannel): boolean {
  return viewer.ownerType === "character" && host.id !== viewer.id;
}
export function ytbIdentityContext(state: YtbState, viewer: YtbChannel): string {
  return state.channels.filter(c => c.id !== viewer.id && c.ownerType !== "npc").map(c =>
    c.ownerType==="group" ? `${c.name} ${c.handle}：这是团体频道，公开成员舞台名：${(c.members||[]).map(m=>m.name).join("、")||"未公布"}；这不代表你知道每位成员的其他私人账号或未公开身份。` : ytbRecognizes(c, viewer)
      ? `${c.name} ${c.handle}：你知道该账号对应${c.ownerType === "user" ? "与你交互的用户" : "现实中角色"}${c.ownerType === "character" ? `（角色ID ${c.ownerId}）` : ""}。`
      : `${c.name} ${c.handle}：你不知道该账号的真实主人；只能称呼频道网名，不能关联现实身份、关系或私人往事。${c.identityResetAt?.[viewer.id]?"该对象的身份认知已被重置，旧记忆中的身份关联不再作为当前事实。":""}`).join("\n");
}
export function ytbEnterStream(stream: YtbStream, viewer: YtbChannel, state: YtbState, at = Date.now(), replay = false): YtbStream {
  const previous=stream.visits?.[viewer.id];
  if(previous&&!previous.leftAt&&!replay)return stream;
  if(previous?.replay&&replay)return stream;
  const identities = Object.fromEntries(state.channels.map(c => [c.id, ytbRecognizes(c, viewer)]));
  return { ...stream, watchedBy: [...new Set([...stream.watchedBy, viewer.id])],
    visits: { ...stream.visits, [viewer.id]: { enteredAt: at, replay, identities } },
    visitHistory:{...stream.visitHistory,[viewer.id]:[...(stream.visitHistory?.[viewer.id]||[]),...(previous?[previous]:[])]},
    leftBy:stream.leftBy.filter(id=>id!==viewer.id),
    ...(replay ? { watchedAt: { ...stream.watchedAt, [viewer.id]: at } } : {}) };
}
export function ytbReadMessages<T extends { senderId: string; readBy?: Record<string, boolean> }>(messages: T[], viewer: YtbChannel, state: YtbState): T[] {
  const eligible = new Set(messages.slice(-24));
  return messages.map(m => !eligible.has(m) ? m : ({ ...m, readBy: { ...m.readBy, [viewer.id]: m.readBy?.[viewer.id] ?? ytbRecognizes(state.channels.find(c => c.id === m.senderId), viewer) } }));
}

export function synchronizeYtbDisclosure(state: YtbState, channel: YtbChannel): YtbState {
 const old=state.channels.find(c=>c.id===channel.id);
 const legacy=(c:YtbChannel|undefined)=>[...(c?.knownAccounts||[]),...(c?.disclosedAccounts||[]),...(c?.mutualAccounts||[]),...(c?.disclosedTo||[]).flatMap(id=>[id.startsWith("character:")||id.startsWith("user:")?id:"character:"+id,...state.channels.filter(v=>v.ownerId===id).map(v=>v.id)])];
 const grants=[...new Set([...(channel.disclosedAccounts||[]),...(channel.disclosedTo||[]).flatMap(id=>["character:"+id,...state.channels.filter(v=>v.ownerId===id).map(v=>v.id)])])].filter(id=>id!==channel.id);
 const known=[...new Set([...legacy(old),...legacy(channel),...grants])].filter(id=>id!==channel.id&&!(channel.identityResetAt?.[id]&&channel.identityResetAt[id]>(old?.identityResetAt?.[id]||0)&&!grants.includes(id)));
 const next={...channel,disclosedTo:[],disclosedAccounts:grants,knownAccounts:known,mutualAccounts:[]};
 return {...state,channels:state.channels.map(c=>c.id===channel.id?next:(old?.mutualAccounts||[]).includes(c.id)?{...c,knownAccounts:[...new Set([...legacy(c),channel.id])],mutualAccounts:(c.mutualAccounts||[]).filter(id=>id!==channel.id)}:c)};
}
export function resetYtbIdentity(state:YtbState,subjectId:string,viewerId:string):YtbState {
 const subject=state.channels.find(c=>c.id===subjectId);
 const viewer=state.channels.find(c=>c.id===viewerId);
 if(!subject)return state;
 return {...state,channels:state.channels.map(c=>c.id===subjectId?{...c,knownAccounts:(c.knownAccounts||[]).filter(id=>id!==viewerId),disclosedAccounts:(c.disclosedAccounts||[]).filter(id=>id!==viewerId),disclosedTo:(c.disclosedTo||[]).filter(id=>id!==(viewer?.ownerId||viewerId.replace(/^(character|user):/,""))),mutualAccounts:(c.mutualAccounts||[]).filter(id=>id!==viewerId),identityResetAt:{...c.identityResetAt,[viewerId]:Date.now()}}:c)};
}
