import type { PhotoRecord } from './photo-library-types';
/** A user album owner is not a character and grants no automatic character access. */
export const USER_PHOTO_OWNER = '__photo_user__';
export function userPhotoSharedWith(photo: Pick<PhotoRecord,'sharedPairIds'>, characterId: string): boolean {
  return photo.sharedPairIds.some(value => {
    try { const ids=value.split('::').map(decodeURIComponent);return ids.length===2&&ids.includes(USER_PHOTO_OWNER)&&ids.includes(characterId)&&characterId!==USER_PHOTO_OWNER; } catch { return false; }
  });
}
export function photoAccessibleToCharacter(photo: Pick<PhotoRecord,'generatedByUser'|'sharedPairIds'|'linkedCharacterIds'>, characterId: string): boolean {
  return photo.generatedByUser ? userPhotoSharedWith(photo,characterId) : photo.linkedCharacterIds.includes(characterId);
}
