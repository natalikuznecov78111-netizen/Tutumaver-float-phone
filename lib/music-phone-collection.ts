import {kvGet,kvSet,registerKvMigration} from './kv-db';
import type {MusicTrack} from './music-storage';
import {musicSource} from './qq-music-service';
const KEY='ai_phone_music_phone_collection_v1';registerKvMigration(KEY);
export const PHONE_MUSIC_UPDATED='phone-music-updated';
export function loadPhoneMusic():MusicTrack[]{try{const r=JSON.parse(kvGet(KEY)||'[]');return Array.isArray(r)?r.filter(x=>typeof x?.id==='string'&&typeof x.title==='string'):[];}catch{return [];}}
/** Only call after audio emits playing; queue additions and failed loads aren't listening. */
export function recordPhoneMusic(track:MusicTrack,at=new Date().toISOString()){const source=musicSource(track),copy={...track,source,lastPlayedAt:at};if(copy.coverUrl?.startsWith('blob:'))delete copy.coverUrl;kvSet(KEY,JSON.stringify([copy,...loadPhoneMusic().filter(t=>!(musicSource(t)===source&&t.id===track.id))].slice(0,1000)));window.dispatchEvent(new Event(PHONE_MUSIC_UPDATED));}
export function removePhoneMusic(id:string){kvSet(KEY,JSON.stringify(loadPhoneMusic().filter(t=>t.id!==id)));window.dispatchEvent(new Event(PHONE_MUSIC_UPDATED));}
