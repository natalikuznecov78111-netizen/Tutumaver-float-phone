import {kvGet,kvSetAsync,registerKvMigration} from './kv-db';

/** One mask for every unified text-image placeholder, across all apps. */
const KEY='ai_phone_text_image_mask_v1';
export const DEFAULT_TEXT_IMAGE_MASK='/text-image-mask-loading.png';
export const TEXT_IMAGE_MASK_UPDATED='text-image-mask-updated';
registerKvMigration(KEY);
const ENABLED_KEY='ai_phone_text_image_mask_enabled_v1';
registerKvMigration(ENABLED_KEY);

export function textImageMaskEnabled():boolean {
  return kvGet(ENABLED_KEY)!=='false';
}
export async function setTextImageMaskEnabled(enabled:boolean):Promise<void> {
  await kvSetAsync(ENABLED_KEY,String(enabled));
  if(typeof window!=='undefined')window.dispatchEvent(new Event(TEXT_IMAGE_MASK_UPDATED));
}

export function loadTextImageMask():string {
  return kvGet(KEY)?.trim() || DEFAULT_TEXT_IMAGE_MASK;
}
export async function saveTextImageMask(reference?:string):Promise<void> {
  await kvSetAsync(KEY,reference?.trim()||'');
  if(typeof window!=='undefined')window.dispatchEvent(new Event(TEXT_IMAGE_MASK_UPDATED));
}
