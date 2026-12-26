"use client";
import { useState } from "react";
export type DisclosureChoice = { id: string; name: string; related?:boolean };
export function SocialDisclosure({options,known,remembered=[],onChange,onReset}:{options:DisclosureChoice[];known:string[];remembered?:string[];onChange:(known:string[])=>void;onReset:(id:string)=>void}) {
 const [query,setQuery]=useState("");
 const filtered=options.filter(o=>o.name.toLowerCase().includes(query.trim().toLowerCase())).sort((a,b)=>Number(!!b.related)-Number(!!a.related));
 return <section className="social-disclosure"><strong>谁知道真实身份</strong><p>私下知情不改变公开身份，不要求关系线或Chat好友。取消选择不会自动失忆。</p><input aria-label="搜索角色" placeholder="搜索角色" value={query} onChange={e=>setQuery(e.target.value)}/>{filtered.map(o=><label key={o.id}><span>{o.name}{remembered.includes(o.id)&&!known.includes(o.id)?" · 已知情":""}</span><input type="checkbox" checked={known.includes(o.id)} onChange={e=>onChange(e.target.checked?[...known,o.id]:known.filter(id=>id!==o.id))}/></label>)}{!filtered.length&&<p>没有匹配角色。</p>}{options.filter(o=>known.includes(o.id)||remembered.includes(o.id)).map(o=><label key={"reset:"+o.id}><span>{o.name}</span><button type="button" onClick={()=>onReset(o.id)}>重置认知</button></label>)}</section>;
}
