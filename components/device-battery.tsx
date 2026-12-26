'use client';
import {useEffect,useId,useState} from 'react';
import {observeDeviceBattery,type DeviceBattery} from '@/lib/device-battery';
export function DeviceBatteryIndicator(){
 const [battery,setBattery]=useState<DeviceBattery|null>(null);
 const id=useId().replace(/:/g,'');
 const clipId=id+'-battery-clip',maskId=id+'-battery-mask';
 useEffect(()=>observeDeviceBattery(setBattery),[]);
 return <svg viewBox="0 0 29 14" className="status-battery" role="img" aria-label={battery?`电量 ${battery.percent}%${battery.charging?'，充电中':''}`:'电量暂不可读'} fill="currentColor">
 <defs>
  <clipPath id={clipId}><rect width="26" height="14" rx="5"/></clipPath>
  <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="26" height="14">
   <rect width="26" height="14" fill="white"/>
   {battery&&<><text x={battery.charging?11:13} y="10.7" textAnchor="middle" fontFamily="Arial,sans-serif" fontSize="10.5" fontWeight="700" fill="black">{battery.percent}</text>{battery.charging&&<path fill="black" d="M22 2.6l-3.7 4.8h2.1l-1.1 4 4.5-5.7h-2.4z"/>}</>}
  </mask>
 </defs>
 <g clipPath={`url(#${clipId})`} mask={`url(#${maskId})`}>
  <rect width="26" height="14" opacity=".3"/>
  {battery&&<rect width={26*battery.percent/100} height="14" fill={battery.charging?"#34C759":battery.percent<=20?"#FF3B30":"currentColor"}/>}
 </g>
 <rect x="27.2" y="4.7" width="1.6" height="4.6" rx=".8" opacity=".3"/>
 </svg>
}
