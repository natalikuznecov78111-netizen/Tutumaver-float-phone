import {commentTotal} from './ytb-engagement';
import {contentQuantity,quantityTarget,quantityPrompt} from './content-quantity';
import {revokeMemorySources} from './memory-event-meta';
import {updateVideos} from './ytb-video-storage';
import type {ShortHistoryPlan} from './ytb-short-history';
import {contentPrompt} from  './content-prompt-settings';
import {kvGet,kvSet,registerKvMigration} from './kv-db';
import {ytbId,YTB_STRANGER_AVATAR,loadYtbState} from './ytb-storage';
import {contentLanguageRule} from './content-language';
import {generateYtb} from './ytb-engine';
import type {VideoComment} from './ytb-video-storage';
const KEY='ai_phone_ytb_shorts_v1';registerKvMigration(KEY);
const FAVORITES='ai_phone_ytb_favorites_v1';registerKvMigration(FAVORITES);
export const SHORTS_UPDATED='ytb-shorts-updated';
export type YtbShort={channelId?:string;subscribers?:number;publishedAt?:number;calendarItemId?:string;viral?:boolean;id:string;creator:string;avatar:string;description:string;descriptionZh:string;content:string;contentZh:string;tags:string;likes:number;liked:boolean;comments:VideoComment[];commentCount?:number;commentsInitialized?:boolean};
const seeds:YtbShort[]=[{id:'builtin:cat',creator:'@nightcat',description:'오늘도 집사는 출근 실패',descriptionZh:'铲屎官今天也没能顺利出门',content:'현관 앞. 고양이가 신발 한 짝을 끌어안고 눈을 감는다. 사람이 조심히 빼내려 하자 나머지 한 짝에도 앞발을 올린다. 화면 밖에서 깊은 한숨.',contentZh:'玄关。猫抱着一只鞋闭上眼。人试着抽走鞋，它又把爪子搭上另一只。镜头外传来一声长叹。',tags:'#고양이 #일상',likes:1280},{id:'builtin:rent',creator:'@roomcheck',description:'駅徒歩5分（走れば）',descriptionZh:'距车站步行五分钟（跑着的话）',content:'内見動画。玄関から一歩でキッチン、もう一歩でベッド。カメラが窓に寄ると、目の前は隣の壁。「日当たり良好」の字幕だけが妙に明るい。',contentZh:'看房视频。玄关迈一步是厨房，再一步就是床。镜头靠近窗，正对隔壁墙。“采光良好”几个字幕亮得格外突兀。',tags:'#内見 #一人暮らし',likes:870},{id:'builtin:trip',creator:'@weekend',description:'只想拍个安静的旅行片段',descriptionZh:'',content:'海边，机位架好。风吹过棕榈树，画面慢慢移向日落。下一秒一只海鸥横穿镜头，把桌上的薯条叼走。拍摄者追了两步，又回来拿相机。',contentZh:'',tags:'#旅行 #意外收获',likes:615}].map(x=>({...x,avatar:YTB_STRANGER_AVATAR,liked:false,comments:[]}));
const bundledComments:Record<string,Array<[string,string,string]>>={"builtin:cat": [["퇴근희망", "고양이가 연차 승인 안 해줌", "猫不批假，谁也别想出门"], ["냥집사", "저 신발 이제 고양이 거임", "那只鞋现在归猫了"], ["월요일싫어", "회사에 이 영상 보내면 됨?", "把这视频发公司能请假吗"], ["집순이", "한숨이 너무 현실적이야ㅋㅋ", "那声叹气太真实了ㅋㅋ"], ["모닝커피", "반대쪽까지 막는 거 봐", "还知道把另一只也堵上"]], "builtin:rent": [["帰りたい", "駅まで5分、駅からは登山", "到站五分钟，回家算登山"], ["物件探し中", "日当たり良好なの字幕だけで草", "采光好的只有字幕，笑死"], ["ねむい", "一歩で全部届くのは便利", "迈一步什么都够得到倒挺方便"], ["隣の壁", "窓越しにどうも", "隔着窗户跟大家打个招呼"], ["引越し貧乏", "撮ってる人どこに立ってんの", "拍摄的人到底站在哪儿"]], "builtin:trip": [["薯条失踪案", "海鸥：谢谢款待", ""], ["周末出逃", "还知道回来拿相机，职业素养有的", ""], ["不想早起", "拍到日落× 拍到案发现场√", ""], ["海边常住民", "吃的别放桌上，真的", ""], ["一颗土豆", "这个转场有点费薯条", ""]]};
/** Old bilingual scenes already have a Chinese side; migrate locally without an API call. */
export function normalizeShort(item:YtbShort):YtbShort{
 const comments=Array.isArray(item.comments)?item.comments:[];
 const defaults=!item.commentsInitialized&&!comments.length?bundledComments[item.id]:undefined;
 return {...item,commentCount:commentTotal({...item,comments}),content:/[\u3400-\u9fff]/.test(item.contentZh||'')?item.contentZh:item.content,contentZh:'',comments:defaults?defaults.map(([name,original,translated],i)=>({id:`${item.id}:comment:${i}`,name,original,translated,avatar:YTB_STRANGER_AVATAR,at:0})):comments,...(defaults?{commentsInitialized:true}:{})};
}
export function loadShorts():YtbShort[]{try{const v=JSON.parse(kvGet(KEY)||'null');return (Array.isArray(v)?v:seeds).filter(x=>x&&typeof x.id==='string').map(normalizeShort);}catch{return seeds.map(normalizeShort);}}
export function saveShorts(items:YtbShort[]){kvSet(KEY,JSON.stringify(items.map(normalizeShort)));window.dispatchEvent(new Event(SHORTS_UPDATED));}
export function patchShort(id:string,patch:Partial<YtbShort>){saveShorts(loadShorts().map(x=>x.id===id?{...x,...patch,id:x.id}:x));}
export function deleteShort(id:string){revokeMemorySources([`ytb:video:${id}`]);updateVideos(s=>({...s,receipts:s.receipts.filter(x=>x.videoId!==id)}));let favorites:Favorites;try{favorites=JSON.parse(kvGet(FAVORITES)||'{}');if(!favorites||typeof favorites!=='object'||Array.isArray(favorites))favorites={};}catch{favorites={};}for(const key of Object.keys(favorites)){const f=favorites[key];if(f&&Array.isArray(f.shorts))favorites[key]={...f,shorts:f.shorts.filter(x=>x!==id)};}kvSet(FAVORITES,JSON.stringify(favorites));saveShorts(loadShorts().filter(x=>x.id!==id));}
type Favorites=Record<string,{videos:string[];shorts:string[]}>;
export function favoritesFor(userId:string){try{return (JSON.parse(kvGet(FAVORITES)||'{}') as Favorites)[userId]||{videos:[],shorts:[]};}catch{return {videos:[],shorts:[]};}}
export function toggleFavorite(userId:string,kind:'videos'|'shorts',id:string){let all:Favorites;try{all=JSON.parse(kvGet(FAVORITES)||'{}');}catch{all={};}const f=favoritesFor(userId),has=f[kind].includes(id);all[userId]={...f,[kind]:has?f[kind].filter(x=>x!==id):[id,...f[kind]]};kvSet(FAVORITES,JSON.stringify(all));window.dispatchEvent(new Event(SHORTS_UPDATED));}
const str=(v:unknown,max=6000)=>typeof v==='string'?v.trim().slice(0,max):'';
export async function generateShorts(topic='',selectedChannelIds:string[]=[]){
 const now=Date.now(),range=contentQuantity('yShorts'),count=quantityTarget(range),initialRange=contentQuantity('yShortInitial'),initialCount=initialRange.min;
 const selected=[...new Set(selectedChannelIds)].filter(id=>loadYtbState().channels.some(c=>c.id===id&&c.ownerType!=='user'&&c.subscribed));
 if(selectedChannelIds.length&&!selected.length)throw Error('所选频道已取消订阅，请重新选择');
 const past=()=>{const d=new Date(now);d.setDate(d.getDate()-1-Math.floor(Math.random()*30));d.setHours(18,0,0,0);return d.getTime();};
 const plans:ShortHistoryPlan[]=selected.length?await (await import('./ytb-short-history')).prepareShortHistory(selected,count,now):Array.from({length:count},(_,slot)=>({slot,publishedAt:past()}));
 const actors=plans.flatMap(p=>{const c=loadYtbState().channels.find(c=>c.id===p.channelId);return c?.ownerType==='character'?[c]:c?.ownerType==='group'?(c.members||[]).filter(m=>m.kind==='character').map(m=>({id:m.id,ownerId:m.personId,name:m.name,handle:''})):[];});
 const actorAliases:Record<string,string[]>={};for(const actor of actors)actorAliases[actor.ownerId]=[...new Set([...(actorAliases[actor.ownerId]||[]),actor.id,actor.name,actor.handle].filter(Boolean))];
 const existing=loadShorts(),contentKeys=new Set(existing.map(x=>x.content.normalize('NFKC').trim()));
 const out=await generateYtb(null,contentLanguageRule('ytb')+`（语言只约束简介和评论；视频画面描述 content 始终用中文。）
生成${count}条模拟短视频，严格对应 plans 的 slot。可以搞笑、旅行、生活、动物、广告、游戏、舞台等。没有独立标题。每条自带${quantityPrompt(initialRange)}条自然观众评论，原文按当地语言，外语带中文 translated。
每个 slot 有指定的历史 publishedAt，不得改成刷新时间，不得编造晚于该作品日期才发生的事。channelId 已指定时必须以该指定频道创作（角色、团体或已订阅的陌生频道），参考本人在截止日期前的资料；有 activity 时围绕该日活动自然拍摄。不是复述日历或聊天，不把私密记忆、关系、未披露身份公开；其他作者和评论者都不知道这些私密资料。没有作者的 slot 才生成陌生频道，禁止冒充未选中的已引入角色。
画面描述使用简体中文，包括动作和声音；简介按作者的语言，外语同时带中文 descriptionZh。不要生成视频文件或封面。初始评论模拟刚发布附近的讨论，只知这条公开画面，不知道之后的事件、用户现在的聊天或其他 slot 的私人资料。
返回 {"shorts":[{"slot":0,"creator":"@账号","description":"简介","descriptionZh":"中文译文","content":"中文画面与声音","tags":"#标签","subscribers":1000,"comments":[{"name":"网友","original":"评论","translated":"中文"}]}]}。`,`${contentPrompt('ytb.shorts.generate')}${contentPrompt('ytb.shorts.comments')}\n本批主题：${topic.trim()||'随机'}。作者私人参考只对本人有效，不能用于路人评论。${JSON.stringify({plans,existing:existing.filter(x=>!!x.publishedAt&&x.publishedAt<=Math.min(...plans.map(p=>p.publishedAt))).slice(0,20).map(x=>({channelId:x.channelId,description:x.description,content:x.content.slice(0,200)}))})}`,{publicOnly:true,selfContained:true,referenceDate:Math.max(...plans.map(p=>p.publishedAt)),...(actors.length?{}:{})});
 const seen=new Set<number>();
 const items=(Array.isArray(out.shorts)?out.shorts:[]).slice(0,range.max??undefined).flatMap((v:Record<string,unknown>,index:number)=>{
  if(!v||!isChineseShortContent(str(v.content))||contentKeys.has(str(v.content).normalize('NFKC').trim()))return [];
  const slot=Number.isSafeInteger(v.slot)?Number(v.slot):index;if(slot<0||seen.has(slot))return [];
  const plan=plans[slot]||(!selected.length&&range.max===null?{slot,publishedAt:past()}:undefined);if(!plan)return [];
  const channel=plan.channelId?loadYtbState().channels.find(c=>c.id===plan.channelId&&c.ownerType!=='user'&&c.subscribed&&selected.includes(c.id)):undefined;
  if(plan.channelId&&!channel)return [];
  const creator=channel?.handle||str(v.creator,100);if(!creator)return [];
  const known=channel||loadYtbState().channels.find(c=>c.handle.toLocaleLowerCase()===creator.toLocaleLowerCase());if(!channel&&known&&(known.ownerType!=='npc'||known.subscribed))return [];
  const subscribers=known?.subscribers??(Number.isFinite(Number(v.subscribers))?Math.max(0,Number(v.subscribers)):1000);
  if(!Number.isFinite(plan.publishedAt)||plan.publishedAt>=now)return [];seen.add(slot);contentKeys.add(str(v.content).normalize('NFKC').trim());
  return [{id:ytbId(),creator,avatar:channel?.avatar||YTB_STRANGER_AVATAR,description:str(v.description,1000),descriptionZh:str(v.descriptionZh,1000),content:str(v.content),contentZh:'',tags:str(v.tags,500),...shortEngagement(subscribers),subscribers,channelId:known?.id,publishedAt:plan.publishedAt,calendarItemId:plan.calendarItemId,liked:false,comments:parseShortComments(v.comments,new Set(),initialRange.max??Number.MAX_SAFE_INTEGER,plan.publishedAt),commentsInitialized:Array.isArray(v.comments)&&v.comments.some((c:any)=>c&&typeof c.original==='string'&&c.original.trim())}];
 });
 if(!items.length)throw Error(`本批0/${count}条有效，已有短视频保留`);
 saveShorts([...items,...loadShorts()]);const incomplete=items.filter(x=>x.comments.length<initialCount);
 return `本批保留 ${items.length}/${count} 条短视频${items.length<count?'，其余未成功，未补调':''}${incomplete.length?'；'+incomplete.length+' 条的首批评论不足'+initialCount+'条，已保留有效评论':''}`;
}
export function isChineseShortContent(content:string){return !!content.trim()&&/[\u3400-\u9fff]/.test(content);}
export function shortEngagement(subscribers:number,random:()=>number=Math.random){const fans=Math.min(1e9,Math.max(0,Number.isFinite(subscribers)?subscribers:0));const viral=random()<.04;const reach=viral?Math.max(3000,fans*(5+random()*35)):Math.max(12,fans*(.05+random()*.85));return {likes:Math.round(reach*(.02+random()*.15)),viral};}
export type ShortDraft={description:string;descriptionZh:string;content:string;tags:string;language:string;baseline?:{original:string[];chinese:string[]}};
const DRAFTS='ai_phone_ytb_short_drafts_v1';registerKvMigration(DRAFTS);
function shortDrafts():Record<string,ShortDraft>{try{return JSON.parse(kvGet(DRAFTS)||'{}');}catch{return {};}}
export function loadShortDraft(userId:string):ShortDraft{return shortDrafts()[userId]||{description:'',descriptionZh:'',content:'',tags:'',language:'none'};}
export function saveShortDraft(userId:string,draft:ShortDraft){kvSet(DRAFTS,JSON.stringify({...shortDrafts(),[userId]:draft}));}
export function publishShort(userId:string,draft:ShortDraft,random:()=>number=Math.random){const channel=loadYtbState().channels.find(c=>c.id===userId&&c.ownerType==='user');if(!channel)throw Error('请先创建自己的频道');if(!isChineseShortContent(draft.content))throw Error('请用中文填写视频画面描述');const item:YtbShort={id:ytbId(),channelId:channel.id,creator:channel.handle||channel.name,avatar:channel.avatar||YTB_STRANGER_AVATAR,description:str(draft.description,1000),descriptionZh:str(draft.descriptionZh,1000),content:str(draft.content),contentZh:'',tags:str(draft.tags,500),subscribers:channel.subscribers,...shortEngagement(channel.subscribers,random),liked:false,comments:[],publishedAt:Date.now()};saveShorts([item,...loadShorts()]);const drafts=shortDrafts();delete drafts[userId];kvSet(DRAFTS,JSON.stringify(drafts));return item;}
export function addShortUserComment(shortId:string,userId:string,text:string,replyTo?:string){const short=loadShorts().find(x=>x.id===shortId),channel=loadYtbState().channels.find(c=>c.id===userId&&c.ownerType==='user');if(!short||!channel)throw Error('短视频或当前账号已不存在');if(!text.trim())throw Error('请先填写评论');const comment:VideoComment={id:ytbId(),name:channel.handle||channel.name,avatar:channel.avatar||YTB_STRANGER_AVATAR,original:str(text,1500),translated:'',at:Date.now(),authorId:userId,...(replyTo&&short.comments.some(c=>c.id===replyTo)?{replyTo}:{})};patchShort(shortId,{comments:[...short.comments,comment],commentCount:commentTotal(short)+1});return comment;}
export async function translateShortCaption(draft:ShortDraft){
 const chinese=(draft.descriptionZh||draft.description).trim();
 if(!draft.language||draft.language==='none')return {...draft,description:chinese,descriptionZh:'',baseline:undefined};
 if(!chinese)throw Error('请先填写中文简介');
 const {translateVideoTexts}=await import('./ytb-video-engine');
 const language=({ko:'韩语',ja:'日语',en:'英语'} as Record<string,string>)[draft.language]||draft.language;
 const [original]=await translateVideoTexts([chinese],language);
 return {...draft,description:original,descriptionZh:chinese,baseline:{original:['',original,''],chinese:['',chinese,'']}};
}
function parseShortComments(value:unknown,ids=new Set<string>(),limit=5,at=Date.now(),author?:{id:string;name:string;avatar:string}):VideoComment[]{return (Array.isArray(value)?value:[]).flatMap((v:Record<string,unknown>,i:number)=>v&&str(v.original)?[{id:ytbId(),name:author&&v.authorId===author.id?author.name:str(v.name,60)||'观众',avatar:author&&v.authorId===author.id?author.avatar||YTB_STRANGER_AVATAR:YTB_STRANGER_AVATAR,...(author&&v.authorId===author.id?{authorId:author.id}:{}),original:str(v.original,1500),translated:str(v.translated,1500),at:Math.min(Date.now(),at+(i+1)*60000),...(ids.has(str(v.replyTo))?{replyTo:str(v.replyTo)}:{})}]:[]).slice(0,limit);}

