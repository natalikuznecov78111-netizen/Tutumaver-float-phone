export type MusicLyricLine={time:number;text:string;translation?:string};
export function parseMusicLyrics(lrc:string):MusicLyricLine[]{const offset=Number(lrc.match(/\[offset:([+-]?\d+)\]/i)?.[1]||0)/1000,lines:MusicLyricLine[]=[];for(const row of lrc.split(/\r?\n/)){const stamps=[...row.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)],text=row.replace(/\[[^\]]*\]/g,'').trim();for(const m of stamps)lines.push({time:Number(m[1])*60+Number(m[2])+offset,text});}return lines.sort((a,b)=>a.time-b.time);}
export function alignMusicLyrics(original:string,translated:string):MusicLyricLine[]{
 const raw=parseMusicLyrics(original),lines:MusicLyricLine[]=[];
 const chinese=(text:string)=>/[\u3400-\u9fff]/.test(text)&&!/[\u3040-\u30ff\uac00-\ud7af]/.test(text);
 // Some providers place original and Chinese on separate rows with the same timestamp.
 for(const row of raw){const previous=lines[lines.length-1];if(previous&&previous.time===row.time&&row.text&&previous.text&&chinese(row.text)!==chinese(previous.text)){
  if(chinese(row.text)){previous.translation=row.text;}else{previous.translation=previous.text;previous.text=row.text;}
 }else lines.push({...row});}
 const translations=parseMusicLyrics(translated);let j=0;
 return lines.map(line=>{while(j+1<translations.length&&Math.abs(translations[j+1].time-line.time)<Math.abs(translations[j].time-line.time))j++;const t=translations[j];return {...line,...(t&&Math.abs(t.time-line.time)<=.6&&t.text&&t.text!==line.text?{translation:t.text}:{})};});
}
