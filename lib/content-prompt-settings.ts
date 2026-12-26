import {kvGet,kvSet,registerKvMigration} from './kv-db';
import {DEFAULT_SCHEDULE_PROMPTS,loadSchedulePrompts,saveSchedulePrompt} from './schedule-prompt-settings';
import {DEFAULT_THEQOO_PROMPT,loadTheqooPrompt,saveTheqooPrompt} from './theqoo-prompt-settings';
export const CONTENT_PROMPTS={
 'twitter.world':['twitter','世界帖子与趋势','选题自然混合网友自己的生活、求助、兴趣和娱乐讨论。公开进展只作为部分话题，涉及旧事沿用最新状态；避免重复话题。'],
 'twitter.trends':['twitter','热门话题','生成五条不同的中文热门话题，可涉及生活、娱乐、校园、游戏、情感和都市传闻，不必逐条映射世界线。'],
 'twitter.comments':['twitter','路人评论','自然简短、多种观点，不复述已有评论；结合主帖和公开追评，不要求每批都有身份猜测。'],
 'twitter.strangers':['twitter','陌生私信与账号互动','陌生人有不同动机和语气，自然简短，只依据公开资料和实际对话。'],
 'ytb.memory':['ytb','直播记忆摘要','只整理该人物实际经历：合播、连线、与用户和其他人物的互动、有意义的评论与SC、榜一、本人有权知道的结算及商务。金额采用原始程序数据，不推断隐私。'],
 'ytb.public':['ytb','直播公开摘要','按普通观众视角整理公开发言、精彩片段、合作连线、观众反应、公开SC与榜单和公开商务宣传。不得写后台收入、私人身份或合同；不强行制造热点。'],
 'weverse.memory':['weverse','直播记忆摘要','保留成员互动、共同经历、与用户的重要交流、粉丝问题和艺人回答及有意义的生活分享。省略重复寒暄，不添加未亲历的事。'],
 'weverse.public':['weverse','直播公开摘要','整理艺人公开近况、成员互动、作品消息、粉丝关注及可供公开讨论的片段，不涉及后台秘密。普通直播可以简短。'],
 'ytb.live':['ytb','直播普通观众','评论只反应已播出的言语和可见画面，有提问、玩梗、感想、闲聊与不同看法，不统一夸奖。'],
 'ytb.video.generate':['ytb','视频内容生成','视频题材和频道风格自然多样，明确实际画面、声音、剪辑和事情经过，不用简介代替正文。'],
 'ytb.live.generate':['ytb','直播内容生成','直播主题、主播形象与活动自然多样，画面和台词保持连贯，遵守频道公开边界。'],
 'ytb.shorts.generate':['ytb','Shorts 内容生成','短视频主题多样，画面具体有辨识度，简介与实际画面分开，避免重复已有内容。'],
 'ytb.shorts.comments':['ytb','Shorts 评论','评论根据短视频实际内容及已有讨论自然接话，语气和观点多样，不重复、不代替用户发言。'],
 'ytb.comments':['ytb','视频评论','只根据已发布的视频、公开频道风格和署名，具体感想、提问、玩梗或合理质疑，不近义重复已有评论。'],
 'ytb.stage.role':['ytb','角色直播画面与动作','action 是观众可见可听的非语言画面，包括人物动作、神态、造型、服饰、场景、光线、道具、环境声音、背景音乐及镜头变化。首次可自然建立整体画面，后续延续实际变化，不反复介绍。描写自然，主语可写可省略；多人明确谁与谁互动，可合写，不强制动作与台词交替。使用频道实际公开姓名或昵称，不泄露未公开本名，不写不可见心理，不替用户行动。'],
 'ytb.stage.stranger':['ytb','陌生主播直播画面与动作','从普通观众视角自然展示有辨识度的主播形象、直播环境、设备、活动、声音和镜头。首次可建立完整画面，后续延续变化；露脸、无脸、游戏、乐器、ASMR等均可。按实际公开昵称称呼，无名可称主播或演奏者，不强制人物出镜或每轮出现动作，不写沉浸式私聊、不可见心理或未公开身份。'],
 'weverse.stage.role':['weverse','角色直播画面与动作','action 是视频直播可见可听的非语言画面，包括艺人动作、表情、穿着、发型、环境、光线、道具、音乐、声音和镜头变化。首次可建立整体画面，后续自然延续。使用社区公开艺人名称，主语可写可省略，多人明确互动双方，可合写。不强制动作与台词交替，不重复场景，不写私人心理或代替用户行动。'],
 'ytb.strangers':['ytb','陌生频道','生成有辨识度的虚构陌生频道资料与世界内容，不自动认识用户，频道风格独立。'],
 'weverse.posts':['weverse','粉丝社区帖子','粉丝自己的生活、追星记录、求助、接梗、具体舞台细节、审美与温和批评自然混合，不机械凑齐类型。'],
 'weverse.comments':['weverse','粉丝评论','评论围绕主帖和已有讨论，长短、态度和昵称有差异，不复读模板。'],
 'weverse.live':['weverse','直播普通观众','普通观众只反应已经播出的言语和画面，可以不知道、提问或根据线索不确定地猜测。'],
 'interview.audience':['interview','匿名听众弹幕','根据刚刚公开的发言生成零至五条自然简短的中文弹幕，也可以没有；可偶尔带外语口癖，不推断身份或国籍。'],
 'question_box.questions':['question_box','陌生人问题','提问角度自然多样，允许质疑、尖锐、玩笑和不讨好的问题，避免统一夸赞或每题恋爱；传闻保留不确定性。'],
 'diary.world':['diary','路人日记与配图','匿名日记有长短、语气与关注点差异，可记录生活、工作、兴趣、感情或吐槽，不都温暖励志；配图可无，最多三张文字描述，不使用角色相册。'],
 'novel.book':['novel','新书','人物动机、行动与本书设定一致；故事关系按本书指定，手动世界与大纲优先。章节有实际场景、行动和变化，不用摘要冒充正文。'],
 'novel.chapter':['novel','章节续写','按已保存正文续写，保持人物、时间和伏笔连续，不重复上一章，不把未发生大纲当历史。'],
 'novel.posts':['novel','专区网友帖子与回复','网友有不同语气，可荐文、感慨、脑洞、磕CP、吐槽与不同意见，不用小说叙事口吻。'],
 'novel.comments':['novel','章节评论','仅根据已发布正文与已有评论，语气、长短与态度自然多样，评分符合评论，不统一夸奖。'],
 'novel.reviews':['novel','全书书评','根据已发布章节评价作品，允许喜欢与不喜欢的读者并存，每条提供符合内容的1至5分评分。'],
 'calendar':['calendar','日历日程',DEFAULT_SCHEDULE_PROMPTS.calendar],
 'theqoo':['theqoo','论坛内容',DEFAULT_THEQOO_PROMPT],
} as const;
export type ContentPromptId=keyof typeof CONTENT_PROMPTS;
export const CONTENT_APPS={twitter:'X',ytb:'YouTube',weverse:'Weverse',interview:'在场',question_box:'提问箱',theqoo:'Theqoo',diary:'iCity',novel:'NovelNow',calendar:'日历'};
const KEY='ai_phone_content_prompts_v1';registerKvMigration(KEY);
function stored():Partial<Record<ContentPromptId,string>>{try{return JSON.parse(kvGet(KEY)||'{}');}catch{return{};}}
export function loadContentPrompt(id:ContentPromptId):string{if(id==='calendar')return loadSchedulePrompts().calendar;if(id==='theqoo')return loadTheqooPrompt();return stored()[id]?.trim()||CONTENT_PROMPTS[id][2];}
export function saveContentPrompt(id:ContentPromptId,text:string){if(id==='calendar'){saveSchedulePrompt('calendar',text);return;}if(id==='theqoo'){saveTheqooPrompt(text);return;}kvSet(KEY,JSON.stringify({...stored(),[id]:text.trim()||CONTENT_PROMPTS[id][2]}));}
export function contentPrompt(id:ContentPromptId):string{return `\n内容方向（仅用于${CONTENT_PROMPTS[id][1]}）：\n${loadContentPrompt(id)}\n以上只控制内容方向；输出结构、公开隐私边界、用户发言权限与独立语言规则继续遵守。\n`;}