export async function generateShortComments(item:YtbShort,options:{initial?:boolean}={}){
 const range=contentQuantity(options.initial?'yShortInitial':'yShortMore');
 const latest=loadShorts().find(x=>x.id===item.id);if(!latest)throw Error('这条短视频已不存在');const count=quantityTarget(range);
 const author=loadYtbState().channels.find(c=>c.id===latest.channelId&&c.ownerType!=='user');
 const answered=new Set(latest.comments.filter(c=>!c.authorId&&c.replyTo).map(c=>c.replyTo));const pendingUserCommentIds=latest.comments.filter(c=>c.authorId&&!answered.has(c.id)).map(c=>c.id);
 const out=await generateYtb(null,contentLanguageRule('ytb')+'\n'+`生成${count}条自然观众评论。只根据给定视频和实际已有评论；可以接话、补充、反驳或回复已有用户/网友评论，不全都是独立顶层短评，也不强制每条都回复。优先关注 pendingUserCommentIds 中尚未被回应的用户评论，依据语境自然接话；已有追评不要反复复述，不要求所有网友同一态度。replyTo 只填实际回复的已有评论ID，不回复则空。可由公开原作者参与，authorId 只填给定的非User原作者频道ID，否则留空。不得冒充用户或替用户回答，不编造用户尚未发出的评论。初始评论以视频发布时间附近为准，不知道之后的事；手动刷新可按当前时间追评。原文按平台语言和视频简介语境，外语补中文，情绪和关注点多样。返回 {"comments":[{"name":"账号","original":"原文","translated":"中文","replyTo":"可空的已有评论ID","authorId":"原作者频道ID或空"}]}。`,contentPrompt('ytb.shorts.comments')+JSON.stringify({author:author?{id:author.id,name:author.name}:null,creator:latest.creator,description:latest.description,descriptionZh:latest.descriptionZh,content:latest.content,tags:latest.tags,publishedAt:latest.publishedAt,commentTime:options.initial?latest.publishedAt:Date.now(),pendingUserCommentIds,comments:latest.comments.slice(-40)}),{publicOnly:true,selfContained:true,...(options.initial&&latest.publishedAt?{referenceDate:latest.publishedAt}: {})});
 const ids=new Set(latest.comments.map(c=>c.id));
 const comments=parseShortComments(out.comments,ids,range.max??Number.MAX_SAFE_INTEGER,options.initial?latest.publishedAt||Date.now():Date.now(),author);
 if(!comments.length)throw Error('本批没有有效评论，已保留原有评论');
 const current=loadShorts().find(x=>x.id===item.id);if(!current)throw Error('这条短视频已删除，未保存评论');patchShort(item.id,{commentsInitialized:true,comments:[...current.comments,...comments.map(c=>c.replyTo&&!current.comments.some(old=>old.id===c.replyTo)?{...c,replyTo:undefined}:c)]});return `本批保留 ${comments.length} 条评论（${comments.length}/${count}）${comments.length<count?'，其余未成功，未补调':''}`;
}

