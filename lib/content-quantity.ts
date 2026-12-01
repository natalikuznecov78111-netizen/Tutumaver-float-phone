import {kvGet,kvSet,registerKvMigration} from "./kv-db";

export const CONTENT_QUANTITIES = {
  xHome: ["twitter","首页新帖",8,10],
  xCommunity: ["twitter","社群新帖",5,8],
  xSearch: ["twitter","搜索和话题新帖",8,10],
  xInitial: ["twitter","每篇首批评论",8,10],
  xMore: ["twitter","手动更多评论",5,10],
  xTrends: ["twitter","热门话题",5,8],
  xDm: ["twitter","陌生私信发件人数",2,4],
  forumHot: ["theqoo","HOT 新帖",2,2],
  forumPosts: ["theqoo","普通新帖",8,8],
  forumInitial: ["theqoo","每篇首批评论",8,10],
  forumMore: ["theqoo","手动更多评论",8,10],
  wQuietPosts: ["weverse","安静 · 粉丝帖",4,6],
  wQuietComments: ["weverse","安静 · 粉丝评论",4,8],
  wNormalPosts: ["weverse","普通 · 粉丝帖",8,10],
  wNormalComments: ["weverse","普通 · 粉丝评论",8,10],
  wLivelyPosts: ["weverse","热闹 · 粉丝帖",10,20],
  wLivelyComments: ["weverse","热闹 · 粉丝评论",10,20],
  wMore: ["weverse","手动更多评论",8,12],
  cityWorld: ["diary","世界日记",8,12],
  cityPublic: ["diary","角色 · 世界可见",3,5],
  cityFriends: ["diary","角色 · 好友可见",2,4],
  cityPrivate: ["diary","角色 · 私密",2,4],
  cityPrivateOnly: ["diary","单独补写私密日记",3,5],
  novelBooks: ["novel","每批小说",1,5],
  novelPosts: ["novel","专区帖文",2,5],
  novelReplies: ["novel","每帖首批回复",3,8],
  novelComments: ["novel","章节评论",3,5],
  novelReviews: ["novel","全书书评",3,5],
} as const;
export type ContentQuantityKey = keyof typeof CONTENT_QUANTITIES;
type Range = {min:number;max:number|null};
const KEY = "ai_phone_content_quantity_ranges";
registerKvMigration(KEY);
function read(): Partial<Record<ContentQuantityKey,Range>> {
  try { return JSON.parse(kvGet(KEY)||"{}") || {}; } catch { return {}; }
}
export function contentQuantity(key:ContentQuantityKey): Range {
  const [, , min, max] = CONTENT_QUANTITIES[key];
  const saved = read()[key];
  return saved && Number.isSafeInteger(saved.min) && saved.min >= 1 &&
    (saved.max === null || (Number.isSafeInteger(saved.max) && saved.max >= saved.min)) ? saved : {min,max};
}
export function setContentQuantity(key:ContentQuantityKey, range:Range) {
  if(!Number.isSafeInteger(range.min)||range.min<1||range.max!==null&&(!Number.isSafeInteger(range.max)||range.max<range.min)) throw Error("最少请填正整数，最多可留空或填写不小于最少的整数。");
  kvSet(KEY,JSON.stringify({...read(),[key]:range}));
}
export function quantityTarget(range:Range) {
  return range.max===null ? range.min : range.min + Math.floor(Math.random()*(range.max-range.min+1));
}
export function quantityPrompt(range:Range) {
  return range.max===null ? `至少 ${range.min}` : `${range.min}–${range.max}`;
}
