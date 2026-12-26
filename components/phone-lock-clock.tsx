'use client';
import {useId,useEffect,useRef,useState,type CSSProperties} from 'react';
import {formatPhoneLockDate,lockClockFont,lockClockWeight,type PhoneLockConfig} from '@/lib/phone-lock';
export function PhoneLockClock({clock,config}:{clock:Date|null;config:PhoneLockConfig}){
 const glassId="phone-clock-"+useId().replace(/[^a-zA-Z0-9_-]/g,"");
 const opacity=Math.min(1.8,Math.max(.2,config.clockOpacity??1));
 const size=Math.min(135,Math.max(65,config.clockSize??100));
 const stretch=Math.min(450,Math.max(100,Number(config.clockStretch)||100));
 const offset=Math.min(120,Math.max(-20,Number(config.clockOffsetY)||0));
 const glyphs=useRef<SVGGElement>(null);
 const [bounds,setBounds]=useState({top:58,bottom:145});
 const ink=(alpha:number)=>alpha+(1-alpha)*Math.max(0,(opacity-1)/.8);
 const clockText=(clock ? `${String(config.hour12 ? clock.getHours()%12 || 12 : clock.getHours()).padStart(2,'0')}:${String(clock.getMinutes()).padStart(2,'0')}`:null)||"--:--";
 useEffect(()=>{
  let alive=true;
  const measure=()=>{if(!alive||!glyphs.current)return;try{
   const ctx=document.createElement("canvas").getContext("2d");
   const actualFamily=config.clockFollowGlobalFont?getComputedStyle(glyphs.current.querySelector("text")||glyphs.current).fontFamily:lockClockFont(config.clockFont);
   if(ctx){ctx.font=String(lockClockWeight(config))+" 110px "+actualFamily;const metrics=Array.from(clockText,d=>ctx.measureText(d));const ascent=Math.max(...metrics.map(m=>m.actualBoundingBoxAscent)),descent=Math.max(...metrics.map(m=>m.actualBoundingBoxDescent));if(Number.isFinite(ascent)&&ascent>0&&Number.isFinite(descent)){setBounds({top:142-Math.ceil(ascent)-1,bottom:142+Math.ceil(descent)+1});return}}
   const box=glyphs.current.getBBox();if(box.height>0&&Number.isFinite(box.y))setBounds({top:Math.floor(box.y)-1,bottom:Math.ceil(box.y+box.height)+1});
  }catch{}};
  measure();void document.fonts?.ready.then(measure);
  if(config.clockFollowGlobalFont){document.fonts?.addEventListener("loadingdone",measure);const observer=new MutationObserver(measure);observer.observe(document.head,{childList:true,subtree:true,characterData:true});return()=>{alive=false;observer.disconnect();document.fonts?.removeEventListener("loadingdone",measure)}}
  return()=>{alive=false};
 },[clockText,config.clockWeight,config.clockFont,config.clockFollowGlobalFont]);
 const glyphHeight=bounds.bottom-bounds.top;
 return <div className="phone-lock-clock" data-clock-font={config.clockFollowGlobalFont?"global":"apple"} data-clock-custom="true" style={{"--lock-clock-offset":`${offset}px`,"--lock-clock-ratio":360/(glyphHeight*stretch/100)} as CSSProperties}><div className="phone-lock-date">{clock?formatPhoneLockDate(clock, config):' '}</div><time aria-label={clockText} style={{width:`min(${size}%,calc(100% + 36px))`,position:"relative",left:"50%",transform:"translateX(-50%)",marginInline:0,opacity:Math.min(1,opacity)}}><svg viewBox={`0 ${bounds.top} 360 ${glyphHeight}`} preserveAspectRatio="none" role="img" aria-label={clockText}><defs><linearGradient id={glassId} x1="0" y1="0" x2="0.85" y2="1"><stop offset="0%" stopColor={config.clockTint || "#ffffff"} stopOpacity={ink(.93)}/><stop offset="23%" stopColor={config.clockTint || "#ffffff"} stopOpacity={ink(.5)}/><stop offset="48%" stopColor={config.clockTint || "#d8e5ef"} stopOpacity={ink(.19)}/><stop offset="72%" stopColor={config.clockTint || "#ffffff"} stopOpacity={ink(.3)}/><stop offset="100%" stopColor={config.clockTint || "#f2f7ff"} stopOpacity={ink(.76)}/></linearGradient><linearGradient id={glassId+'-edge'} x1="0" y1="0" x2="1" y2="1"><stop stopColor={config.clockTint || "#ffffff"} stopOpacity={ink(.95)}/><stop offset=".45" stopColor={config.clockTint || "#ffffff"} stopOpacity={ink(.13)}/><stop offset="1" stopColor={config.clockTint || "#e8f2ff"} stopOpacity={ink(.7)}/></linearGradient></defs><g ref={glyphs}>{Array.from(clockText, (digit, index) => <text style={{"--lock-clock-family":config.clockFollowGlobalFont?"var(--app-font-family,system-ui,sans-serif)":lockClockFont(config.clockFont),fontWeight:lockClockWeight(config)} as CSSProperties} key={index} x={[42, 118, 180, 242, 318][index]} y="142" textAnchor="middle" fill={`url(#${glassId})`} stroke={`url(#${glassId}-edge)`} strokeWidth=".65">{digit}</text>)}</g></svg></time></div>;
}

