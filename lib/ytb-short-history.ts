import {loadYtbState,type YtbChannel} from './ytb-storage';
import {loadCharacters} from './character-storage';
import {loadOwnerCalendarPlans} from './calendar-storage';
import {loadNativeTimeline,filterTimelineByAllowedSources} from './short-term-assembler';
import {loadMemoryEntries,loadMemoryConfig} from './memory-storage';
import {worldlineEventsForCharacter} from './worldline-storage';

export type ShortHistoryPlan={slot:number;channelId?:string;publishedAt:number;calendarItemId?:string;author?:Record<string,unknown>};
export function shortRoleChannels(){return loadYtbState().channels.filter(c=>c.ownerType!=='user'&&c.subscribed);}
export function pastShortDate(now:number,random:()=>number=Math.random){const d=new Date(now);d.setDate(d.getDate()-1-Math.floor(random()*30));d.setHours(18,0,0,0);return d.getTime();}
function dayStamp(date:string){return Date.parse(date+'T18:00:00');}
/** Local reads only: the batch generator is the sole model call. */
export async function prepareShortHistory(channelIds:string[],count:number,now=Date.now(),random:()=>number=Math.random):Promise<ShortHistoryPlan[]>{
 const allowed=shortRoleChannels(),selected=[...new Set(channelIds)].map(id=>allowed.find(c=>c.id===id)).filter((x):x is YtbChannel=>!!x);
 for(let i=selected.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[selected[i],selected[j]]=[selected[j],selected[i]];}
 const today=new Date(now);today.setHours(0,0,0,0);const config=loadMemoryConfig();
 return Promise.all(Array.from({length:count},async(_,slot)=>{
  const channel=selected[slot];if(!channel)return {slot,publishedAt:pastShortDate(now,random)};
  const people=loadCharacters();const ownerIds=channel.ownerType==='character'?[channel.ownerId]:channel.ownerType==='group'?(channel.members||[]).filter(m=>m.kind==='character').map(m=>m.personId):[];
  const persons=[...new Set(ownerIds)].flatMap(id=>{const p=people.find(c=>c.id===id);return p?[p]:[];});
  const past=persons.flatMap(person=>loadOwnerCalendarPlans('character',person.id).flatMap(p=>p.items).map(i=>({...i,activityOwnerId:person.id}))).filter(i=>Number.isFinite(dayStamp(i.date))&&dayStamp(i.date)<today.getTime()&&dayStamp(i.date)>=now-180*86400000).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,30);
  const anchor=past.length?past[Math.floor(random()*past.length)]:undefined;
  const publishedAt=anchor?dayStamp(anchor.date):pastShortDate(now,random);
  // Work is uploaded after the selected activity, still on its historical day.
  const eventEnd=anchor&&/^\d{2}:\d{2}$/.test(anchor.endTime||'')?Date.parse(anchor.date+'T'+anchor.endTime+':00')+30*60000:publishedAt;
  const endOfDay=new Date(publishedAt);endOfDay.setHours(23,59,0,0);
  const at=Math.min(endOfDay.getTime(),Math.max(publishedAt,eventEnd));
  const cutoff=Number.isFinite(at)?at:publishedAt;
  const references=await Promise.all(persons.map(async person=>{
  const recent=filterTimelineByAllowedSources(loadNativeTimeline(person.id),config.shortTermAllowedSources).filter(e=>Date.parse(e.timestamp)<=cutoff&&Date.parse(e.timestamp)>=cutoff-21*86400000).slice(-12).map(e=>({at:e.timestamp,text:e.content.slice(0,450)}));
  const memory=(await loadMemoryEntries(person.id).catch(()=>[])).filter(m=>m.type==='long_term'&&Date.parse(String(m.metadata?.occurredTo||m.createdAt))<=cutoff).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)).slice(-6).map(m=>({at:String(m.metadata?.occurredTo||m.createdAt),text:m.content.slice(0,600)}));
  const events=worldlineEventsForCharacter(person.id).filter(x=>x.event.visibility==='public'&&Date.parse(x.event.endsAt||x.event.occurredAt)<=cutoff).slice(-8).map(x=>({at:x.event.occurredAt,title:x.event.title,detail:x.event.detail.slice(0,600)}));
  return {personId:person.id,persona:(person.persona||'').slice(0,5000),personality:person.personality?.slice(0,2000),nativeLanguage:person.nativeLanguage,communicationLanguage:person.communicationLanguage,recent,memory,publicEvents:events};
  }));
  return {slot,channelId:channel.id,publishedAt:cutoff,calendarItemId:anchor?.id,author:{channelId:channel.id,handle:channel.handle,name:channel.name,channelStyle:channel.style,publicInfo:channel.disclosure!=='none'?channel.publicInfo:'',disclosure:channel.disclosure,...(channel.ownerType==='character'&&references[0]?references[0]:{persona:channel.style,recent:[],memory:[],publicEvents:[]}),members:channel.ownerType==='group'?(channel.members||[]).map(m=>({memberId:m.id,name:m.name,kind:m.kind,persona:m.persona||m.style,publicInfo:m.disclosure!=='none'?m.publicInfo:'',privateReference:references.find(p=>p.personId===m.personId)})):undefined,activity:anchor?{date:anchor.date,ownerPersonId:anchor.activityOwnerId,title:anchor.title,description:anchor.contentDescription,location:anchor.location,visibility:anchor.visibility}:undefined,description:channel.description,referenceBoundary:'每位成员的私有参考只用于本人；单人成行的日程不代表其他团员在场；陌生频道只依频道资料，不读取其他角色记忆。'}};
 }));
}
