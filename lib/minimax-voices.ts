import { fetchAndroidTts, usesAndroidTtsTransport } from './android-tts';

export type MinimaxVoiceOption = { id: string; name: string; createdAt?: number };
type VoiceConfig = { apiKey: string; baseUrl?: string };
type Row = Record<string, unknown>;
const record = (value: unknown): Row => value && typeof value === 'object' ? value as Row : {};

/** APKs use native HTTP; browser clients keep the existing same-origin proxy. */
export async function fetchMinimaxVoices(config: VoiceConfig): Promise<MinimaxVoiceOption[]> {
    const apiKey = config.apiKey.trim();
    if (!apiKey) throw new Error('请先填写 MiniMax API Key');
    const baseUrl = (config.baseUrl?.trim() || 'https://api.minimaxi.com/v1').replace(/\/+$/, '');
    const native = usesAndroidTtsTransport();
    const response = native
        ? await fetchAndroidTts(`${baseUrl}/get_voice`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ voice_type: 'voice_cloning' }),
        })
        : await fetch('/api/voice/minimax-voices', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ apiKey, baseUrl }),
        });
    const text = await response.text();
    let payload: Row;
    try { payload = record(JSON.parse(text)); }
    catch { throw new Error(`MiniMax 音色列表返回格式无效（HTTP ${response.status}）`); }
    const base = record(payload.base_resp);
    const status = base.status_code ?? payload.status_code;
    if (!response.ok || (status !== undefined && String(status) !== '0')) {
        const message = base.status_msg || payload.status_msg || payload.message || payload.error;
        throw new Error(typeof message === 'string' && message.trim() ? message.slice(0, 500) : `MiniMax 音色同步失败（HTTP ${response.status}）`);
    }
    if (!native) return Array.isArray(payload.voices) ? payload.voices as MinimaxVoiceOption[] : [];
    const data = record(payload.data);
    const voices = Array.isArray(payload.voice_cloning) ? payload.voice_cloning : Array.isArray(data.voice_cloning) ? data.voice_cloning : [];
    return voices.flatMap(value => {
        const row = record(value);
        const id = row.voice_id ?? row.voiceId ?? row.id;
        if (typeof id !== 'string' || !id.trim()) return [];
        const name = typeof row.description === 'string' ? row.description.trim() : '';
        return [{ id: id.trim(), name: name || `克隆音色 (${id.trim()})`, createdAt: typeof row.created_time === 'number' ? row.created_time : undefined }];
    });
}
