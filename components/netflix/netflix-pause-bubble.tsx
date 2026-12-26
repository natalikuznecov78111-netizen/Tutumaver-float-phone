"use client";
import {useEffect,useRef,useState} from 'react';
import {pausedNetflixWatch} from '@/lib/netflix-storage';
export function NetflixPauseBubble({visible,onOpen}:{visible:boolean;onOpen:()=>void}){
 const [watch,setWatch]=useState(pausedNetflixWatch),[position,setPosition]=useState<{x:number;y:number}|null>(null);
 const drag=useRef<{x:number;y:number;left:number;top:number;moved:boolean;id:number}|null>(null);
 useEffect(()=>{const sync=()=>setWatch(pausedNetflixWatch());window.addEventListener('netflix-updated',sync);return()=>window.removeEventListener('netflix-updated',sync);},[]);
 if(!visible||!watch)return null;
 return <button type="button" aria-label={'继续观影：'+watch.title} title={watch.title} style={{position:'absolute',zIndex:75,right:position?undefined:12,bottom:position?undefined:'22%',left:position?.x,top:position?.y,width:48,height:48,background:'#1b1b21',border:'1px solid #555',borderRadius:24,color:'#e50914',fontWeight:900,fontSize:24,touchAction:'none',boxShadow:'0 2px 8px #0005'}} onPointerDown={e=>{const box=e.currentTarget.getBoundingClientRect(),parent=e.currentTarget.offsetParent?.getBoundingClientRect();drag.current={x:e.clientX,y:e.clientY,left:box.left-(parent?.left||0),top:box.top-(parent?.top||0),moved:false,id:e.pointerId};e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={e=>{const d=drag.current;if(!d||e.pointerId!==d.id)return;const dx=e.clientX-d.x,dy=e.clientY-d.y;if(Math.hypot(dx,dy)>6)d.moved=true;if(d.moved){const p=e.currentTarget.offsetParent as HTMLElement|null;setPosition({x:Math.max(0,Math.min((p?.clientWidth||innerWidth)-48,d.left+dx)),y:Math.max(0,Math.min((p?.clientHeight||innerHeight)-48,d.top+dy))});}}} onPointerUp={e=>{const d=drag.current;drag.current=null;if(d&&!d.moved)onOpen();}} onPointerCancel={()=>{drag.current=null;}} onClick={e=>{if(e.detail===0)onOpen();}}>N</button>;
}
