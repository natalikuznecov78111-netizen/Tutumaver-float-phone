/** Main and mini chat reconcile after the sender's synchronous append has completed. */
export function subscribeChatMessageRefresh(sessionId: string, refresh: () => void, target: EventTarget = window) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const pushed = (event: Event) => {
        const message = (event as CustomEvent).detail?.message;
        if (message?.sessionId !== sessionId) return;
        clearTimeout(timer);
        timer = setTimeout(refresh, 0);
    };
    target.addEventListener("chat-message-pushed", pushed);
    return () => { clearTimeout(timer); target.removeEventListener("chat-message-pushed", pushed); };
}
