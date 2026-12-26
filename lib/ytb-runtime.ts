import { liveActivity, livePlatform } from "./live-activity";
import { loadCharacters } from "./character-storage";
import { formatZonedPromptTimestamp, getSystemTimeZone } from "./character-time";
import { loadOwnerCalendarPlans } from "./calendar-storage";

import { exchangeWalletAmount, loadWalletState, recordWalletCredit, recordWalletPayment, roundWalletMoney, WALLET_CURRENCIES, syncCustomWalletCurrencies, walletCurrency } from "./wallet-storage";
import { loadYtbState, saveYtbState, type YtbChannel, type YtbComment, type YtbMember, type YtbEarning, type YtbAllocation, type YtbState, type YtbStream, ytbId } from "./ytb-storage";

/** Calendar is evaluated in the character's own timezone. No calendar item is created. */
export function ytbAvailability(channel: YtbChannel, now = Date.now(), hosting=false, ignoreId?:string): { free: boolean; reason: string; freeMinutes: number; localTime: string } {
  if(channel.ownerType==="group"&&!(channel.members||[]).some(m=>m.kind!=="character"||ytbAvailability({...channel,ownerType:"character",ownerId:m.personId},now,hosting,ignoreId).free))return {free:false,reason:"当前没有空闲的团体成员",freeMinutes:0,localTime:""};
  if (channel.ownerType !== "character") return { free: true, reason: "", freeMinutes: 180, localTime: new Date(now).toLocaleString("zh-CN") };
  const character = loadCharacters().find(c => c.id === channel.ownerId);
  if (!character) return { free: false, reason: "角色已不存在", freeMinutes: 0, localTime: "" };
  const localTime = formatZonedPromptTimestamp(new Date(now), character.timeZone || getSystemTimeZone());
  const localStamp = Date.parse(localTime.replace(" ", "T") + ":00Z");
  const activity=liveActivity(character.id,now,ignoreId);if(activity&&(!hosting||activity.platform!=="ytb"||Boolean(activity.yt)))return {free:false,reason:"当前正在直播",freeMinutes:0,localTime};
  let freeMinutes = 180;
  for (const item of loadOwnerCalendarPlans("character", character.id).flatMap(p => p.items)) {
    if (item.kind === "milestone") continue;
    if ((item.busyLevel ?? 3) < 2) continue;
    const start = Date.parse(`${item.date}T${item.startTime}:00Z`);
    let end = Date.parse(`${item.date}T${item.endTime}:00Z`);
    if (end <= start) end += 86400000;
    if (start <= localStamp && localStamp < end) {
      if(hosting&&livePlatform(item)==="ytb") {freeMinutes=Math.min(freeMinutes,Math.max(1,Math.floor((end-localStamp)/60000)));continue;}
      const exclusive = (item.busyLevel ?? 3) >= 4 || /驾驶|手术|考试|拍摄|录制|演出|会议/.test(item.title);
      if (exclusive) return { free: false, reason: "当前活动不适合开播", freeMinutes: 0, localTime };
      freeMinutes = Math.min(freeMinutes, Math.max(1, Math.floor((end-localStamp)/60000)));
    }
    if (start > localStamp) freeMinutes = Math.min(freeMinutes, Math.floor((start - localStamp) / 60000));
  }
  return { free: freeMinutes > 0, reason: "", freeMinutes, localTime };
}

export function ytbSettlementCurrency(channel: YtbChannel) {
  return channel.settlementCurrency ? walletCurrency(channel.settlementCurrency) : channel.ownerType==="group"?"CNY":loadWalletState(channel.ownerType === "character" ? channel.ownerId : undefined, channel.ownerType === "user" ? channel.ownerId : undefined).primaryCurrency;
}
export function settledEarning(state: YtbState, channel: YtbChannel, input: Omit<YtbEarning, "amount" | "currency" | "rate">): YtbEarning | null {
  if (channel.ownerType === "npc") return null;
  if (state.earnings.some(e => e.id === input.id)) return null;
  const currency = ytbSettlementCurrency(channel);
  const amount = exchangeWalletAmount(input.originalAmount, walletCurrency(input.originalCurrency), currency);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return allocateYtbEarning(state,channel,{ ...input, amount, currency, rate: amount / input.originalAmount });
}

