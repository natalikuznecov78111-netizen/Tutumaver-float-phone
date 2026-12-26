/** Explicit material opacity is independent of a palette colour's existing alpha. */
export function glassMaterialFill(overrides:Record<string,string>,night:boolean):string|null {
 const raw=overrides["--widget-glass-tint"];
 const clarityRaw=parseFloat(overrides["--widget-glass-clarity"]||"0");
 const clarity=Number.isFinite(clarityRaw)?Math.max(0,Math.min(1,clarityRaw/100)):0;
 if((raw===undefined||!Number.isFinite(parseFloat(raw)))&&!clarity)return null;
 const amount=Math.max(0,Math.min(80,Number.isFinite(parseFloat(raw||""))?parseFloat(raw!):20))*(1-.9*clarity);
 const color=overrides["--c-home-card"]||(night?"rgb(24,26,32)":"rgb(255,255,255)");
 const hex=/^#([0-9a-f]{3,8})$/i.exec(color.trim());
 let opaque=color;
 if(hex&&[3,4,6,8].includes(hex[1].length)){
  const value=hex[1];opaque='#'+(value.length<5?value.slice(0,3).split('').map(c=>c+c).join(''):value.slice(0,6));
 }else{
  const rgb=/^rgba?\(\s*([^)]*)\)$/i.exec(color.trim());
  if(rgb){const channels=rgb[1].split('/')[0].split(/[\s,]+/).filter(Boolean).slice(0,3);if(channels.length===3)opaque='rgb('+channels.join(',')+')';}
 }
 return `color-mix(in srgb, ${opaque} ${amount}%, transparent)`;
}
