'use client';
import {useEffect,useRef,type ReactNode} from 'react';
import {RefreshCw} from 'lucide-react';
import {createPullRefreshGesture,PULL_REFRESH_THRESHOLD} from '@/lib/pull-refresh-gesture';
import s from './pull-refresh.module.css';
export function PullRefresh({children,onRefresh,busy=false,enabled=true,className=''}:{children:ReactNode;onRefresh:()=>void|Promise<void>;busy?:boolean;enabled?:boolean;className?:string}){
 const root=useRef<HTMLDivElement>(null),icon=useRef<HTMLDivElement>(null),lock=useRef(false);
 const latest=useRef({onRefresh,busy,enabled});latest.current={onRefresh,busy,enabled};
 useEffect(()=>{
  const node=root.current;if(!node)return;
  const gesture=createPullRefreshGesture();let armed=false;
  function paint(n:number,pulling=false){
   node!.style.setProperty('--pull-distance',`${n}px`);node!.dataset.pulling=String(pulling);
   if(!icon.current)return;
   icon.current.style.height=`${n}px`;icon.current.style.setProperty('--turn',`${n*5}deg`);
   const next=n>=PULL_REFRESH_THRESHOLD;icon.current.dataset.armed=String(next);
   if(next&&!armed)icon.current.animate?.([{transform:'scale(1)'},{transform:'scale(1.2)'},{transform:'scale(1)'}],{duration:240});
   armed=next;
  }
  function cancel(){gesture.cancel();if(!lock.current)paint(0);}
  function start(e:TouchEvent){
   if(lock.current||latest.current.busy)return;
   const target=e.target instanceof Element?e.target:null;
   const scroller=target?.closest<HTMLElement>('[data-pull-refresh-scroll]');
   const control=target?.closest('button,input,textarea,select,[contenteditable="true"],[data-no-pull-refresh]');
   const eligible=latest.current.enabled&&e.touches.length===1&&(!control||control.matches('[data-pull-refresh-start]'))&&node!.scrollTop<=1&&(!scroller||scroller.scrollTop<=1);
   const t=e.touches[0];gesture.begin(t?.clientX||0,t?.clientY||0,eligible);paint(0);
  }
  function move(e:TouchEvent){
   if(lock.current||latest.current.busy)return;
   if(!latest.current.enabled||e.touches.length!==1){cancel();return;}
   const t=e.touches[0],distance=gesture.move(t.clientX,t.clientY);
   if(distance>0&&e.cancelable)e.preventDefault();paint(distance,distance>0);
  }
  async function finish(){
   const fire=gesture.release();
   if(!fire||!latest.current.enabled||latest.current.busy||lock.current){if(!lock.current)paint(0);return;}
   lock.current=true;if(icon.current)icon.current.dataset.loading='true';paint(44);
   try{await latest.current.onRefresh();}catch(error){console.error('Pull refresh failed',error);}
   finally{lock.current=false;if(icon.current)icon.current.dataset.loading='false';paint(0);}
  }
  node.addEventListener('touchstart',start,{passive:true});node.addEventListener('touchmove',move,{passive:false});
  node.addEventListener('touchend',finish);node.addEventListener('touchcancel',cancel);
  return()=>{gesture.cancel();node.removeEventListener('touchstart',start);node.removeEventListener('touchmove',move);node.removeEventListener('touchend',finish);node.removeEventListener('touchcancel',cancel);};
 },[]);
 return <div ref={root} className={`${s.root} ${className}`}><div ref={icon} className={s.indicator} data-loading={busy}><RefreshCw size={20}/></div>{children}</div>;
}