/** Settlement happens once, independent of replay save/discard/delete. */
export function finishYtbStream(state: YtbState, id: string, endedAt = Date.now()): YtbState {
  state = flushYtbTips(state, endedAt);
  const live = state.streams.find(s => s.id === id);
  if (!live || live.status !== "live") return state;
  const channel = state.channels.find(c => c.id === live.channelId);
  if (!channel) return state;
  const settlementChannel = {...channel, settlementCurrency: live.settlementCurrency || ytbSettlementCurrency(channel),members:live.groupRoster||channel.members,distribution:live.distribution||channel.distribution};
  const comments = live.comments.filter(c => c.at <= endedAt);
  const lines = live.lines.filter(line => line.at <= endedAt);
  const earnings = [...state.earnings];
  for (const comment of comments) if (live.scEnabled!==false && comment.tip) {
    const earning = settledEarning({ ...state, earnings }, settlementChannel, { id: `tip:${live.id}:${comment.id}`, channelId: channel.id, streamId: live.id, kind: "tip", originalAmount: comment.tip.amount, originalCurrency: comment.tip.currency, at: endedAt, contributorId: comment.contributorId || comment.channelId || `legacy:${comment.id}`, contributorName: comment.name });
    if (earning) earnings.push(comment.tip.settledAmount !== undefined && comment.tip.settledCurrency ? allocateYtbEarning(state,settlementChannel,{...earning, amount:comment.tip.settledAmount, currency:comment.tip.settledCurrency, rate:comment.tip.rate ?? earning.rate}) : earning);
  }
  const deal = state.deals.find(d => d.id === live.linkedDealId && d.status === "active");
  // One active order is completed once when this live ends; no content auditing.
  const fulfilled = Boolean(deal && lines.some(l=>l.kind==="speech"&&[deal.brand,deal.product].some(term=>term?.trim()&&`${l.original} ${l.translated||""}`.toLocaleLowerCase().includes(term.trim().toLocaleLowerCase()))));
  if (deal && fulfilled) {
    const earning = settledEarning({ ...state, earnings }, settlementChannel, { id: `deal:${deal.id}`, channelId: channel.id, streamId: live.id, kind: "business", originalAmount: deal.amount, originalCurrency: deal.currency, at: endedAt });
    if (earning) earnings.push(earning);
  }
  return { ...state, backgroundId: state.backgroundId === id ? null : state.backgroundId,
    streams: state.streams.map(s => s.id === id ? { ...s, comments, lines, calls: s.calls.map(call => ({ ...call, status: "ended" as const })), status: "ended", endedAt, participants:s.participants?.map(p=>({...p,leftAt:p.leftAt??endedAt})), pendingTips: [], saved: false, summaryDismissed: channel.ownerType === "npc" } : s),
    channels: state.channels.map(c => c.id === channel.id ? { ...c, totalViews: (c.totalViews || 0) + live.totalViewers, totalNewSubscribers: (c.totalNewSubscribers || 0) + live.newSubscribers } : c),
    deals: state.deals.map(d => d.id === deal?.id && fulfilled ? { ...d, status: "completed" } : d),
    groups: state.groups.map(g => g.channelId === channel.id ? { ...g, members: Math.max(1, Math.min(channel.subscribers || 1, g.members + Math.round(live.newSubscribers * .2) - Math.floor(Math.random() * 3))) } : g), earnings };
}

export function expireYtbStreams(state: YtbState, now = Date.now()): YtbState {
  state = flushYtbTips(state, now);
  const checked=state.streams.map(l=>{if(l.status!=="live"||!l.participants?.length)return l;const host=state.channels.find(c=>c.id===l.channelId);if(!host)return l;const next=l.participants.map(p=>p.leftAt===undefined&&p.kind==="character"&&!ytbAvailability({...host,ownerType:"character",ownerId:p.personId},now,true,l.id).free?{...p,leftAt:now}:p);return next.some((p,i)=>p!==l.participants![i])?{...l,participants:next,lines:l.lines.filter(row=>row.at<=now||!next.some((p,i)=>p!==l.participants![i]&&p.id===row.speakerId))}:l;});if(checked.some((l,i)=>l!==state.streams[i]))state={...state,streams:checked};
  let result = state;
  for (const stream of state.streams) if (stream.status === "live") {
    const channel = state.channels.find(c => c.id === stream.channelId);
    if (channel?.ownerType === "user") continue;
    if ((stream.endAt && now >= stream.endAt) || (channel?.ownerType==="group"&&stream.participants?.length&&!stream.participants.some(p=>p.leftAt===undefined)) || (channel && !ytbAvailability(channel, now,true,stream.id).free)) result = finishYtbStream(result, stream.id, Math.min(now, stream.endAt || now));
  }
  // A spectator becoming busy stops witnessing new material, even while Youtube is closed.
  const streams = result.streams.map(s => {
    if (s.status !== "live" || !s.visits) return s;
    const leaving = Object.keys(s.visits).filter(id => id !== s.channelId && !s.visits![id].leftAt &&
      result.channels.some(c => c.id === id && c.ownerType === "character" && !ytbAvailability(c, now,s.calls.some(call=>call.status==="connected"&&call.channelId===c.id),s.id).free));
    if (!leaving.length) return s;
    return { ...s, visits: Object.fromEntries(Object.entries(s.visits).map(([id,v]) => [id, leaving.includes(id) ? { ...v, leftAt: now } : v])),
      leftBy: [...new Set([...s.leftBy, ...leaving])], calls: s.calls.map(c => c.channelId && leaving.includes(c.channelId) ? { ...c, status: "ended" as const } : c) };
  });
  if (streams.some((s,i) => s !== result.streams[i])) result = { ...result, streams };
  return result;
}

