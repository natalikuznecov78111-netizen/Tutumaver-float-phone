/** Presentation normalization only: preserve remix/live/version labels. */
export const musicName=(s:string)=>s.normalize('NFKC').toLocaleLowerCase().replace(/[‘’`]/g,"'").replace(/[“”]/g,'"').replace(/\s+/g,' ').trim();
// Tencent JOOX credits: https://www.joox.com/my-en/single/L2j_ijwufdkihmOv85Og5g%3D%3D
const ARTIST_ALIASES=[
 ['백예린','白艺潾','白藝潾','Yerin Baek','Baek Yerin','Baek Ye Rin'],
 ['라이즈','RIIZE'],['엔시티 위시','NCT WISH','NCT 위시'],
 ['엔시티','NCT'],['엔시티 127','NCT 127'],['엔시티 드림','NCT DREAM'],
 ['에스파','aespa'],['아이유','IU','李知恩'],['태연','TAEYEON','泰妍'],
 ['샤이니','SHINee'],['레드벨벳','Red Velvet'],['엑소','EXO'],
 ['방탄소년단','BTS'],['세븐틴','SEVENTEEN'],['뉴진스','NewJeans'],
 ['르세라핌','LE SSERAFIM'],['아이브','IVE'],['트와이스','TWICE'],
 ['블랙핑크','BLACKPINK'],['스트레이 키즈','Stray Kids'],
 ['데이식스','DAY6'],['투모로우바이투게더','TOMORROW X TOGETHER','TXT']
];
export function musicArtistNames(name:string,aliases:string[]=[]){const names=new Set([name,...aliases].flatMap(v=>[v,...v.split(/[\/、&,]/)]).map(musicName).filter(Boolean));for(const group of ARTIST_ALIASES){const ns=group.map(musicName);if(ns.some(n=>names.has(n)))ns.forEach(n=>names.add(n));}return names;}
export function matchesMusic(title:string,artist:string,wantedTitle:string,wantedArtist='',titleAliases:string[]=[],artistAliases:string[]=[]){if(![title,...titleAliases].some(t=>musicName(t)===musicName(wantedTitle)))return false;if(!wantedArtist.trim())return true;const actual=musicArtistNames(artist,artistAliases);return wantedArtist.split(/[\/、&]/).filter(s=>s.trim()).every(part=>[...musicArtistNames(part)].some(n=>actual.has(n)));}
