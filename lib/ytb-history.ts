import {type YtbChannel,type YtbState,ytbId} from './ytb-storage';
import {roundWalletMoney,walletCurrency} from './wallet-storage';
export type YtbFanInteraction={streamId:string;at:number;memberId:string;kind:'watched'|'comment'|'reply'|'call';text:string};
export type YtbFan={id:string;accountId?:string;name:string;handle:string;amount:number;tags?:string;description?:string;persona?:string;favoriteMemberIds?:string[];interactions?:YtbFanInteraction[]};
export type YtbHistory={views:number;subscribers:number;sc?:number;business:number;currency:string;fans:YtbFan[];prompt?:string;includeUser?:boolean;updatedAt:number};
export const historyTotal=(h?:YtbHistory)=>(h?.sc||0)+(h?.business||0);
export function fanSum(fans:YtbFan[],currency:string){return roundWalletMoney(fans.reduce((n,f)=>n+f.amount,0),walletCurrency(currency));}
export function validateYtbHistory(h:YtbHistory,ch:YtbChannel){
 if(!ch.settlementCurrency)throw Error('请先在编辑频道中设置结算货币');
 if(h.currency!==ch.settlementCurrency)throw Error('历史货币与频道结算货币不同，请先调整');
 for(const n of [h.views,h.subscribers,h.business,...(h.sc===undefined?[]:[h.sc])])if(!Number.isFinite(n)||n<0)throw Error('数据须为大于等于0的有限数值');
 if(!Number.isInteger(h.views)||!Number.isInteger(h.subscribers)||h.subscribers>ch.subscribers)throw Error('历史观看量和新增订阅须为整数，历史新增订阅不能高于当前订阅');
 for(const n of [h.business,...(h.sc===undefined?[]:[h.sc])])if(n!==roundWalletMoney(n,walletCurrency(h.currency)))throw Error("历史收益不符合结算货币精度");
 const ids=new Set<string>(),handles=new Set<string>(),accounts=new Set<string>();
 for(const [index,f] of h.fans.entries()){
   const who=`第${index+1}位贡献者「${f.name||'未命名'}」`;
   if(typeof f.id!=='string'||!f.id.trim())throw Error(`${who}缺少内部ID`);
   if(ids.has(f.id))throw Error(`${who}内部ID重复（${f.id}）`);
   ids.add(f.id);
   if(typeof f.name!=='string'||!f.name.trim())throw Error(`第${index+1}位贡献者缺少昵称`);
   if(typeof f.handle!=='string'||!f.handle.trim()||!f.handle.startsWith('@')||f.handle.length<2)
     throw Error(`${who}的@账号为空或缺少@前缀`);
   // A bound YouTube account keeps its existing user-chosen handle verbatim.
   // NPC handles are normalized before validation; editing an NPC must still use an ordinary handle.
   if(!f.accountId&&!/^@[a-zA-Z0-9]+$/.test(f.handle))
     throw Error(`${who}的@账号格式不正确：${f.handle}`);
   const key=f.handle.toLowerCase();
   if(handles.has(key))throw Error(`${who}的@账号与榜单中另一位重复：${f.handle}`);
   handles.add(key);
   if(!Number.isFinite(f.amount)||f.amount<0||f.amount!==roundWalletMoney(f.amount,walletCurrency(h.currency)))
     throw Error(`${who}的贡献金额无效：${f.amount}`);
   if(f.accountId){
     if(accounts.has(f.accountId))throw Error(`${who}绑定了重复的YouTube账号`);
     accounts.add(f.accountId);
   }
 }
 if(h.fans.length&&h.sc!==undefined&&fanSum(h.fans,h.currency)!==h.sc)throw Error('贡献金额合计与历史SC不一致，请调整条件');
}
export function applyYtbHistory(state:YtbState,id:string,h:YtbHistory){const ch=state.channels.find(c=>c.id===id);if(!ch)throw Error('频道已删除');validateYtbHistory(h,ch);for(const f of h.fans){if(state.channels.some(c=>c.handle?.toLowerCase()===f.handle.toLowerCase()&&c.id!==f.accountId))throw Error('贡献者账号与已有YouTube账号冲突，请调整');if(f.accountId){const owner=state.channels.find(c=>c.id===f.accountId&&c.ownerType==='user');if(!owner)throw Error('绑定的user账号已不存在');if(f.handle!==owner.handle||f.name!==owner.name)throw Error('绑定user的昵称和@账号必须与当前YouTube账号一致');}}return {...state,channels:state.channels.map(c=>c.id===id?{...c,history:{...h,fans:[...h.fans].sort((a,b)=>b.amount-a.amount||a.id.localeCompare(b.id)),updatedAt:Date.now()}}:c)};}
export function newYtbFan():YtbFan{const id=ytbId();return {id,name:'新贡献者',handle:'@fan'+id.replace(/[^a-z0-9]/gi,'').slice(-12),amount:0};}
/** A target rank changes only the selected historical amount and is always previewed. */
export function previewYtbFanRank(fans:YtbFan[],fan:YtbFan,target:number,currency:string){const others=fans.filter(f=>f.id!==fan.id).sort((a,b)=>b.amount-a.amount||a.id.localeCompare(b.id));if(!Number.isInteger(target)||target<1||target>others.length+1)throw Error('目标名次超出范围');const unit=['JPY','KRW'].includes(currency)?1:.01;const hi=others[target-2]?.amount,lo=others[target-1]?.amount;let amount=fan.amount;if(hi!==undefined&&amount>hi||lo!==undefined&&amount<=lo)amount=hi===undefined?(lo||0)+unit:lo===undefined?Math.max(0,hi-unit):(hi+lo)/2;amount=roundWalletMoney(amount,walletCurrency(currency));const next=[...others,{...fan,amount}].sort((a,b)=>b.amount-a.amount||a.id.localeCompare(b.id));if(next.findIndex(f=>f.id===fan.id)!==target-1)throw Error('该名次金额相同或间隔过小，请先调整金额');return next;}