/** One transaction per immutable earning ID; a replay never owns the money. */
export function withdrawYtbIncome(ownerId?: string, userIdentityId?: string, onlyChannelId?:string): { count: number; amount: number } {
  const state = loadYtbState();
  const resetAt=loadWalletState(ownerId,userIdentityId).resetAt;
  const channels = state.channels.filter(c => ownerId ? c.ownerType === "character" && c.ownerId === ownerId : c.ownerType === "user" && c.ownerId === (userIdentityId || loadWalletIdentity()));
  const ids = new Set(channels.map(c => c.id));
  let count = 0, amount = 0;
  const earnings = state.earnings.map(e => {
    if(e.withdrawnAt||onlyChannelId&&e.channelId!==onlyChannelId||resetAt&&(e.at<=Date.parse(resetAt)||!!e.streamId&&state.streams.some(l=>l.id===e.streamId&&l.startedAt<=Date.parse(resetAt))))return e;
    if(e.allocations?.length){
      if(!ownerId)return e;
      let changed=false;
      const allocations=e.allocations.map(a=>{if(a.kind!=="character"||a.personId!==ownerId||a.withdrawnAt)return a;
        const result=recordWalletCredit({ownerId,amount:a.amount,currency:walletCurrency(e.currency),sourceCurrency:walletCurrency(e.currency),title:e.kind==="tip"?"YouTube 团体直播分成":"YouTube 团体商务分成",detail:`频道收益 ${e.amount} ${e.currency}；本人分成 ${a.amount} ${e.currency}`,category:"Youtube 收益",relatedMessageId:`youtube:${e.id}:allocation:${a.id}`,source:"app"});
        if(!result.ok)return a;changed=true;count++;amount+=a.amount;return {...a,withdrawnAt:Date.now()};});
      return changed?{...e,allocations,withdrawnAt:allocations.every(a=>a.withdrawnAt)?Date.now():undefined}:e;
    }
    if(!ids.has(e.channelId))return e;
    const channel = channels.find(c => c.id === e.channelId)!;
    const result = recordWalletCredit({ ownerId, userIdentityId: channel.ownerType === "user" ? channel.ownerId : undefined, amount: e.amount, currency: walletCurrency(e.currency), sourceCurrency: walletCurrency(e.currency),
      title: e.kind === "tip" ? "Youtube 直播打赏提现" : "Youtube 商务收益提现", detail: `原币 ${e.originalAmount} ${e.originalCurrency}；频道结算 ${e.amount} ${e.currency}；参考换算率 ${e.rate}。`, category: "Youtube 收益", relatedMessageId: `youtube:${e.id}`, source: "app" });
    if (!result.ok) return e;
    count++; amount += result.transaction?.amount || e.amount;
    return { ...e, withdrawnAt: Date.now() };
  });
  if (count) saveYtbState({ ...state, earnings });
  return { count, amount };
}
import { getActiveUserWalletIdentityId } from "./wallet-storage";
function loadWalletIdentity() { return getActiveUserWalletIdentityId() || "default"; }

