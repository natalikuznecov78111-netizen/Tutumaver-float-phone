'use client';
import {useId} from 'react';
export function ImageSubjectControls({characterId,busy,includeUser,omitCharacter,mode,onUser,onOmit,onMode}:{characterId?:string;busy:boolean;includeUser:boolean;omitCharacter:boolean;mode:'solo'|'duo';onUser:(v:boolean)=>void;onOmit:(v:boolean)=>void;onMode:(v:'solo'|'duo')=>void}){
 const groupName=useId();
 return <div className="ti-subject-controls">
  <label className="ti-user-reference ti-hint"><input type="checkbox" checked={includeUser} disabled={busy} onChange={e=>{onUser(e.target.checked);if(e.target.checked)onOmit(false);}}/><span>参考当前 User 的提示词和参考图</span></label>
  {includeUser&&<div className="ti-subject-choices" role="radiogroup" aria-label="画面人物">
   <span className="ti-subject-heading">画面人物</span>
   <label className="ti-user-reference"><input type="radio" name={groupName} value="solo" checked={mode==='solo'||!characterId} disabled={busy} onChange={()=>onMode('solo')}/><span>User 单人</span></label>
   {characterId&&<label className="ti-user-reference"><input type="radio" name={groupName} value="duo" checked={mode==='duo'} disabled={busy} onChange={()=>onMode('duo')}/><span>User 与角色双人</span></label>}
  </div>}
  <label className="ti-user-reference ti-hint"><input type="checkbox" checked={omitCharacter} disabled={busy} onChange={e=>{onOmit(e.target.checked);if(e.target.checked)onUser(false);}}/><span>纯路人／场景（不使用 User 或角色参考）</span></label>
  <small className="ti-hint">{includeUser?(mode==='duo'&&characterId?'双人分别使用各自外貌。':'只使用 User 外貌，不加入角色。'):omitCharacter?'仅按画面描述生成路人或场景。':characterId?'未勾选时沿用当前角色外貌。':'未勾选时仅按画面描述生成。'}</small>
 </div>;
}
