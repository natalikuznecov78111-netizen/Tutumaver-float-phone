"use client";
import {useEffect,useMemo,useRef,useState} from "react";
import {Music2,SkipBack,SkipForward,Play,Pause,Star,Airplay} from "lucide-react";
import {useMusicPlayerOptional} from "@/lib/music-context";
import {alignMusicLyrics} from "@/lib/music-lyrics";
import {activeVinylLyric} from "@/lib/vinyl-lyrics";
import {getMusicControlBridge} from "@/lib/music-control-bridge";

const stamp=(n:number)=>{const s=Math.max(0,Math.floor(Number.isFinite(n)?n:0));return Math.floor(s/60)+":"+String(s%60).padStart(2,"0");};
export function LockMusicPlayer(){
 const player=useMusicPlayerOptional(),track=player?.currentTrack;
 const [large,setLarge]=useState(false),[draft,setDraft]=useState<number|null>(null);
 const pending=useRef<{id:string,value:number}|null>(null);
 const lines=useMemo(()=>alignMusicLyrics(track?.lyrics||"",track?.translatedLyrics||"").filter(l=>l.text),[track?.lyrics,track?.translatedLyrics]);
 const active=activeVinylLyric(lines,player?.currentTime||0);
 useEffect(()=>{pending.current=null;setDraft(null);},[track?.id]);
 if(!player||!track)return null;
 const duration=Number.isFinite(player.duration)&&player.duration>0?player.duration:Math.max(0,track.duration||0);
 const position=Math.max(0,Math.min(duration,draft??player.currentTime??0));
 const commit=()=>{const p=pending.current;pending.current=null;setDraft(null);if(p&&p.id===track.id&&(!getMusicControlBridge()||getMusicControlBridge()?.getState().currentTrack?.id===p.id))player.seek(p.value);};
 return <section className="lock-music-wrap" aria-label="锁屏音乐" onPointerDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}>
 {large&&track.coverUrl&&<button type="button" className="lock-music-large" aria-label="收起封面" onClick={()=>setLarge(false)}><img src={track.coverUrl} alt="专辑封面"/></button>}
 <div className="lock-music-card">
 <div className="lock-music-head"><button type="button" className="lock-music-cover" onClick={()=>setLarge(v=>!v)} aria-label="切换大封面">{track.coverUrl?<img src={track.coverUrl} alt="专辑封面"/>:<Music2/>}</button>
 <div className="lock-music-name"><strong>{track.title}</strong><span>{lines[active]?.text||track.artist||"未知歌手"}</span></div>
 <span className="lock-music-wave" data-playing={player.isPlaying} aria-hidden="true"><i/><i/><i/><i/><i/></span></div>
 <input type="range" className="lock-music-progress" aria-label="播放进度" min={0} max={duration||1} step={.1} value={position} disabled={!duration} style={{background:`linear-gradient(to right,#fff ${duration?position/duration*100:0}%,#ffffff35 0)`}} onPointerDown={e=>{e.stopPropagation();pending.current={id:track.id,value:position};}} onChange={e=>{const value=Number(e.currentTarget.value);pending.current={id:track.id,value};setDraft(value);}} onPointerUp={commit} onPointerCancel={()=>{pending.current=null;setDraft(null);}} onBlur={commit} onKeyUp={commit}/>
 <div className="lock-music-times"><span>{stamp(position)}</span><span>-{stamp(duration-position)}</span></div>
 <div className="lock-music-controls"><span className="lock-music-decoration" aria-hidden="true"><Star/></span><button type="button" aria-label="上一首" onClick={()=>player.prev()}><SkipBack fill="currentColor"/></button><button type="button" aria-label={player.isPlaying?"暂停":"播放"} onClick={()=>player.togglePlay()}>{player.isPlaying?<Pause fill="currentColor"/>:<Play fill="currentColor"/>}</button><button type="button" aria-label="下一首" onClick={()=>player.next()}><SkipForward fill="currentColor"/></button><span className="lock-music-decoration" aria-hidden="true"><Airplay/></span></div>
 </div></section>;
}