/** The pending tip is persisted before debit; the wallet transaction ID is stable on retry. */
export function normalizeYtbTip(amount:number, currency:string, host:YtbChannel, live:YtbStream): YtbComment["tip"] {
  syncCustomWalletCurrencies();
  if(live.scEnabled===false)return undefined;
  if (!WALLET_CURRENCIES.includes(currency) || !Number.isFinite(amount) || amount <= 0) return undefined;
  amount=roundWalletMoney(amount,walletCurrency(currency));
  const settledCurrency=walletCurrency(live.settlementCurrency||ytbSettlementCurrency(host));
  const settledAmount=exchangeWalletAmount(amount,walletCurrency(currency),settledCurrency);
  return amount>0 && settledAmount>0 && Number.isFinite(settledAmount) ? {amount,currency,settledAmount,settledCurrency,rate:settledAmount/amount}:undefined;
}
export function flushYtbTips(state:YtbState,now=Date.now()):YtbState {
  let changed=false;
  const streams=state.streams.map(live=>{
    if(live.status!=="live"||!live.pendingTips?.length)return live;
    if(live.scEnabled===false){changed=true;return {...live,pendingTips:[]};}
    const host=state.channels.find(c=>c.id===live.channelId);if(!host)return live;
    const pending:YtbComment[]=[],comments=[...live.comments];
    for(const row of live.pendingTips){
      if(row.at>now){pending.push(row);continue;}
      if(live.endAt&&row.at>live.endAt){changed=true;continue;}
      changed=true;
      if(comments.some(c=>c.id===row.id))continue;
      const payer=state.channels.find(c=>c.id===row.channelId);
      const tip=row.tip?.settledAmount!==undefined?row.tip:row.tip&&normalizeYtbTip(row.tip.amount,row.tip.currency,host,live);
      if(!payer||payer.id===host.id||(payer.ownerType==="npc"||payer.ownerType==="group")||!tip)continue;
      const result=recordWalletPayment({ownerId:payer.ownerType==="character"?payer.ownerId:undefined,userIdentityId:payer.ownerType==="user"?payer.ownerId:undefined,currency:walletCurrency(tip.currency),amount:tip.amount,title:"YouTube SC 打赏",detail:`打赏 ${host.name}：${tip.amount} ${tip.currency}`,category:"YouTube 打赏",relatedMessageId:`youtube:sc:${live.id}:${row.id}`,source:"app",createdAt:new Date(row.at).toISOString()});
      if(result.ok)comments.push({...row,tip,contributorId:payer.id});
    }
    return pending.length===live.pendingTips.length?live:{...live,pendingTips:pending,comments:comments.sort((a,b)=>a.at-b.at)};
  });
  return changed?{...state,streams}:state;
}
export function ytbContributionRank(state:YtbState,host:YtbChannel,live:YtbStream,all:boolean,now=Date.now()){
  const currency=walletCurrency(all?ytbSettlementCurrency(host):live.settlementCurrency||ytbSettlementCurrency(host));
  const ranked=new Map<string,{id:string;name:string;amount:number}>();
  const add=(id:string,name:string,amount:number,from:string)=>{
    const value=exchangeWalletAmount(amount,walletCurrency(from),currency);
    if(!Number.isFinite(value)||value<=0)return;
    const old=ranked.get(id);ranked.set(id,{id,name,amount:roundWalletMoney((old?.amount||0)+value,currency)});
  };
  if(all)for(const f of host.history?.fans||[])add(f.accountId||f.id,f.name,f.amount,host.history!.currency);
  const earningIds=new Set<string>();
  for(const e of state.earnings){
    if(e.kind!=="tip"||e.channelId!==host.id||(!all&&e.streamId!==live.id))continue;
    earningIds.add(e.id);
    const oldLive=state.streams.find(l=>l.id===e.streamId);
    const oldComment=oldLive?.comments.find(c=>`tip:${oldLive.id}:${c.id}`===e.id);
    add(e.contributorId||oldComment?.contributorId||oldComment?.channelId||e.id,e.contributorName||oldComment?.name||"历史观众",e.amount,e.currency);
  }
  for(const l of state.streams){
    if(l.channelId!==host.id||(!all&&l.id!==live.id))continue;
    for(const c of l.comments){
      if(!c.tip||c.at>now||earningIds.has(`tip:${l.id}:${c.id}`))continue;
      add(c.contributorId||c.channelId||c.id,c.name,c.tip.settledAmount??c.tip.amount,c.tip.settledCurrency||c.tip.currency);
    }
  }
  return {currency,rows:[...ranked.values()].map(r=>{const f=host.history?.fans.find(f=>(f.accountId||f.id)===r.id);const c=state.channels.find(c=>c.id===r.id);return {...r,name:c?.name||f?.name||r.name,handle:c?.handle||f?.handle||"@viewer"};}).sort((a,b)=>b.amount-a.amount||a.id.localeCompare(b.id))};
}

