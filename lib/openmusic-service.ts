// Opt-in OpenMusic connection. Never reuse credentials from older providers.
import {kvGet,kvSet,registerKvMigration} from './kv-db';
const KEY='ai_phone_openmusic_config_v1';
registerKvMigration(KEY);
export type OpenMusicConfig={baseUrl:string;token:string;enabled:boolean};
export type OpenMusicServer='netease'|'tencent';
type Row=Record<string,any>;
export function loadOpenMusicConfig():OpenMusicConfig{
 try{const d=JSON.parse(kvGet(KEY)||'{}');return {baseUrl:typeof d.baseUrl==='string'?d.baseUrl:'',token:typeof d.token==='string'?d.token:'',enabled:d.enabled===true};}catch{return {baseUrl:'',token:'',enabled:false};}
}
function normalize(config:OpenMusicConfig):OpenMusicConfig{
 const baseUrl=config.baseUrl.trim().replace(/\/+$/,'');const token=config.token.trim();
 if(config.enabled||baseUrl){let u:URL;try{u=new URL(baseUrl);}catch{throw Error('请填写有效的 OpenMusic HTTPS 地址');}
 if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)throw Error('请填写不带凭证或查询参数的 HTTPS 地址');}
 if(config.enabled&&!token)throw Error('请填写 OpenMusic API Token');
 if(/[\r\n]/.test(token))throw Error('Token 格式不正确');
 return {baseUrl,token,enabled:config.enabled};
}
export function saveOpenMusicConfig(config:OpenMusicConfig){kvSet(KEY,JSON.stringify(normalize(config)));window.dispatchEvent(new Event('music-source-updated'));}
export function openMusicEnabled(){const c=loadOpenMusicConfig();return c.enabled&&!!c.baseUrl&&!!c.token;}
export async function openMusicRequest(server:OpenMusicServer,type:string,id?:string|number,params:Record<string,string|number>={},options:{library?:boolean;signal?:AbortSignal;config?:OpenMusicConfig}={}):Promise<any>{
 const c=normalize(options.config||loadOpenMusicConfig());if(!c.enabled)throw Error('OpenMusic 未启用');
 const url=new URL(c.baseUrl+(options.library?'/rabbit/library':'/api'));
 url.searchParams.set('server',server);url.searchParams.set('type',type);if(id!==undefined)url.searchParams.set('id',String(id));
 for(const [k,v] of Object.entries(params)){if(!['server','type','id','redirect','cookie','token'].includes(k))url.searchParams.set(k,String(v));}
 const ctl=new AbortController(),abort=()=>ctl.abort();options.signal?.addEventListener('abort',abort,{once:true});if(options.signal?.aborted)abort();const timer=setTimeout(abort,60000);
 try{const r=await fetch(url,{headers:{Authorization:'Bearer '+c.token},credentials:'omit',redirect:'error',cache:'no-store',signal:ctl.signal});
 if(!r.ok){let code='';try{const d=await r.json();if(typeof d.code==='string'&&/^[A-Z0-9_]{1,80}$/.test(d.code))code=d.code;}catch{}const messages:Record<string,string>={
 MUSIC_URL_UNAVAILABLE:'暂时无法播放这首歌，请重试',
 MUSIC_ACCOUNT_UNAVAILABLE:'音乐账号暂不可用，请检查登录状态',
 MUSIC_ACCOUNT_INVALID:'音乐账号登录已失效，请重新登录',
 MUSIC_VERIFICATION_REQUIRED:'音乐账号需要验证，请前往管理后台',
 OPENMUSIC_AUTH_REQUIRED:'音乐服务授权失败，请检查 Token 及授权设置',
 OPENMUSIC_REPLAY:'音乐服务授权失败，请重试',
 UPSTREAM_TIMEOUT:'音乐服务响应超时，请稍后重试',
 UPSTREAM_REQUEST_FAILED:'音乐平台请求失败，请稍后重试',
 RABBIT_LIBRARY_FORBIDDEN:'暂无音乐资料库权限，请检查 Token 设置',
 RABBIT_ACCOUNT_NOT_SELECTED:'音乐账号暂不可用，请检查登录及账号选择'
 };const fallback=r.status===401?'音乐服务授权失败，请检查 Token 及授权设置':type==='url'?'暂时无法播放这首歌，请重试':type==='search'?'搜索失败，请重试':type==='lrc'?'歌词加载失败，请重试':type==='comments'?'评论加载失败，请重试':'音乐数据加载失败，请重试';const error=Object.assign(new Error(messages[code]||fallback),{status:r.status,code});console.warn('[OpenMusic]',server,type,'HTTP',r.status,code);throw error;}
 const value=await r.json();if(!options.config&&JSON.stringify(c)!==JSON.stringify(normalize(loadOpenMusicConfig())))throw Error('音乐服务已切换，请重新加载');return value;
 }catch(e){if(ctl.signal.aborted)throw Error(options.signal?.aborted?'已取消音乐请求':'音乐服务响应超时，请重试');if(e instanceof TypeError)throw Error('音乐服务连接失败，请检查网络后重试');if(type!=='url'&&!options.signal?.aborted&&!options.config)window.dispatchEvent(new CustomEvent('music-service-error',{detail:e instanceof Error?e.message:'OpenMusic 请求失败'}));throw e;}finally{clearTimeout(timer);options.signal?.removeEventListener('abort',abort);}
}
export function openMusicLibrary(server:OpenMusicServer,type:string,id?:string|number,params:Record<string,string|number>={}){return openMusicRequest(server,type,id,params,{library:true});}
export function openMusicSongId(row:Row,server:OpenMusicServer,base=loadOpenMusicConfig().baseUrl):string{
 const valid=(s:string)=>server==='netease'?/^\d{1,20}$/.test(s):/^[a-zA-Z0-9]{1,80}$/.test(s);
 for(const value of [row.songmid,row.mid,row.id,row.url,row.lrc]){
 const raw=String(value??'');if(valid(raw))return raw;
 try{const u=new URL(raw);if(u.origin===new URL(base).origin&&u.searchParams.get('server')===server&&['url','lrc'].includes(u.searchParams.get('type')||'')){const id=u.searchParams.get('id')||'';if(valid(id))return id;}}catch{}
 }
 return '';
}
export function openMusicCover(value:unknown):string{if(typeof value!=='string')return '';try{const u=new URL(value.replace(/^http:\/\//,'https://').replace(/^\/\//,'https://'));if(u.protocol!=='https:'||u.username||u.password||u.searchParams.has('token')||u.searchParams.get('type')==='pic')return '';return u.href;}catch{return '';}}
export type OpenMusicSong={id:string;title:string;artist:string;album:string;cover:string;duration:number;numericId?:string};
export function mapOpenMusicSong(r:Row,server:OpenMusicServer,library=false):OpenMusicSong|null{
 if(!r||typeof r!=='object')return null;const id=openMusicSongId(r,server);const title=String(r.title||r.name||'');if(!id||!title)return null;
 return {id,title,artist:String(r.artist||r.author||''),album:String(r.album||''),cover:openMusicCover(r.cover||r.pic),duration:Math.max(0,Number(r.duration)||0)/(library?1:1000),numericId:r.numericId?String(r.numericId):undefined};
}
export function openMusicSongs(value:unknown,server:OpenMusicServer,library=false):OpenMusicSong[]{
 if(!Array.isArray(value))throw Error('OpenMusic 歌曲列表格式不正确');const songs=value.map(r=>mapOpenMusicSong(r,server,library)).filter((r):r is OpenMusicSong=>r!==null);if(value.length&&!songs.length)throw Error('OpenMusic 歌曲 ID 无法识别');return songs;
}
export async function openMusicSearch(server:OpenMusicServer,query:string,limit=30,signal?:AbortSignal){return openMusicSongs(await openMusicRequest(server,'search',query,{limit},{signal}),server).slice(0,limit);}
export async function openMusicPlay(server:OpenMusicServer,id:string|number){const r=await openMusicRequest(server,'url',id,{quality:'standard'});const url=openMusicCover(r?.url);if(!url)throw Error('暂时无法播放这首歌，请重试');return {url,preview:r.preview===true||r.trial===true||!!r.freeTrialInfo||r.quality==='preview'||r.quality==='试听',duration:Number(r.duration)||0};}
export async function openMusicLyrics(server:OpenMusicServer,id:string|number){const r=await openMusicRequest(server,'lrc',id,{format:'json'});return {lyrics:typeof r?.lyric==='string'?r.lyric:'',translatedLyrics:typeof r?.translation==='string'?r.translation:''};}
export async function openMusicProfile(server:OpenMusicServer,config?:OpenMusicConfig){return openMusicRequest(server,'profile',undefined,{}, {library:true,config});}

/** QQ playback uses MID; comments use the numeric song ID. Resolve only on demand. */
export async function openMusicQQComments(mid:string,numericId?:string,sort:'hot'|'new'='hot',offset=0,cursor=''){
 let id=numericId||'';
 if(!/^\d{1,20}$/.test(id)){
   const rows=openMusicSongs(await openMusicRequest('tencent','song',mid),'tencent');
   id=rows.find(row=>row.id===mid)?.numericId||'';
 }
 if(!/^\d{1,20}$/.test(id))throw Error('暂时无法获取这首歌的评论编号');
 const result=await openMusicLibrary('tencent','comments',id,{sort,limit:20,offset,cursor,resourceType:'song'});
 if(!Array.isArray(result.items))throw Error('QQ 评论返回格式不正确');
 return {items:result.items as Row[],total:Number(result.total)||0,numericId:id,more:!!result.more&&!!result.nextCursor,nextCursor:String(result.nextCursor||'')};
}

export async function openMusicLibraryAll(server:OpenMusicServer,type:string,id?:string|number,params:Record<string,string|number>={}){
 const items:Row[]=[],seen=new Set<string>();
 for(let offset=0;offset<=10000;offset+=100){
  const page=await openMusicLibrary(server,type,id,{...params,offset,limit:100});
  if(!Array.isArray(page.items))throw Error('OpenMusic 资料库格式不正确');
  let added=0;for(const row of page.items){const key=String(row.id||'');if(key&&!seen.has(key)){seen.add(key);items.push(row);added++;}}
  if(!page.more)return items;
  if(!added)throw Error('OpenMusic 分页未推进，请稍后重试');
 }
 throw Error('OpenMusic 资料库超过本次读取上限');
}
