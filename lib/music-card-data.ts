import {matchesMusic} from './music-matching';
import { loadAllTracks, type MusicTrack } from './music-storage';
import { findBestMatch, getNeteaseSongDetail } from './music-service';
import { updateMessageMediaData, loadChatMessages, type ChatMessage } from './chat-storage';

const bindings = new Map<string, Promise<MusicTrack | null>>();
function sameCardContent(a:ChatMessage,b:ChatMessage){
  return a.content===b.content&&(["musicTrackId","musicTitle","musicArtist","musicCoverUrl"] as const).every(key=>a.mediaData?.[key]===b.mediaData?.[key]);
}
export function musicCardFields(track: MusicTrack) {
  return { musicTrackId: track.id, musicTitle: track.title, musicArtist: track.artist,
    musicCoverUrl: track.coverUrl, musicDuration: track.duration, musicLastPosition: 0 };
}
/** Bind once to an exact song; never replace an already bound song with the player song. */
export function bindMusicCard(message: ChatMessage): Promise<MusicTrack | null> {
  const pending = bindings.get(message.id); if (pending) return pending;
  const work = (async () => {
    const latest = loadChatMessages(message.sessionId).find(m => m.id === message.id) || message;
    const d = latest.mediaData || {};
    const local = await loadAllTracks();
    const title = d.musicTitle || ''; if (!title && !d.musicTrackId) return null;
    const candidates = [{ title, artist: d.musicArtist || '' }];
    if (!d.musicArtist) {
      // Legacy cards used both singer - title and title - singer. Confirm against real results.
      const split = title.match(/^(.+?)\s+[-–—]\s+(.+)$/) || title.match(/^([^—–-]+)[—–-]([^—–-]+)$/);
      if (split) candidates.push({title:split[2].trim(),artist:split[1].trim()},{title:split[1].trim(),artist:split[2].trim()});
    }
    const matches=(t:string,a:string,titles:string[]=[],artists:string[]=[])=>candidates.some(c=>matchesMusic(t,a,c.title,c.artist,titles,artists));
    let track: MusicTrack | undefined;
    if (d.musicTrackId) {
      const source=local.find(t=>t.id===d.musicTrackId);
      track={...source,id:d.musicTrackId,title:d.musicTitle||source?.title||'未知歌曲',artist:d.musicArtist??source?.artist??'',
        coverUrl:d.musicCoverUrl||source?.coverUrl,duration:d.musicDuration||source?.duration||0,liked:source?.liked||false,addedAt:source?.addedAt||message.createdAt};
    } else {
      // Prefer the selected online platform; exact local matches are retained as fallback.
      for(const candidate of candidates){
        const result=await findBestMatch(candidate.title,candidate.artist);
        if(result?.qqTrack)track=result.qqTrack;
        else if(result?.localTrack)track=result.localTrack;
        else if(result?.neteaseResult){
          const n=result.neteaseResult;
          track={id:`netease_${n.id}`,source:"netease",title:n.name,artist:n.artists,coverUrl:n.coverUrl,duration:n.duration/1000,liked:false,addedAt:message.createdAt};
        }
        if(track)break;
      }
      if(!track)track=local.find(t=>matches(t.title,t.artist));

    }
    if (!track) return null;
    const onlineId = /^netease_(\d+)$/.exec(track.id)?.[1];
    if (onlineId && (!track.coverUrl || !track.duration || !track.artist)) {
      const detail = await getNeteaseSongDetail(Number(onlineId));
      if (detail) track = {...track, title:detail.name||track.title,artist:detail.artists||track.artist,coverUrl:track.coverUrl||detail.coverUrl,duration:track.duration||detail.duration||0};
    }
    const current = loadChatMessages(message.sessionId).find(m => m.id === message.id);
    if (!current || !sameCardContent(latest,current)) return null; // Deleted or edited while metadata was resolving.
    if (current.mediaData?.musicTrackId && current.mediaData.musicTrackId !== track.id) return null;
    updateMessageMediaData(message.id,{...current.mediaData,...musicCardFields(track), musicLastPosition:current.mediaData?.musicLastPosition||0});
    window.dispatchEvent(new CustomEvent('chat-messages-updated',{detail:{sessionId:message.sessionId}}));
    return track;
  })().catch(() => null).finally(() => bindings.delete(message.id));
  bindings.set(message.id,work); return work;
}

/** Persist only a verified playback replacement, and never overwrite a concurrently changed card. */
export function rebindPlayedMusicCard(message:ChatMessage,previousId:string,track:MusicTrack,position:number):boolean{
  const current=loadChatMessages(message.sessionId).find(m=>m.id===message.id);
  if(!current||current.mediaData?.musicTrackId!==previousId||!sameCardContent(message,current))return false;
  const old=current.mediaData;
  const saved=Math.max(0,Math.min(position,track.duration||position));
  updateMessageMediaData(message.id,{...old,...musicCardFields(track),musicLastPosition:saved});
  window.dispatchEvent(new CustomEvent('chat-messages-updated',{detail:{sessionId:message.sessionId}}));
  return true;
}

