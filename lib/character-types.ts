export type Character = {
  id: string;
  name: string;
  avatar: string | null; // data URL 或外部 URL
  persona: string;       // 人设
  briefPersona?: string; // 简量版人设：注入到同世界有关系角色的「角色关系」marker，供对方了解 TA（防 OOC）
  briefPersonaUpdatedAt?: string; // 简介生成时间；早于 updatedAt 时编辑器提示「设定已更新，建议重新生成」
  wechatID?: string;     // 手机号格式的微信号
  personality?: string;    // 角色性格
  nativeLanguage?: "persona" | "zh" | "ko" | "ja" | "en";
  communicationLanguage?: "persona" | "zh" | "ko" | "ja" | "en";
  languageUsage?: string;
  /** 中文输入按当前交流语言理解；未配置时默认开启。 */
  chineseProxyInput?: boolean;
  /** Legacy: info tier enum; non-enum relationship labels migrate into map lines. */
  userRelationship?: string;
  userKnowledgeLevels?: Record<string, "stranger" | "known" | "familiar" | "close">;
  userRelationshipLocked?: boolean;
  legacyUserRelationshipIdentityId?: string; // Frozen identity for old textual relationship migration
  timeZone?: string;       // IANA 时区，例如 America/New_York；空值表示跟随系统时间
  tags?: string[];
  /** Explicit supporting-role classification; old cards fall back to 配角 tag. */
  isSupportingCharacter?: boolean;
  createdAt: string;
  updatedAt: string;

  // 画布坐标与渲染属性
  canvasX?: number;
  canvasY?: number;
  canvasRot?: number;
  canvasZIndex?: number;
  polaroidStyle?: number; // 用户选择的拍立得样式索引
  polaroidSize?: "random" | "small" | "medium" | "large";
  polaroidImageX?: number;
  polaroidImageY?: number;
  polaroidImageZoom?: number;
};

export type CanvasBgItem = {
  id: string;
  type: 'a4' | 'yellow-note' | 'blue-note' | 'torn' | 'grid' | 'scrap';
  x: number;
  y: number;
  rot: number;
  zIndex: number;
  worldId?: string; // 所属世界画布；缺省 = 默认世界（存量数据零迁移）
};

export function isSupportingCharacter(card: Pick<Character, 'tags' | 'isSupportingCharacter'>): boolean {
  return card.isSupportingCharacter ?? card.tags?.includes('配角') ?? false;
}
