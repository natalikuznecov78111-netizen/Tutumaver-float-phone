"use client";
import {useEffect,useRef,useState} from "react";
import type {PointerEvent,MouseEvent} from "react";
import {ConfirmDialog} from "@/components/ui/modal";
/** Gesture changes only the list visibility. Move/cancel never triggers deletion. */
export function useConversationEntryRemoval(onRemove:(id:string)=>void){
 const [pending,setPending]=useState<string|null>(null);
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null),start=useRef({x:0,y:0}),suppress=useRef(false);
 const stop=()=>{if(timer.current!==null)clearTimeout(timer.current);timer.current=null;};
 useEffect(()=>()=>{if(timer.current!==null)clearTimeout(timer.current);},[]);
 const open=(id:string)=>{stop();suppress.current=true;setPending(id);};
 const bind=(id:string,enter:()=>void)=>({
  onPointerDown:(e:PointerEvent<HTMLButtonElement>)=>{stop();suppress.current=false;if(e.button!==0)return;start.current={x:e.clientX,y:e.clientY};timer.current=setTimeout(()=>open(id),520);},
  onPointerMove:(e:PointerEvent<HTMLButtonElement>)=>{if(Math.hypot(e.clientX-start.current.x,e.clientY-start.current.y)>10)stop();},
  onPointerUp:stop,onPointerCancel:stop,onPointerLeave:stop,
  onContextMenu:(e:MouseEvent<HTMLButtonElement>)=>{e.preventDefault();open(id);},
  onClick:()=>{if(suppress.current){suppress.current=false;return;}enter();}
 });
 const dialog=pending!==null?<ConfirmDialog title="删除会话入口" message="仅从私信列表移除，原有消息与记忆保留。" confirmLabel="删除" variant="danger" onCancel={()=>setPending(null)} onConfirm={()=>{onRemove(pending);setPending(null);}}/>:null;
 return {bind,dialog};
}
