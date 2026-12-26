'use client';
import {useState} from 'react';
import s from './ytb-video.module.css';
/** A local text cover is intentional: generated videos do not require image requests. */
export function YtbThumbnail({cover,duration,live=false}:{cover?:string;title:string;channel?:string;duration?:string;live?:boolean}){
 const [failed,setFailed]=useState('');
 return <span className={s.feedThumbnail}>{cover&&failed!==cover?<img src={cover} alt="" onError={()=>setFailed(cover)}/>:<span className={s.coverFallback} aria-hidden="true"/>}<span className={live?s.liveLabel:s.durationLabel}>{live?'LIVE':duration}</span></span>;
}