export function ytbMemberAvailable(state:YtbState,member:YtbMember,host:YtbChannel,now=Date.now(),ignoreStream?:string){
  if(member.kind!=="character")return true;
  if(!ytbAvailability({...host,ownerType:"character",ownerId:member.personId},now,true,ignoreStream).free)return false;
  return !state.streams.some(l=>l.id!==ignoreStream&&l.status==="live"&&(l.participants?.some(p=>p.kind==="character"&&p.personId===member.personId&&p.leftAt===undefined)||state.channels.some(c=>c.id===l.channelId&&c.ownerType==="character"&&c.ownerId===member.personId)));
}

/** Freeze the roster and payout rule on a live. Integer minor units keep the exact sum. */
export function allocateYtbEarning(state:YtbState,channel:YtbChannel,earning:YtbEarning):YtbEarning{
  if(channel.ownerType!=="group")return earning;
  const live=state.streams.find(l=>l.id===earning.streamId);
  const roster=live?.groupRoster||channel.members||[];
  const rule=live?.distribution||channel.distribution||{companyPercent:0,mode:"fixed",weights:{} as Record<string,number>};
  const attended=new Set((live?.participants||[]).filter(p=>p.joinedAt<=(live?.endedAt??earning.at)).map(p=>p.id));
  const members=rule.mode==="attending"&&live?roster.filter(m=>attended.has(m.id)):roster;
  const unit=earning.currency==="KRW"||earning.currency==="JPY"?1:100;
  const total=Math.round(earning.amount*unit),company=Math.min(total,Math.max(0,Math.round(total*(members.length?Math.max(0,Math.min(100,rule.companyPercent||0))/100:1))));
  const allocations:YtbAllocation[]=[];
  if(company)allocations.push({id:"company",kind:"company",personId:channel.id,amount:company/unit,withdrawnAt:earning.at});
  const left=total-company;
  const weights=members.map(m=>Math.max(0,Number(rule.weights[m.id])||0));
  const denom=weights.reduce((a,b)=>a+b,0);
  const shares=members.map((m,i)=>{const exact=left*(denom?weights[i]/denom:1/Math.max(1,members.length));return {m,units:Math.floor(exact),fraction:exact-Math.floor(exact)};});
  let rem=left-shares.reduce((a,b)=>a+b.units,0);
  const byRemainder=[...shares].sort((a,b)=>b.fraction-a.fraction||a.m.id.localeCompare(b.m.id));
  for(const a of byRemainder)if(rem>0){a.units++;rem--;}
  for(const {m,units} of shares)if(units>0)allocations.push({id:m.id,kind:m.kind==="character"?"character":"local",personId:m.personId,amount:units/unit,...(m.kind==="character"?{}:{withdrawnAt:earning.at})});
  return {...earning,allocations,withdrawnAt:allocations.every(a=>a.withdrawnAt)?earning.at:undefined};
}
export function withdrawYtbGroupIncome(channelId:string){
  const state=loadYtbState();
  const ids=new Set(state.earnings.filter(e=>e.channelId===channelId).flatMap(e=>(e.allocations||[]).filter(a=>a.kind==="character"&&!a.withdrawnAt).map(a=>a.personId)));
  let count=0;
  for(const id of ids)count+=withdrawYtbIncome(id,undefined,channelId).count;
  return {count};
}

/** Only history before this broadcast counts for a special entrance. */
export function ytbHistoricalLeader(state:YtbState,host:YtbChannel,stream:YtbStream){
 return ytbContributionRank({...state,earnings:state.earnings.filter(e=>e.streamId!==stream.id&&e.at<=stream.startedAt),streams:state.streams.filter(l=>l.id!==stream.id&&l.startedAt<stream.startedAt)},host,stream,true,stream.startedAt).rows[0];
}
export function markYtbLeaderEntry(state:YtbState,stream:YtbStream,accountId:string,name:string,at:number){
 if(stream.status!=="live"||stream.entryNotices?.includes(accountId))return stream;
 const host=state.channels.find(c=>c.id===stream.channelId);if(!host||!ytbContributionRank(state,host,stream,true,at).rows.slice(0,20).some(r=>r.id===accountId))return stream;
 return {...stream,entryNotices:[...(stream.entryNotices||[]),accountId],comments:[...stream.comments,{id:ytbId(),name,entryNotice:true,contributorId:accountId,original:`累计贡献榜第${ytbContributionRank(state,host,stream,true,at).rows.findIndex(r=>r.id===accountId)+1}名进入直播间`,translated:"",at}]};
}
