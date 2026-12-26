import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function decodeXml(text: string) {
  return text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)));
}

export async function GET(request: Request) {
  try {
    const japanese = new URL(request.url).searchParams.get("language") === "ja";
    const response = await fetch(japanese ? "https://news.google.com/rss?hl=ja&gl=JP&ceid=JP:ja" : "https://news.google.com/rss?hl=ko&gl=KR&ceid=KR:ko", {
      signal: AbortSignal.timeout(4500), cache: "no-store", headers: { "User-Agent": "ii-phone/1.0 (Korean forum context)" },
    });
    if (!response.ok) throw new Error(`RSS ${response.status}`);
    const xml = await response.text();
    const now=Date.now();
    const titles = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].flatMap(match=>{
      const date=Date.parse(match[1].match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1]||'');
      const title=match[1].match(/<title>([\s\S]*?)<\/title>/)?.[1];
      return title&&Number.isFinite(date)&&date<=now&&date>=now-7*86400000?[`${new Date(date).toISOString().slice(0,10)} ${decodeXml(title).replace(/<[^>]+>/g,'').trim()}`]:[];
    }).slice(0,12);
    return NextResponse.json({ titles, fetchedAt: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ titles: [], fetchedAt: null }, { headers: { "Cache-Control": "no-store" } });
  }
}
