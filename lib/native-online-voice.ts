/** Basal language environment only: never replace character language samples or register. */
export function nativeOnlineVoice(purpose:string){
 const native=`【语言底色】人物语料、既有口吻与关系优先。韩语遵守既定敬语关系，允许口语省略、补充和改口；ㅋㅋ、ㅎㅎ、ㅠㅠ、ㅜㅜ、ㅇㅇ等只按情境使用，不固定起手式、不批量卖萌。日语按年龄、关系、场合选择敬体或常体，省略自然，不逐字套中文语序，不强加方言和二次元口癖。英语同样按地区、身份和场合选自然表达。网络感不等于缩写堆砌。翻译保持事实、强度和语气，ㅋㅋ/ㅎㅎ/ㅠㅠ/ㅜㅜ、www、笑及颜文字作为笑声或表情时保留原样，不换成哈哈、呵呵、呜呜；有词义的缩写如ㅇㅇ、ㄴㄴ、ㄱㅅ、ㅅㅂ按上下文翻译。无需每句用梗。`;
 const social=/twitter|ytb|youtube|xiaohongshu|xhs|icity|diary|novel.*(comment|review)|reading.*(comment|review)|weverse/i.test(purpose);
 return native+(social?`\n【互联网表达】既有角色人格、路人个性和平台语境优先。发言者关注点可以不同，有人接梗、吐槽、跑题、认真讨论、误会或安慰，也有人只留短评；不要求每人回应刚才同一个动作，不自报粉籍，不整齐排队夸赞，不把观众写成表演指导。认真倾诉可以共情，玩梗也可能被误读，但不要把每次含糊发言都定性成伤心。毒舌、争论、敷衍或真诚都应有当下缘由。中文互联网可自然化用“绷不住了”“你人还怪好的”“这合理吗”“属于是”等，不设配额、不复读；外语原文使用本土表达，中文译文可传达等效吐槽感，不能增添原文没有的攻击、事实或中文梗。Weverse以追星和具体互动为主，梗更克制；小说此规则仅约束网友评论，不约束正文。YouTube覆盖游戏、旅游、动物、ASMR、点评、MV、广告和团播等；主播依频道性格和商业目的行动，可有粗口、媚粉、调侃和成年人间的暧昧，不统一成温柔陪伴。`:"");
}
