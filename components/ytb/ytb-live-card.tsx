"use client";
import {openYtbCard,keyYtbCard} from './ytb-card-events';
import { useState } from "react";
import {YtbThumbnail} from "./ytb-thumbnail";
import type { YtbChannel, YtbStream } from "@/lib/ytb-storage";
import s from "./ytb-app.module.css";

export function YtbLiveCard({stream,channel,onOpen,onChannel}:{stream:YtbStream;channel?:YtbChannel;onOpen:()=>void;onChannel:()=>void}) {
 const [expanded,setExpanded]=useState(false);
 const hasTranslation=!!stream.titleTranslated?.trim()&&stream.titleTranslated.trim()!==stream.title.trim();
 const viewers=stream.viewers>=10000?`${(stream.viewers/10000).toFixed(1)}万`:Math.max(0,stream.viewers).toLocaleString();
 return <article className={s.liveCard} tabIndex={0} aria-label={`进入直播：${stream.title}`} onClick={e=>openYtbCard(e,onOpen)} onKeyDown={e=>keyYtbCard(e,onOpen)}>
  <button data-pull-refresh-start type="button" className={s.liveCover} aria-label={`进入直播：${stream.title}`} onClick={onOpen}>
   <YtbThumbnail cover={stream.cover} title={stream.titleTranslated||stream.title} channel={channel?.name} live/>
  </button>
  <div className={s.cardInfo}>
   <button type="button" className={s.liveAvatar} aria-label={`查看频道：${channel?.name||"频道"}`} onClick={onChannel}>
    <span className={s.liveAvatarImage}>{channel?.avatar?<img src={channel.avatar} alt=""/>:<span>{(channel?.name||"频道").slice(0,1)}</span>}</span><span className={s.avatarLiveBadge}>LIVE</span>
   </button>
   <div className={s.liveDetails}>
    {hasTranslation?<button type="button" className={s.liveTitle} aria-expanded={expanded} onClick={()=>setExpanded(value=>!value)}><strong>{stream.title}</strong>{expanded&&<span className={s.titleTranslation}>{stream.titleTranslated}</span>}</button>:<strong data-card-stop className={s.liveTitle}>{stream.title}</strong>}
    <small>{channel?.name||"频道"} · {viewers} 人正在观看</small>
   </div>
  </div>
 </article>;
}

