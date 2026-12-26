import type { ChatMessage } from "./chat-storage";

const PHONE = /手机|手機|锁屏|鎖屏|\b(?:phone|handset|lockscreen|lock screen)\b|핸드폰|휴대폰|スマホ|携帯/i;
const CITY = /\bi\s*city\b|\bict\b|栖所|棲所|私密日[记記]|日[记記]本|\bdiary\b|아이시티/i;
const PHONE_PAIR = /(?:手机|手機|锁屏|鎖屏|phone|lock\s?screen|핸드폰|휴대폰|スマホ)\s*(?:的|锁屏|鎖屏|解锁|解鎖|lock\s?screen|の)*\s*(?:密[码碼]|口令|passcode|password|\bpin\b|비밀번호|暗証)/i;
const CITY_PAIR = /(?:\bi\s*city\b|\bict\b|栖所|棲所|私密日[记記]|日[记記]本|\bdiary\b|아이시티)\s*(?:的|私密|日[记記]|本|の)*\s*(?:密[码碼]|口令|passcode|password|\bpin\b|비밀번호|暗証)/i;
const PASSWORD = /密[码碼]|口令|改密|查密|\b(?:password|passcode|pin)\b|비밀번호|暗証/i;
const UNLOCK = /解[锁鎖]|开[锁鎖]|破[译譯]|破解|输[错錯對对]|猜[错錯對对]|unlock|decrypt|잠금 해제/i;
const OTHER_ACCOUNT = /wi[ -]?fi|路由|无[线線]|郵箱|邮箱|e-?mail|银行|銀行|Steam|游戏帐?号|遊戲帳?號|支付密码|微博|小红书|同事|朋友的|第三方/i;
const USER_OWN = /(?:我(?:自己)?的|user(?:自己|的)*|\bmy(?:\s+own)?\b)\s*(?:手机|手機|锁屏|鎖屏|phone|lock\s?screen|i\s*city|ict|私密日[记記]|日[记記]本|diary)/i;
const NEGATION = /(?:不(?:用|想|必)(?:知道|问|說|说|查|看|打开|打開)|别(?:给|給|告诉|告訴|说|說|提|问|問|查|看)|不要(?:给|給|告诉|告訴|说|說|提|问|問|查|看|改|换|換|解锁|解鎖)|不用密[码碼]|不需要密[码碼]|免密|不聊|不谈|不談|换个话题|換個話題|算了)/i;
const TRUSTED_APP_NOTICE = /^\s*(?:user 连续三次(?:猜手机密码|输入你的iCity私密日记密码)失败|user 尝试强行破译你的手机，被你发现并拦截|user 强行破解你的iCity私密日记密码，被你发现并拦截)/i;

export type PrivateAccessDemand = { phone: boolean; city: boolean };
const EMPTY: PrivateAccessDemand = { phone: false, city: false };

