import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export function isPublicApiAddress(address: string): boolean {
    if (isIP(address) === 4) {
        const [a,b,c] = address.split(".").map(Number);
        return !(a === 0 || a === 10 || a === 127 || a >= 224
            || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
            || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
            || (a === 192 && b === 0 && (c === 0 || c === 2))
            || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100)))
            || (a === 203 && b === 0 && c === 113));
    }
    // Only global unicast IPv6; exclude documentation and IPv4 transition ranges.
    if (isIP(address) === 6) {
        const parts = address.toLowerCase().split(":");
        const first = parseInt(parts[0],16), second = parseInt(parts[1] || "0",16);
        return first >= 0x2000 && first <= 0x3fff && first !== 0x2002
            && !(first === 0x2001 && (second === 0 || second === 0xdb8));
    }
    return false;
}

export async function resolveHttpApiTarget(raw: string) {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
    if (url.protocol !== "http:" || url.username || url.password || url.hash
        || host === "localhost" || /\.(?:localhost|local|internal)$/.test(host)) {
        throw new Error("HTTP API 转发仅支持不含账号密码或锚点的公网 HTTP 地址");
    }
    const addresses = isIP(host) ? [{ address:host, family:isIP(host) }] : await lookup(host,{all:true,verbatim:true});
    if (!addresses.length || addresses.some(item => !isPublicApiAddress(item.address))) {
        throw new Error("部署服务器不能代理本机、内网或保留地址，请使用公网 API 地址");
    }
    return { url, addresses };
}
