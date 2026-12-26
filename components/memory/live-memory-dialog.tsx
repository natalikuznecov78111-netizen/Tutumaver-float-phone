"use client";
import {useState,useEffect,useRef} from "react";
import {X,Check,Pencil,RefreshCw} from "lucide-react";
import {liveMemorySections,generateLiveMemory,editLiveMemory,syncLiveMemory,type LiveMemoryPlatform} from "@/lib/live-memory-sync";
import {YTB_UPDATED} from "@/lib/ytb-storage";
import {WEV_UPDATED_EVENT} from "@/lib/weverse-storage";
import styles from "./live-memory-dialog.module.css";
const labels={missing:"未生成",pending:"待同步",synced:"已同步",changed:"待更新"};
export function LiveMemoryDialog({platform,id,title,onClose}:{platform:LiveMemoryPlatform;id:string;title:string;onClose:()=>void}){
 const [rows,setRows]=useState(()=>liveMemorySections(platform,id));
 const [selected,setSelected]=useState(rows[0]?.characterId||"");
 const [editing,setEditing]=useState<string|null>(null),[draft,setDraft]=useState("");
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const lock=useRef(false);
 const reload=()=>setRows(liveMemorySections(platform,id));
 useEffect(()=>{const update=()=>reload();window.addEventListener(YTB_UPDATED,update);window.addEventListener(WEV_UPDATED_EVENT,update);return()=>{window.removeEventListener(YTB_UPDATED,update);window.removeEventListener(WEV_UPDATED_EVENT,update);};},[platform,id]);
 const people=[...new Map(rows.map(r=>[r.characterId,r.name])).entries()];
 const active=people.some(([key])=>key===selected)?selected:people[0]?.[0];
 const visible=rows.filter(r=>r.characterId===active);
 const missing=visible.some(r=>r.status==="missing");
 const pending=rows.some(r=>r.status==="pending"||r.status==="changed");
 const operate=async(fn:()=>Promise<void>|void)=>{if(lock.current)return;lock.current=true;setBusy(true);setNotice("");try{await fn();}catch(e){setNotice(e instanceof Error?e.message:String(e));}finally{reload();lock.current=false;setBusy(false);}};
 return <div className={styles.mask} data-platform={platform} onClick={()=>{if(!busy&&!editing)onClose();}}><section className={styles.dialog} role="dialog" aria-modal="true" aria-label="直播记忆摘要" onClick={e=>e.stopPropagation()}>
 <header className={styles.header}><h2>直播记忆摘要</h2><button type="button" aria-label="关闭" disabled={busy||!!editing} onClick={onClose}><X size={19}/></button></header>
 <div className={styles.subtitle} title={title}>{title}</div>
 <div className={styles.body}>
 {people.length>1&&<div className={styles.people} aria-label="选择角色">{people.map(([key,name])=><button type="button" key={key} aria-pressed={key===active} disabled={busy||!!editing} onClick={()=>setSelected(key)}><span className={styles.radio}>{key===active&&<Check size={11}/>}</span><span className={styles.name}>{name}</span></button>)}</div>}
 {!rows.length&&<p className={styles.hint}>本场没有可总结的角色经历。</p>}
 {people.length===1&&<p className={styles.role}>{people[0][1]}</p>}
 {visible.map(row=><article className={styles.section} key={row.key}>
 <div className={styles.sectionHeader}><strong>{row.label}</strong><span data-state={row.status}>{labels[row.status]}</span>{row.status!=="missing"&&editing!==row.key&&<button type="button" aria-label={"编辑"+row.label} disabled={busy||!!editing} onClick={()=>{setEditing(row.key);setDraft(row.cache?.content||"");}}><Pencil size={15}/></button>}</div>
 {editing===row.key?<><textarea aria-label="编辑摘要" value={draft} onChange={e=>setDraft(e.target.value)} maxLength={10000}/><div className={styles.editActions}><button type="button" onClick={()=>setEditing(null)}>取消</button><button type="button" className={styles.primary} disabled={!draft.trim()||busy} onClick={()=>void operate(()=>{editLiveMemory(platform,id,row.key,draft);setEditing(null);setNotice("摘要已保存，待同步");})}>保存修改</button></div></>:<p className={styles.content}>{row.status==="missing"?"尚未生成有效摘要。":row.cache?.content}</p>}
 </article>)}
 {notice&&<p className={styles.notice} role="status">{notice}</p>}
 <p className={styles.hint}>生成或编辑不会自动同步。已同步的旧版本在重新同步前保持不变。</p>
 </div>
 <footer className={styles.footer}><button type="button" disabled={busy||!!editing||!active} onClick={()=>void operate(async()=>{await generateLiveMemory(platform,id,active,!missing);setNotice("摘要已生成，请查看后同步");})}><RefreshCw size={15}/>{busy?"处理中…":missing?"生成摘要":"重新生成"}</button><button type="button" className={styles.primary} disabled={busy||!!editing||!pending} onClick={()=>void operate(()=>{const result=syncLiveMemory(platform,id);setNotice("已同步 "+result.synced+" 段"+(result.missing?"，另有 "+result.missing+" 段待生成":""));})}>同步本场</button></footer>
 </section></div>;
}
export function LiveMemoryDeleteDialog({title,onClose,onConfirm}:{title:string;onClose:()=>void;onConfirm:()=>void}){
 return <div className={styles.mask} data-platform="weverse" onClick={onClose}><section className={styles.dialog} role="dialog" aria-modal="true" aria-label="删除直播回放" onClick={e=>e.stopPropagation()}><header className={styles.header}><h2>删除直播回放？</h2><button type="button" aria-label="关闭" onClick={onClose}><X size={19}/></button></header><div className={styles.body}><p className={styles.content}>删除「{title}」及直接关联的短期记忆。</p><p className={styles.hint}>已提炼的长期记忆和其他衍生记忆不会自动修改，如有需要，请前往资料库手动调整。</p></div><footer className={styles.footer}><button type="button" onClick={onClose}>取消</button><button type="button" className={styles.danger} onClick={onConfirm}>确认删除</button></footer></section></div>;
}
