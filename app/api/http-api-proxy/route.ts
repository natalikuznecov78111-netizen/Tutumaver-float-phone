import { Agent, fetch as upstreamFetch } from "undici";
import { resolveHttpApiTarget } from "@/lib/http-api-proxy-target";

export const runtime = "nodejs";
export const maxDuration = 300;
const MAX_BODY_BYTES = 64 * 1024 * 1024;
const relayHeaders = { "X-Rabbit-Api-Relay":"1", "Cache-Control":"no-store" };
const errorResponse = (message: string, status: number) => Response.json({error:message},{status,headers:relayHeaders});

async function readBody(request: Request): Promise<Uint8Array | undefined> {
    if (!request.body) return undefined;
    const reader = request.body.getReader(), chunks: Uint8Array[] = [];
    let size = 0;
    try {
        while (true) {
            const {done,value} = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > MAX_BODY_BYTES) throw new Error("请求体超过 HTTP API 转发上限（64 MB）");
            chunks.push(value);
        }
    } finally { await reader.cancel().catch(()=>{}); }
    if (!size) return undefined;
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk,offset); offset += chunk.byteLength; }
    return bytes;
}

export async function POST(request: Request): Promise<Response> {
    const origin = request.headers.get("origin");
    const forwardedProtocol = request.headers.get("x-forwarded-proto")?.split(",")[0].trim();
    const publicHost = request.headers.get("host");
    // Render and other TLS-terminating hosts may give Node an internal HTTP request URL.
    const publicOrigin = publicHost && (forwardedProtocol === "https" || forwardedProtocol === "http")
        ? `${forwardedProtocol}://${publicHost}` : new URL(request.url).origin;
    if (origin && origin !== publicOrigin) return errorResponse("仅允许部署网页自身调用 API 转发",403);
    let target: Awaited<ReturnType<typeof resolveHttpApiTarget>>;
    let headers: Headers, body: Uint8Array | undefined;
    const method = request.headers.get("x-rabbit-api-method")?.toUpperCase() || "GET";
    if (method !== "GET" && method !== "POST") return errorResponse("仅支持 API GET/POST 请求",400);
    try {
        target = await resolveHttpApiTarget(request.headers.get("x-rabbit-api-url") || "");
        const rawHeaders: unknown = JSON.parse(decodeURIComponent(request.headers.get("x-rabbit-api-headers") || "%7B%7D"));
        if (!rawHeaders || typeof rawHeaders !== "object" || Array.isArray(rawHeaders)) throw new Error("API 请求头格式无效");
        headers = new Headers();
        for (const [key,value] of Object.entries(rawHeaders)) {
            if (typeof value !== "string") throw new Error("API 请求头格式无效");
            if (/^(?:host|cookie|connection|content-length|transfer-encoding|proxy-authorization|upgrade|forwarded|x-forwarded-.*|sec-.*)$/i.test(key)) continue;
            headers.set(key,value);
        }
        if (request.headers.has("content-type")) headers.set("content-type",request.headers.get("content-type")!);
        headers.set("accept-encoding","identity");
        if (Number(request.headers.get("content-length") || 0) > MAX_BODY_BYTES) return errorResponse("请求体超过 HTTP API 转发上限（64 MB）",413);
        body = method === "POST" ? await readBody(request) : undefined;
    } catch (error) {
        const message = error instanceof Error ? error.message : "HTTP API 地址或请求格式无效";
        return errorResponse(message.includes("64 MB") ? message : "HTTP API 地址不可用：仅支持公网 HTTP 地址，不能包含登录信息、锚点或内网目标",message.includes("64 MB")?413:400);
    }
    // Pin validated DNS results to the actual socket; never follow redirects with a user's key.
    const agent = new Agent({connect:{lookup:(_hostname,options,callback)=>{
        if (options.all) callback(null,target.addresses);
        else callback(null,target.addresses[0].address,target.addresses[0].family);
    }}});
    const controller = new AbortController();
    const abort = () => controller.abort();
    request.signal.addEventListener("abort",abort,{once:true});
    if (request.signal.aborted) abort();
    const timer = setTimeout(abort,300_000);
    const cleanup = () => { clearTimeout(timer);request.signal.removeEventListener("abort",abort);void agent.close().catch(()=>{}); };
    try {
        const upstream = await upstreamFetch(target.url,{method,headers:Object.fromEntries(headers.entries()),body,dispatcher:agent,redirect:"manual",signal:controller.signal});
        if (upstream.status >= 300 && upstream.status < 400) {
            await upstream.body?.cancel();cleanup();
            return errorResponse("API 地址发生重定向，请在设置中填写最终接口地址后重试",502);
        }
        const responseHeaders = new Headers(relayHeaders);
        responseHeaders.set("Content-Type",upstream.headers.get("content-type") || "application/octet-stream");
        responseHeaders.set("X-Accel-Buffering","no");
        if (!upstream.body || [204,205,304].includes(upstream.status)) {
            await upstream.body?.cancel();cleanup();return new Response(null,{status:upstream.status,headers:responseHeaders});
        }
        const reader = upstream.body.getReader();
        const stream = new ReadableStream<Uint8Array>({
            async pull(output) {
                try { const {done,value} = await reader.read();if(done){cleanup();output.close();}else output.enqueue(value); }
                catch { cleanup();output.error(new Error("HTTP API 响应流已中断，请重试")); }
            },
            async cancel(reason) { controller.abort();await reader.cancel(reason).catch(()=>{});cleanup(); },
        });
        return new Response(stream,{status:upstream.status,headers:responseHeaders});
    } catch {
        const aborted = controller.signal.aborted;cleanup();
        return errorResponse(aborted?"HTTP API 请求已取消或超时":"部署服务器无法连接该 HTTP API，请检查服务地址和网络",aborted?504:502);
    }
}
