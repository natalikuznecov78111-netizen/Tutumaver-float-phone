"use client";
import { useState } from "react";
import s from "./ytb-video.module.css";
export function YtbVideoTitle({title,translation,heading=false}:{title:string;translation?:string;heading?:boolean}){
 const [expanded,setExpanded]=useState(false);
 const translated=!!translation?.trim()&&translation.trim()!==title.trim();
 const original=translated?<button type="button" className={s.foldedTitle} aria-expanded={expanded} onClick={()=>setExpanded(value=>!value)}><span>{title}</span></button>:title;
 return <>{heading?<h1>{original}</h1>:<strong>{original}</strong>}{translated&&expanded&&<span className={s.translation}>{translation}</span>}</>;
}
