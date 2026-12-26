import { Capacitor } from "@capacitor/core";

/** Hosted browsers cannot fetch an HTTP API from an HTTPS page, even with CORS enabled. */
export async function fetchWebApi(url: string, init: RequestInit = {}): Promise<Response> {
    if (Capacitor.isNativePlatform() || typeof window === "undefined" || !/^http:\/\//i.test(url.trim())) return fetch(url, init);
    const endpoint = new URL(url.trim());
    if (endpoint.origin === window.location.origin) return fetch(url, init);
    if (endpoint.username || endpoint.password || endpoint.hash) throw new Error("API 地址不能包含账号密码或 # 锚点，请将密钥填写在 API Key 栏");
    if (init.signal?.aborted) throw new DOMException("请求已取消", "AbortError");
    const headers = new Headers(init.headers);
    // The browser creates the correct multipart boundary when forwarding FormData.
    if (init.body instanceof FormData) headers.delete("content-type");
    const relayHeaders = new Headers({
        "X-Rabbit-Api-Url": endpoint.href,
        "X-Rabbit-Api-Method": init.method || "GET",
        "X-Rabbit-Api-Headers": encodeURIComponent(JSON.stringify(Object.fromEntries(headers.entries()))),
    });
    if (headers.has("content-type")) relayHeaders.set("content-type", headers.get("content-type")!);
    const response = await fetch("/api/http-api-proxy", {
        method: "POST", headers: relayHeaders, body: init.body,
        signal: init.signal, credentials: "same-origin", cache: "no-store",
    });
    if (response.headers.get("x-rabbit-api-relay") !== "1") {
        if (response.status === 401) throw new Error("请先登录部署网页，再连接 HTTP API");
        throw new Error("当前部署未提供 HTTP API 转发接口，请更新并重新部署带服务端的版本；纯静态托管不能转发 HTTP API");
    }
    return response;
}
