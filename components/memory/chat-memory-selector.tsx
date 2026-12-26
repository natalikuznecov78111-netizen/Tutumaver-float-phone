"use client";
import { useEffect, useMemo, useState } from 'react';
import { Check, X } from 'lucide-react';
import { chatMemoryRows, draftChatMemory, filterChatMemoryRows, localChatDay, memorySelectionSessions } from '@/lib/chat-memory-selection';
import type { MemoryEntry } from '@/lib/memory-types';

export function ChatMemorySelector({characterId,onClose,onDraft,onNotice}:{characterId:string;onClose:()=>void;onDraft:(draft:MemoryEntry)=>void;onNotice:(text:string)=>void}) {
  const sessions = memorySelectionSessions(characterId);
  const [sessionId,setSessionId] = useState(sessions[0]?.id || '');
  const [from,setFrom] = useState(''), [to,setTo] = useState('');
  const [dates,setDates] = useState<string[]>([]), [mode,setMode] = useState<'range'|'dates'>('range');
  const [revision,setRevision] = useState(0), [busy,setBusy] = useState(false);
  useEffect(()=>{const fn=()=>setRevision(v=>v+1);const events=['chat-messages-updated','chat-message-pushed','chat-messages-deleted','chat-response-batch-replaced'];events.forEach(e=>window.addEventListener(e,fn));return()=>events.forEach(e=>window.removeEventListener(e,fn));},[]);
  const rows = useMemo(()=>chatMemoryRows(characterId,sessionId),[characterId,sessionId,revision]);
  const selected = filterChatMemoryRows(rows,mode==='range'?from:'',mode==='range'?to:'',mode==='dates'?dates:[]);
  const valid = mode==='range' || dates.length>0;
  const preview = valid ? selected : [];
  const submit = async()=>{if(busy||!preview.length)return;setBusy(true);const snapshot=preview.map(r=>({...r}));try{onDraft(await draftChatMemory(characterId,snapshot));}catch(e){onNotice(String(e instanceof Error?e.message:e));}finally{setBusy(false);}};
  const fieldStyle = {display:'grid',gridTemplateColumns:'4.4em minmax(0,1fr)',alignItems:'center',gap:8,textAlign:'left' as const,fontWeight:400};
  const inputStyle = {width:'100%',minWidth:0,padding:'7px 9px',height:'auto',boxSizing:'border-box' as const};
  const compactButton = {flex:1,minWidth:0,padding:'7px 8px',minHeight:32,boxShadow:'none',whiteSpace:'nowrap' as const};
  return (
    <div className="modal-overlay" data-ui="modal" onClick={()=>{if(!busy)onClose();}}>
      <div className="modal-dialog memory-chat-picker" data-ui="modal-dialog" role="dialog" aria-modal="true" aria-label="选择 Chat 记录"
        style={{width:'min(94%,560px)',maxWidth:560,height:'86%',maxHeight:'86%',display:'flex',flexDirection:'column',alignItems:'stretch',textAlign:'left',padding:16,gap:10,overflow:'hidden'}}
        onClick={e=>e.stopPropagation()}>
        <div className="modal-header" data-ui="modal-header"
          style={{display:'grid',gridTemplateColumns:'28px minmax(0,1fr) 28px',alignItems:'center',gap:4,padding:'0 0 4px',width:'100%'}}>
          <span aria-hidden="true"/>
          <h3 className="modal-title" style={{textAlign:'center'}}>选择 Chat 记录</h3>
          <button className="modal-header-btn modal-header-btn-muted" aria-label="关闭" disabled={busy} onClick={onClose}><X size={18}/></button>
        </div>
        <div className="modal-body" data-ui="modal-body"
          style={{display:'flex',flexDirection:'column',gap:8,minHeight:0,overflowY:'auto',overflowX:'hidden',textAlign:'left'}}>
          <div className="ts-13" style={{display:'flex',flexDirection:'column',gap:6,flexShrink:0}}>
            <label style={fieldStyle}><span>会话</span><select className="ui-input" style={inputStyle} disabled={busy} value={sessionId}
              onChange={e=>{setSessionId(e.target.value);setDates([]);}}>
              {sessions.map(s=><option key={s.id} value={s.id}>{s.isGroup?s.groupName||'群聊':'私聊'}</option>)}
            </select></label>
            <div style={{display:'flex',gap:6}}>
              <button className={'ui-btn '+(mode==='range'?'ui-btn-primary':'ui-btn-ghost')} style={compactButton} disabled={busy} aria-pressed={mode==='range'} onClick={()=>setMode('range')}>连续时间</button>
              <button className={'ui-btn '+(mode==='dates'?'ui-btn-primary':'ui-btn-ghost')} style={compactButton} disabled={busy} aria-pressed={mode==='dates'} onClick={()=>setMode('dates')}>选择日期</button>
            </div>
            {mode==='range' ? <div style={{display:'grid',gap:6}}>
              <label style={fieldStyle}><span>起始时间</span><input aria-label="起始时间（不填不限）" className="ui-input" style={inputStyle} type="datetime-local" value={from} disabled={busy} onChange={e=>setFrom(e.target.value)}/></label>
              <label style={fieldStyle}><span>结束时间</span><input aria-label="结束时间（不填不限）" className="ui-input" style={inputStyle} type="datetime-local" value={to} disabled={busy} onChange={e=>setTo(e.target.value)}/></label>
              <span className="ts-11 text-secondary" style={{fontWeight:400}}>时间留空表示不限。</span>
            </div> : <div style={{display:'flex',gap:6,flexWrap:'wrap',maxHeight:90,overflowY:'auto'}}>
              {[...new Set(rows.map(r=>localChatDay(r.at)))].map(day=><button className="ui-btn" style={{padding:'5px 8px',minHeight:28,boxShadow:'none'}} key={day} disabled={busy} aria-pressed={dates.includes(day)}
                onClick={()=>setDates(prev=>prev.includes(day)?prev.filter(d=>d!==day):[...prev,day])}>{dates.includes(day)&&<Check size={14}/>} {day}</button>)}
            </div>}
          </div>
          <div className="ts-12 text-secondary" style={{display:'flex',alignItems:'baseline',justifyContent:'space-between',gap:6,flexWrap:'wrap',fontWeight:400,flexShrink:0}}>
            <span>对话预览</span><span>{preview.length} 条消息</span>
          </div>
          <div aria-label="所选对话预览" className="mem-tl-chat-group" style={{overflowY:'auto',overflowX:'hidden',minHeight:112,flex:'1 1 240px',margin:0,padding:10,overscrollBehavior:'contain',textAlign:'left'}}>
            {preview.length ? preview.map((r,i)=><div key={r.id} style={{display:'flex',flexDirection:'column',flexShrink:0,minWidth:0}}>
              {(i===0||localChatDay(preview[i-1].at)!==localChatDay(r.at))&&<div className="ts-11 text-secondary" style={{textAlign:'center',padding:'4px 0 9px',fontWeight:400}}>{localChatDay(r.at)}</div>}
              <div className={'mem-tl-bubble '+(r.isUser?'mem-tl-bubble-r':'mem-tl-bubble-l')}>
                <span className="mem-tl-bubble-name">{r.speaker} <span className="mem-tl-bubble-ts">{new Date(r.at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</span></span>
                <div className="mem-tl-bubble-body"><div className="mem-tl-bubble-text">{r.text}</div></div>
              </div>
            </div>) : <span className="ts-13 text-secondary" style={{padding:12,textAlign:'center'}}>所选范围没有有效消息</span>}
          </div>
          <span className="ts-11 text-secondary" style={{fontWeight:400,lineHeight:1.5,flexShrink:0}}>预览不调用 API；生成后可编辑保存，不改变自动总结进度。</span>
        </div>
        <div className="modal-footer memory-chat-picker-footer" data-ui="modal-footer" style={{flexShrink:0}}>
          <button className="ui-btn" disabled={busy} onClick={onClose}>取消</button>
          <button className="ui-btn ui-btn-primary" disabled={busy||!preview.length} onClick={submit}>{busy?'生成草稿中…':'生成总结草稿'}</button>
        </div>
      </div>
    </div>
  );
}
