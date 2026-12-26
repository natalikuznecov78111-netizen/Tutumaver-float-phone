'use client';
import {openYtbCard,keyYtbCard} from './ytb-card-events';
import {useEffect,useState} from 'react';
import {loadYtbState,YTB_STRANGER_AVATAR} from '@/lib/ytb-storage';
import {YtbThumbnail} from './ytb-thumbnail';
import {favoritesFor} from '@/lib/ytb-shorts';
import {useYtbVideos,openYtbVideo,YtbVideoShelf} from './ytb-videos';
import {useShorts,YtbShorts} from './ytb-shorts';
import {YtbVideoTitle} from './ytb-video-title';
import type {YtbChannel} from '@/lib/ytb-storage';
import type {YtbVideo} from '@/lib/ytb-video-storage';
import s from './ytb-video.module.css';
import shorts from './ytb-shorts.module.css';
export function YtbVideoFeed({videos,onChannel}:{videos:YtbVideo[];onChannel?:(id:string)=>void}){
 const channels=loadYtbState().channels;
 return <section className={s.feedVideos} aria-label="视频">{videos.map(v=>{const ch=channels.find(c=>c.id===v.channelId);return <article className={s.feedCard} key={v.id} tabIndex={0} aria-label={`打开视频：${v.title}`} onClick={e=>openYtbCard(e,()=>openYtbVideo(v.id,v.channelId))} onKeyDown={e=>keyYtbCard(e,()=>openYtbVideo(v.id,v.channelId))}>
 <button data-pull-refresh-start className={s.feedOpen} aria-label={`打开视频：${v.title}`} onClick={()=>openYtbVideo(v.id,v.channelId)}><YtbThumbnail cover={v.cover} title={v.titleZh||v.title} channel={ch?.name} duration={v.duration}/></button>
 <div className={s.feedInfo}><button className={s.feedAvatar} aria-label={`查看频道：${ch?.name||'频道'}`} onClick={()=>onChannel?onChannel(v.channelId):openYtbVideo(v.id,v.channelId)}><img src={ch?.avatar||YTB_STRANGER_AVATAR} alt=""/></button><div className={s.feedText}><div data-card-stop><YtbVideoTitle title={v.title} translation={v.titleZh}/></div><button className={s.feedPublisher} onClick={()=>onChannel?onChannel(v.channelId):openYtbVideo(v.id,v.channelId)}>{ch?.name||'频道'}</button><small>{v.views.toLocaleString()} 次观看 · {new Date(v.publishedAt).toLocaleDateString()}</small></div></div>
 </article>;})}</section>;
}
export function YtbSaved({userId,onNotice,channel}:{userId:string;onNotice:(v:string)=>void;channel?:YtbChannel}){
 const vs=useYtbVideos(),all=useShorts(),[tab,setTab]=useState('shorts'),[limit,setLimit]=useState(9),[viewer,setViewer]=useState('');
 const saved=favoritesFor(userId),items=all.filter(x=>channel?x.channelId===channel.id:saved.shorts.includes(x.id)).sort((a,b)=>(b.publishedAt||0)-(a.publishedAt||0)),videos=vs.videos.filter(x=>channel?x.participantIds.includes(channel.id):saved.videos.includes(x.id));
 useEffect(()=>{setTab('shorts');setLimit(9);setViewer('');},[channel?.id,userId]);
 return <><div className={s.chips}><button className={tab==='shorts'?s.active:''} onClick={()=>setTab('shorts')}>短视频</button><button className={tab==='videos'?s.active:''} onClick={()=>setTab('videos')}>视频</button></div>{tab==='videos'?(channel?<YtbVideoShelf channel={channel}/>:<YtbVideoFeed videos={videos}/>):<><div className={shorts.grid}>{items.slice(0,limit).map(x=><button className={shorts.tile} key={x.id} onClick={()=>setViewer(x.id)}><span>{x.contentZh||x.content}</span></button>)}</div>{items.length>limit&&<button className={shorts.more} onClick={()=>setLimit(n=>n+9)}>查看更多</button>}</>}{!(tab==='videos'?videos:items).length&&!(channel&&tab==='videos')&&<p className={s.empty}>{channel?'还没有发布':'还没有收藏'}</p>}{viewer&&<YtbShorts userId={userId} savedOnly={!channel} channelId={channel?.id} initialId={viewer} onClose={()=>setViewer('')} onNotice={onNotice}/>}</>;
}