/** Inspect actual recent dialogue, never history snippets assembled from presets, memory, tools or images. */
function textOf(row: ChatMessage): string {
    if (row.isRetracted || (row.mediaType && row.mediaType !== "quote")) return "";
    const text = row.content.trim();
    if (!row.offlineCurrentInput) return text;
    return text.split(/\n\[(?:线下|用户指定下一轮对方画面|用户(?:先前)?分享的音乐|同步歌词片段|没有可靠的时间同步歌词)/, 1)[0].trim();
}

function clausesOf(text: string): string[] {
    // Split on major sentence boundaries, but allow comma-separated app/credential wording.
    return text.split(/[。！？!?；;\n]/).map(clause => clause.trim()).filter(clause => clause && !NEGATION.test(clause) && !OTHER_ACCOUNT.test(clause) && !USER_OWN.test(clause));
}

function mentionsBoth(clause: string, target: RegExp, action: RegExp): boolean {
    const hit = target.exec(clause), act = action.exec(clause);
    if (!hit || !act) return false;
    const gap = hit.index <= act.index ? clause.slice(hit.index + hit[0].length, act.index) : clause.slice(act.index + act[0].length, hit.index);
    return gap.length <= 16 && !/[，,、：:]|(?:另外|话说|話說|对了|對了|但是|顺便|順便)/.test(gap);
}

export function privateAccessDemand(history: readonly ChatMessage[]): PrivateAccessDemand {
    const rows = history.filter(row => row.id !== "offline_retry_fixed");
    const last = rows.at(-1);
    if (!last) return EMPTY;
    const text = textOf(last);
    if (last.role === "system") {
        if (!TRUSTED_APP_NOTICE.test(text)) return EMPTY;
        return { phone: PHONE.test(text), city: CITY.test(text) };
    }
    if (last.role !== "user" || !text) return EMPTY;
    const clauses = clausesOf(text);
    const access = (clause: string, target: RegExp) => mentionsBoth(clause, target, PASSWORD) || mentionsBoth(clause, target, UNLOCK);
    const phone = clauses.some(clause => access(clause, PHONE) && (!CITY.test(clause) || PHONE_PAIR.test(clause)) &&
        /(?:你|自己|给我|給我|告诉|告訴|是多少|多少|哪四位|前几位|後幾位|改密|改成|换成|換成|试试|試試|猜[对對错錯]|破[译譯]|破解|解[锁鎖]|your|what|tell|unlock|decrypt|비밀번호.*(?:뭐|알려)|暗証番号.*(?:何|教))/i.test(clause));
    const city = clauses.some(clause => access(clause, CITY) && (!PHONE.test(clause) || CITY_PAIR.test(clause)) || /(?:解[锁鎖]|打开|打開|偷看|查阅|查閱).{0,12}(?:你(?:的)?|角色(?:的)?)?(?:i\s*city.{0,6})?私密日[记記]/i.test(clause));

    return { phone, city };
}

export const PRIVATE_ACCESS_MARKER = "private-access:scoped";

/** Keep the credential block out of worldline's focus text and length window without removing the worldline itself. */
export function worldlineFocusWithoutPrivateAccess(messages: readonly {
    role: string; content: unknown; marker?: string; _debugMeta?: { marker?: string };
}[]): string {
    return messages.filter(message => message.role !== "system"
        || ![message.marker, message._debugMeta?.marker].includes(PRIVATE_ACCESS_MARKER))
        .map(message => typeof message.content === "string" ? message.content : "").join("\n").slice(-3000);
}

type LogContent = { content: string | readonly ({ type: "text"; text: string } | { type: string })[] };
const secretLabel = /(?:【你的(?:iCity私密日记|虚构手机)密码】|你本人的(?:手机|iCity私密日记)密码是)\s*[:：]?\s*(\d{4})(?!\d)/gi;

/** Redact only copies used for diagnostics; the outbound request and authorized reply remain unchanged. */
export function makePrivateAccessLogRedactor(messages: readonly LogContent[], privateCodeResponse = false) {
    const values = new Set<string>();
    for (const { content } of messages) {
        const parts = typeof content === "string" ? [content] : content.flatMap(part => part.type === "text" && "text" in part ? [part.text] : []);
        for (const text of parts) for (const match of text.matchAll(secretLabel)) values.add(match[1]);
    }
    const exact = values.size ? new RegExp("(?<!\\d)(?:" + [...values].join("|") + ")(?!\\d)", "g") : undefined;
    return (text: string): string => {
        let masked = text.replace(/(\\?["'](?:password|newPassword)\\?["']\s*:\s*(?:\\?["'])?)(\d{4})(?!\d)/gi, "$1[已隐藏]")
            .replace(/(\bpassword=\s*\\?["'])(\d{4})(?!\d)/gi, "$1[已隐藏]")
            .replace(/((?:密[码碼]|口令|passcode)\s*(?:是|为|為|改成|换成|換成|[:：=])\s*)(\d{4})(?!\d)/gi, "$1[已隐藏]");
        if (exact) masked = masked.replace(exact, "[已隐藏]");
        if (privateCodeResponse) masked = masked.replace(/(?<!\d)\d{4}(?!\d)/g, "[已隐藏]");
        return masked;
    };
}
