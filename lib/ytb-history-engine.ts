import {withBatchReport,formatBatchReport} from './generation-batch-result';
import {generateYtb} from './ytb-engine';
import {newYtbFan,validateYtbHistory,fanSum,type YtbHistory,type YtbFan} from './ytb-history';
import {type YtbChannel,type YtbState} from './ytb-storage';
const num=(n:unknown)=>{if(n===null||n===''||!Number.isFinite(Number(n))||Number(n)<0)throw Error('生成的数据无效，请重试');return Number(n);};
export async function generateYtbHistory(ch:YtbChannel,h:YtbHistory,exact:Record<string,string>,prompt:string){
 const r=await generateYtb(ch,'为频道补出开设至今的历史基础。准确填写的值原样保留，0也是准确值；按提示词中的范围及条件生成其余项。新增订阅不高于当前订阅数，历史SC可为0、只有商务收入。返回JSON {"views":整数,"subscribers":整数,"sc":数字,"business":数字,"conflict":"条件冲突时说明，否则空字符串"}。历史已结算，不生成钱包记录。',JSON.stringify({channel:{name:ch.name,description:ch.description,subscribers:ch.subscribers,currency:ch.settlementCurrency},exact,prompt}),{operation:"generateYtbHistory",publicOnly:true});
 if(r.conflict)throw Error(String(r.conflict));const out={...h,views:num(exact.views.trim()===''?r.views:exact.views),subscribers:num(exact.subscribers.trim()===''?r.subscribers:exact.subscribers),sc:num(exact.sc.trim()===''?r.sc:exact.sc),business:num(exact.business.trim()===''?r.business:exact.business)};validateYtbHistory(out,ch);return out;
}
export async function generateYtbFans(ch:YtbChannel,h:YtbHistory,state:YtbState,userId:string,one?:YtbFan){
 const user=state.channels.find(c=>c.id===userId&&c.ownerType==='user');if(h.includeUser&&!user)throw Error('请先创建当前user的YouTube账号');
 if(h.sc===0&&!one)return {...h,fans:[]};
 const r=await generateYtb(ch,'生成历史贡献者资料，返回JSON {"fans":[{"id":"单项重做时保留原ID，新人物留空","accountId":"绑定user时使用给定账号ID，否则留空","name":"多语言昵称","handle":"唯一@英文字母数字账号","amount":数字,"tags":"可选标签","description":"公开介绍","persona":"私人人设与互动习惯","favoriteMemberIds":["偏爱成员ID"]}],"conflict":"条件冲突时说明，否则空字符串"}。提示词指定人数、排行、昵称、金额及范围必须满足。榜单首屏20人不限制总人数，返回所有贡献者。只有SC分配至榜单，金额全部使用频道结算货币，精确合计等于指定SC；未指定SC则由榜单合计决定。包含user时仅绑定实际账号，不造替身，不替user创造隐藏人格。条件矛盾时返回conflict。',JSON.stringify({prompt:h.prompt,currency:h.currency,totalSC:h.sc,includeUser:h.includeUser,user:h.includeUser?{id:user?.id,name:user?.name,handle:user?.handle}:undefined,channel:{name:ch.name,description:ch.description,members:ch.members?.map(m=>({id:m.id,name:m.name}))},single:one,others:one?h.fans.filter(f=>f.id!==one.id).map(f=>({id:f.id,amount:f.amount,handle:f.handle})):undefined}),{operation:"generateYtbFans",publicOnly:true});
 if(!Array.isArray(r.fans)||!r.fans.length)throw Error(String(r.conflict||'没有生成可预览的贡献者资料'));const returned=r.fans.length;
 const valid=r.fans.filter((v:unknown)=>v&&typeof v==='object'&&!Array.isArray(v)&&typeof (v as Record<string,unknown>).name==='string'&&String((v as Record<string,unknown>).name).trim()&&(v as Record<string,unknown>).amount!==null&&(v as Record<string,unknown>).amount!==''&&Number.isFinite(Number((v as Record<string,unknown>).amount))&&Number((v as Record<string,unknown>).amount)>=0);
 const invalid=returned-valid.length;
 if(!valid.length)throw Error(formatBatchReport({requested:one?1:undefined,returned,invalid,kept:0})+'原榜单已保留');
 const fanRows=one?[valid.find((v:Record<string,unknown>)=>v.id===one.id)||valid[0]]:valid;
 const taken=new Set(state.channels.map(c=>c.handle?.toLowerCase()).filter((value):value is string=>Boolean(value)));
 const normalizeHandle=(value:unknown,index:number,seedId:string)=>{
   const candidate=String(value||'').replace(/^@+/,'').replace(/[^a-zA-Z0-9]/g,'').slice(0,28);
   const base=candidate||('fan'+seedId.replace(/[^a-zA-Z0-9]/g,'').slice(-10))||('fan'+(index+1));
   let handle='@'+base, suffix=2;
   while(taken.has(handle.toLowerCase()))handle='@'+base.slice(0,25)+suffix++;
   taken.add(handle.toLowerCase());return handle;
 };
 const seenUser=(v:Record<string,unknown>)=>Boolean(h.includeUser&&user&&(v.accountId===user.id||String(v.handle||'').toLowerCase()===user.handle.toLowerCase()||String(v.name||'').trim()===user.name.trim()));
 // "包含 user" is the only binding control. If the model omits accountId,
 // use the first matching row; otherwise use the requested approximate rank.
 const requestedRank=Number(h.prompt?.match(/(?:第|排名|rank|#)\s*(1[0-9]|20|[1-9])\s*(?:名|位)?/i)?.[1]);
 const matchingIndex=fanRows.findIndex((v:Record<string,unknown>)=>seenUser(v));
 const kissIndex=fanRows.findIndex((v:Record<string,unknown>)=>/키스시테|キスして|kiss姐姐/i.test(String(v.name||'')+' '+String(v.handle||'')));
 const targetIndex=h.includeUser&&(!one||one.accountId===user?.id)?(matchingIndex>=0?matchingIndex:kissIndex>=0?kissIndex:Math.min(fanRows.length-1,Number.isInteger(requestedRank)&&requestedRank>0?requestedRank-1:14)):-1;
 const claimedIds=new Set<string>();
 const fans=fanRows.map((v:Record<string,unknown>,index:number):YtbFan=>{
   const bound=h.includeUser&&index===targetIndex;
   const existing=one||h.fans.find(f=>!claimedIds.has(f.id)&&((bound&&f.accountId===user?.id)||f.handle.toLowerCase()===String(v.handle||'').toLowerCase()));
   const seed=existing||newYtbFan();
   claimedIds.add(seed.id);
   const handle=bound?user!.handle:normalizeHandle(v.handle,index,seed.id);
   return {...seed,name:bound?user!.name:String(v.name||'').trim()||'观众'+(index+1),handle,accountId:bound?user!.id:one?.accountId,amount:(v.amount!==null&&v.amount!==''&&Number.isFinite(Number(v.amount))&&Number(v.amount)>=0?Number(v.amount):0),tags:bound?'':String(v.tags||''),description:bound?'':String(v.description||''),persona:bound?'':String(v.persona||''),favoriteMemberIds:Array.isArray(v.favoriteMemberIds)?v.favoriteMemberIds.map(String).filter(id=>ch.members?.some(m=>m.id===id)):[]};
 });
 const all=one?h.fans.map(f=>f.id===one.id?fans[0]:f):fans;
 // Preview is intentionally permissive: validation happens only when the user saves.
 // Keep the original historical SC target so a mismatched total remains visible for editing.
 const out={...h,fans:all,sc:h.sc===undefined?fanSum(all,h.currency):h.sc};return withBatchReport(out,{requested:one?1:undefined,returned,invalid,kept:fans.length,ignored:valid.length-fans.length});
}

