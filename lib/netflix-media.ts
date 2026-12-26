export type NetflixCue = { start: number; end: number; text: string };
export type NetflixFrame = { at: number; url: string };
const files = new Map<string, File>();
const subtitleFiles=new Map<string,NetflixCue[]>();
export function attachNetflixSubtitles(episodeId:string,cues:NetflixCue[]){subtitleFiles.set(episodeId,cues);}
export function netflixSubtitles(episodeId:string){return subtitleFiles.get(episodeId)||[];}
export function releaseNetflixSubtitles(episodeId?:string){if(episodeId)subtitleFiles.delete(episodeId);else subtitleFiles.clear();}
export function attachNetflixFile(episodeId: string, file: File) { files.set(episodeId, file); }
export function netflixFile(episodeId: string) { return files.get(episodeId); }
export function releaseNetflixFile(episodeId?: string) { if (episodeId) files.delete(episodeId); else files.clear();releaseNetflixSubtitles(episodeId); }
export function validNetflixUrl(text: string): string {
  const url = new URL(text); if (!['http:', 'https:'].includes(url.protocol)) throw Error('请输入 HTTP 或 HTTPS 的 MP4 视频直链'); return url.href;
}
function cueTime(text: string): number {
  const parts = text.trim().replace(',', '.').split(':').map(Number);
  return parts.reduce((n, part) => n * 60 + part, 0);
}
function cleanCue(text: string): string { return text.replace(/\{[^}]*\}/g, '').replace(/<[^>]*>/g, '').replace(/\\[Nn]/g, '\n').trim(); }
export function parseNetflixSubtitles(raw: string): NetflixCue[] {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r/g, '');
  const cues: NetflixCue[] = [];
  if (/^Dialogue\s*:/mi.test(text)) {
    let format = ['layer','start','end','style','name','marginl','marginr','marginv','effect','text'];
    let events = false;
    for (const line of text.split('\n')) {
      if (/^\[Events\]/i.test(line)) { events = true; continue; }
      if (/^\[/.test(line)) events = false;
      if (events && /^Format:/i.test(line)) format = line.slice(line.indexOf(':') + 1).split(',').map(x => x.trim().toLowerCase());
      if (!/^Dialogue\s*:/i.test(line)) continue;
      const values = line.slice(line.indexOf(':') + 1).split(',');
      const ti = format.indexOf('text');
      if (ti < 0) continue;
      cues.push({ start: cueTime(values[format.indexOf('start')] || ''), end: cueTime(values[format.indexOf('end')] || ''), text: cleanCue(values.slice(ti).join(',')) });
    }
  } else {
    for (const block of text.split(/\n\s*\n/)) {
      const lines = block.split('\n'); const index = lines.findIndex(l => l.includes('-->'));
      if (index < 0) continue;
      const [start, end] = lines[index].split('-->').map(x => x.trim().split(/\s/)[0]);
      cues.push({ start: cueTime(start), end: cueTime(end), text: cleanCue(lines.slice(index + 1).join('\n')) });
    }
  }
  return cues.filter(c => Number.isFinite(c.start) && Number.isFinite(c.end) && c.end > c.start && c.text).sort((a,b) => a.start - b.start);
}
export function netflixSubtitleBetween(cues:NetflixCue[],from:number,to:number):string{return [...new Set(cues.filter(c=>c.start<=to&&c.end>=from).map(c=>c.text))].join('\n');}
export function netflixSubtitleAt(cues: NetflixCue[], at: number): string { return cues.filter(c => c.start <= at && c.end >= at).map(c => c.text).join('\n'); }
export function captureNetflixFrame(video: HTMLVideoElement, width: number): NetflixFrame {
  if(video.seeking)throw Error('视频正在跳转，请等待画面加载后再发送');
  if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) throw Error('当前视频还没有可读取的画面，请等待播放，或更换可解码的视频');
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(video.videoWidth, Math.max(240, Math.min(1280, width)));
  canvas.height = Math.max(1, Math.round(video.videoHeight * canvas.width / video.videoWidth));
  try { const ctx = canvas.getContext('2d'); if (!ctx) throw Error('无法建立画布'); ctx.drawImage(video, 0, 0, canvas.width, canvas.height); const url=canvas.toDataURL('image/jpeg', .85);if(!/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+=*$/.test(url))throw Error('视频画面未成功编码');return { at: video.currentTime, url }; }
  catch { throw Error('无法读取视频画面；直链需要允许跨域访问，本地文件需要浏览器支持其编码'); }
  finally { canvas.width = 0; canvas.height = 0; }
}
