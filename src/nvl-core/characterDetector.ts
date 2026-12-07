import {
  countBoundaryMatches,
  detectEnglishCharacters,
  isLatinTerm,
  isValidTermBoundary,
} from './englishCharacterDetector.ts';
import { assignStableColors } from './palette.ts';
import type {
  NvlBlock,
  NvlCharacter,
  NvlCharacterOccurrence,
  NvlFrontmatter,
} from './types.ts';

const COMPOUND_SURNAMES = new Set([
  '慕容', '欧阳', '上官', '司马', '诸葛', '独孤', '南宫', '皇甫',
  '长孙', '宇文', '轩辕', '令狐', '公孙', '东方', '西门', '百里',
  '呼延', '尉迟', '端木', '钟离', '闻人', '夏侯', '澹台', '赫连',
]);

const COMMON_SINGLE_SURNAMES = new Set(
  '林沈陆苏顾陈萧叶楚谢江白秦许周吴郑王李张刘赵杨黄韩唐宋方柳温裴崔卢魏徐孙孟宁燕姬莫洛夏秋云风花严贺钟姜戚纪舒卫蒋冯程曹袁邓傅曾彭吕丁任姚潘杜戴贾汪田范石金廖邹熊孔康毛史邵万钱汤尹黎易常武乔赖庞樊兰殷施陶洪翟安颜倪牛章鲁葛伍韦申尤毕聂丛焦向牧厉墨夜冷凌慕容霍虞曲齐祁连段谭薛蓝桑卓池商晏祈沈纪云顾傅霍卫盛景元梁胡高郭何罗马梁宋谢韩曹许邓萧冯曾程蔡彭潘袁于董余苏叶吕魏蒋田杜丁沈姜范江傅钟卢汪戴崔任陆廖姚方金邱夏谭韦贾邹石熊孟秦阎薛侯雷白龙段郝孔邵史毛常万顾赖武康贺严尹钱施牛洪龚'.split(
    ''
  )
);

const HONORIFIC_SUFFIXES = [
  // 古风/武侠/仙侠称谓
  '师兄', '师姐', '师弟', '师妹', '师父', '师尊', '师叔', '师伯',
  '公子', '姑娘', '小姐', '夫人', '先生', '大人', '前辈', '老祖',
  '掌门', '长老', '舵主', '帮主', '堂主', '谷主', '楼主', '阁主',
  '捕头', '镖头', '掌柜', '神医', '将军', '统领', '校尉',
  '殿下', '王爷', '侯爷', '世子', '郡主', '陛下', '道长', '大师',
  '少侠', '女侠', '老伯', '大娘', '婆婆', '爷爷', '叔叔', '婶婶',
  // 现代都市/悬疑/职场称谓
  '队长', '局长', '所长', '科长', '处长', '院长', '厂长', '团长',
  '主任', '经理', '教授', '老师', '医生', '大夫', '警官', '探长',
  '律师', '书记', '学长', '学姐', '学弟', '学妹',
  '队', '总', '董', '哥', '姐', '叔', '伯', '姨', '爷',
];

const HONORIFIC_RE = new RegExp(
  `^([\\u4e00-\\u9fa5]{1,2})(${HONORIFIC_SUFFIXES.join('|')})$`
);

/** 前导虚词/连词/介词（用于修剪正则捕获左边界） */
const LEADING_PARTICLES_2 = [
  '却见', '只见', '便见', '但见', '又见', '忽见', '瞥见', '看见', '听见',
  '原来', '此时', '这时', '此刻', '忽然', '突然', '随后', '接着', '紧接',
  '当即', '随即', '立即', '立刻', '连忙', '急忙', '赶紧', '缓步', '快步',
  '不过', '只是', '于是', '哪怕', '就连', '旁边', '身旁', '身后', '面前',
  '眼前', '对面', '远处', '唯有', '只有', '除了', '跟着', '随着', '朝着',
  '对着', '向着', '望着', '看着', '盯着', '递给', '交给',
];

const LEADING_PARTICLES_1 = new Set(
  '却而但可便就才又也还只那这见看听对向朝往与和跟同被把将让叫给替为连在从由似像若如当正竟倒真并皆等即乃曾已'.split(
    ''
  )
);

/** 尾随助词/副词（用于修剪正则捕获右边界） */
const TRAILING_PARTICLES_1 = new Set(
  '的了着过们也都却便就才又还只正已曾很更竟倒真并皆全自地得吗呢吧啊呀'.split('')
);

/** 绝不可能出现在正常人名内部的结构虚词或标点残留 */
const FORBIDDEN_INTERNAL_CHARS = new Set(
  '的了着过得地吗呢吧啊呀哦嘛么个些种样次回遍把被让给向往从在和与跟同但而却便就才又也还只很更最不没无非未别莫勿难道岂'.split(
    ''
  )
);

/** 现代汉语与小说高频非角色词黑名单（包含大量与百家姓同字开头的普通词汇） */
const COMMON_NON_NAME_WORDS = new Set([
  // 代词与泛称
  '自己', '他们', '她们', '它们', '我们', '你们', '咱们', '大家', '众人', '旁人',
  '别人', '他人', '何人', '有人', '无人', '那人', '此人', '这人', '来人', '故人',
  '某人', '一人', '两人', '二人', '三人', '几人', '数人', '众人', '诸位', '各位',
  '对方', '彼此', '双方', '阁下', '在下', '老夫', '老朽', '老衲', '贫道', '贫僧',
  '本座', '本王', '本宫', '本官', '本尊', '陛下', '娘娘', '殿下', '王爷', '大人',
  '先生', '公子', '姑娘', '小姐', '夫人', '师兄', '师姐', '师弟', '师妹', '师父',
  '师尊', '掌门', '长老', '前辈', '老祖', '少侠', '道长', '捕头', '掌柜', '小二',
  '店家', '伙计', '车夫', '船夫', '百姓', '路人', '看客', '刺客', '护卫', '侍卫',
  '丫鬟', '仆人', '弟子', '门人', '少年', '少女', '青年', '老者', '老人', '老头',
  '老妇', '男子', '女子', '男人', '女人', '汉子', '书生', '妇人', '孩童', '小儿',
  '黑衣人', '青衣人', '灰衣人', '蒙面人', '神秘人', '江湖人', '读书人', '生意人',
  // 时间、方位与连词副词
  '今日', '明日', '昨日', '今夜', '昨夜', '今晚', '明早', '此刻', '此时', '当时',
  '刚才', '方才', '片刻', '良久', '半晌', '顷刻', '刹那', '转眼', '瞬间', '须臾',
  '忽然', '突然', '果然', '居然', '竟然', '顿时', '立刻', '马上', '缓缓', '慢慢',
  '轻轻', '微微', '冷冷', '淡淡', '静静', '默默', '暗暗', '渐渐', '终于', '已经',
  '曾经', '似乎', '仿佛', '好像', '大概', '或许', '也许', '莫非', '难道', '毕竟',
  '况且', '何况', '而且', '并且', '或者', '还是', '虽然', '尽管', '因为', '所以',
  '如果', '若是', '倘若', '不由', '不禁', '不觉', '不知', '不过', '只是', '可是',
  '但是', '然而', '于是', '随后', '接着', '紧接着', '这时候', '一时间', '刹那间',
  '突然间', '不由得', '恨不得', '怪不得', '看起来', '听起来', '说不定', '老实说',
  // 身体、神态、环境高频词
  '心中', '心里', '心头', '心底', '眼神', '目光', '眸光', '视线', '脸色', '神色',
  '神情', '面色', '眉头', '眉宇', '嘴角', '唇角', '声音', '嗓音', '语气', '脚步',
  '身影', '背影', '人影', '双手', '右手', '左手', '手指', '手掌', '手腕', '袖中',
  '怀中', '怀里', '腰间', '桌上', '窗外', '窗前', '门外', '门口', '屋内', '房内',
  '院中', '院外', '街上', '巷口', '檐下', '船头', '船舱', '岸边', '马车', '客栈',
  '茶馆', '酒楼', '江湖', '天下', '朝廷', '官府', '世间', '天地', '山林', '夜色',
  // 与常见姓氏同字开头的普通词（极其关键的消歧表）
  '许久', '许多', '多谢', '道谢', '谢礼', '向来', '向前', '向上', '向下', '方向',
  '周围', '周身', '周遭', '四周', '冷笑', '冷汗', '冷风', '寒冷', '冰冷', '明白',
  '明日', '明天', '明亮', '苏醒', '顾虑', '陈旧', '张口', '张开', '张望', '白日',
  '白天', '白衣', '白发', '白玉', '苍白', '黄昏', '黄金', '江水', '江面', '江南',
  '江北', '林中', '林间', '树林', '叶落', '云层', '云雾', '乌云', '风声', '风雨',
  '风雪', '寒风', '冷风', '微风', '花香', '花瓣', '石桌', '石阶', '石桥', '石板',
  '金光', '金银', '沉默', '沈默', '安静', '安宁', '安全', '温和', '温暖', '温热',
  '宁静', '夏夜', '秋风', '春风', '冬雪', '王府', '王城', '王朝', '清楚', '楚国',
  '秦国', '万一', '万分', '千万', '钱庄', '武功', '武学', '施展', '严厉', '严肃',
  '章节', '鲁莽', '莫要', '莫非', '雷声', '田野', '常年', '平常', '正常', '容易',
  '容貌', '花纹', '柳树', '柳枝', '唐突', '宋朝', '唐朝', '韩文', '赵国', '魏国',
  '燕子', '洛阳', '长安', '临安', '京城', '江南', '塞北', '青衣', '黑衣', '白衫',
  '小声', '大声', '轻声', '低声', '沉声', '冷声', '厉声', '柔声', '朗声', '小心',
  '小时', '小院', '小巷', '小路', '小船', '小刀', '小事', '老实', '老天', '老家',
  '阿姨', '阿婆', '阿公', '阿爸', '阿妈', '阿娘', '阿爹', '阿爷', '阿奶', '阿叔',
  '阿伯', '阿嫂', '阿兄', '阿姐', '阿弟', '阿妹', '阿猫', '阿狗', '阿弥',
  '小说', '小学', '小组', '小孩', '小伙', '小偷', '小丑', '小鬼', '小人', '小看',
  '小吃', '小店', '小区', '小镇', '小城', '小山', '小河', '小溪', '小鸟', '小猫',
  '小狗', '小兔', '老板', '老婆', '老公', '老大', '老二', '老三', '老四', '老五',
  '老六', '老鼠', '老虎', '老鹰', '老旧', '老远', '老早', '老手', '老友', '老伴',
  // 言说伴随动作短语（绝非人名）
  '压低声音', '压低嗓音', '放低声音', '放缓语气', '提高声音', '清了清嗓',
  '抱拳', '拱手', '欠身', '颔首', '挑眉', '皱眉', '脱口', '失声', '开口', '启唇',
  '顿了顿', '当即', '随即', '起身', '上前', '转身', '抬头', '低头', '伸手', '抬手',
  '缓声', '温声', '哑声', '闷声', '颤声', '随口', '顺口', '冷哼', '轻咳', '苦笑',
  '老姐', '老哥', '大哥', '二哥', '三哥', '大姐', '小妹', '小弟', '兄弟', '姐妹',
  '总算', '总是', '总共', '总结', '总体', '总裁', '队长', '局长', '主任', '经理',
  '教授', '老师', '医生', '警官', '军队', '车队', '船队', '商队', '卫队', '带队',
]);

/** 常见动作/状态动词后缀：若被粘连在候选词末尾（如“林默转身”中的“转身”），用于剔除超长误抓 */
const VERB_TAILS_2 = [
  '说道', '问道', '笑道', '冷笑', '喝道', '叹道', '应道', '答道', '开口',
  '看着', '望向', '看向', '盯着', '转身', '抬头', '低头', '皱眉', '点头',
  '摇头', '伸手', '抬手', '握紧', '接过', '走到', '站在', '坐在', '起身',
  '沉默', '微怔', '一怔', '脸色', '神色', '目光', '眼神', '心中', '心里',
];

const VERB_TAILS_1 = new Set('道说问笑看望盯听走站坐拿握抽叹喊叫骂想知觉见'.split(''));

interface CandidateStats {
  name: string;
  dialogueCues: number;
  actionCues: number;
  objectCues: number;
  honorificCue: boolean;
  hasSurname: boolean;
}

/**
 * 修剪候选人名左右可能粘连的语法虚词
 */
export function trimCandidateParticles(raw: string): string {
  let s = raw.trim();
  if (s.length < 2) return '';

  // 若捕获串内部含定语结构助词“的”（如“炭盆的阿狸”、“船头的沈青舟”），直接取“的”右侧中心语
  const deIdx = s.lastIndexOf('的');
  if (deIdx !== -1 && deIdx < s.length - 1) {
    s = s.slice(deIdx + 1);
  }
  if (s.length < 2) return '';

  // 先剥离双字前导虚词
  for (const p2 of LEADING_PARTICLES_2) {
    if (s.length > p2.length + 1 && s.startsWith(p2)) {
      s = s.slice(p2.length);
      break;
    }
  }

  // 剥离单字前导虚词（保留至少 2 个字）
  while (s.length > 2 && LEADING_PARTICLES_1.has(s[0])) {
    // 特判：如果首字本身是复姓的一部分（如“慕容”不在虚词表，安全；“连”/“向”若在3字名开头需谨慎）
    if (s.length === 3 && (s[0] === '连' || s[0] === '向')) {
      break;
    }
    s = s.slice(1);
  }

  // 剥离尾随双字动词（防止 4 字窗口把 2 字人名 + 2 字动词吞进去，如 "林默转身" -> "林默"）
  for (const v2 of VERB_TAILS_2) {
    if (s.length === v2.length + 2 && s.endsWith(v2)) {
      s = s.slice(0, -v2.length);
      break;
    }
  }

  // 剥离尾随单字虚词
  while (s.length > 2 && TRAILING_PARTICLES_1.has(s[s.length - 1])) {
    s = s.slice(0, -1);
  }

  // 若 3-4 字末尾粘了典型单字言说动词如 "林默道"、"沈青舟说"
  if (s.length >= 3 && (s.endsWith('道') || s.endsWith('说') || s.endsWith('问'))) {
    // 排除名字本身叫“XX道”（极少，除了“天道”、“贫道”本就不是人名）
    if (!s.endsWith('道长')) {
      s = s.slice(0, -1);
    }
  }

  return s;
}

function startsWithKnownSurname(word: string): boolean {
  if (word.length >= 3 && COMPOUND_SURNAMES.has(word.slice(0, 2))) {
    return true;
  }
  return COMMON_SINGLE_SURNAMES.has(word[0]);
}

function isPlausibleCharacterName(word: string, ignoreSet: Set<string>): boolean {
  if (word.length < 2 || word.length > 4) return false;
  if (!/^[\u4e00-\u9fa5]+$/.test(word)) return false;
  if (ignoreSet.has(word)) return false;
  if (COMMON_NON_NAME_WORDS.has(word)) return false;

  // 检查是否叠字形容词/拟声词（除“小小”、“明明”等极少昵称外，AABB 或常见副词排除）
  for (let i = 0; i < word.length; i++) {
    if (FORBIDDEN_INTERNAL_CHARS.has(word[i])) {
      // 允许首字为极少数兼作姓氏的字？上面 FORBIDDEN_INTERNAL_CHARS 已避开常见姓氏（除了“向”“连”已排除在 forbidden 外）
      return false;
    }
  }

  // 过滤动作量词短语（如“上前一步”、“冷笑一声”、“看了一眼”、“退后半步”）
  if (
    /[一二三四五六七八九十半几](?:步|声|眼|下|点|番|阵|次|回|口)/.test(word) ||
    /^(?:上前|后退|退后|走上|退开|踏前)/.test(word)
  ) {
    return false;
  }

  // 过滤以典型方位/时间/数量词结尾的非人名
  if (/[里外上下前后左右中内边处间时日夜年天月次声下个位名]$/.test(word)) {
    // 特例：名字叫“小满”“阿月”“沈夜”等？“时/处/间/里/外/上/下/边/次/声/个/位”绝非人名尾字
    if (/[里外上下前后左右中内边处间时次声个位]$/.test(word)) {
      return false;
    }
  }

  // 过滤 2 字词末尾是强动词且首字不是常见姓氏或亲昵前缀（阿/小/老）
  if (
    word.length === 2 &&
    VERB_TAILS_1.has(word[1]) &&
    !startsWithKnownSurname(word) &&
    word[0] !== '阿' &&
    word[0] !== '小' &&
    word[0] !== '老'
  ) {
    return false;
  }

  return true;
}

const SPEECH_ADVERBS =
  '(?:压低声音|压低嗓音|放缓语气|抱拳|拱手|欠身|脱口|失声|当即|随即|顿了顿|沉默片刻|微微|轻轻|冷冷|淡淡|低声|沉声|小声|轻声|大声|高声|厉声|柔声|温声|缓声|朗声|冷声|闷声|颤声|哑声|随口|缓步|连忙|急忙|忽然|突然|不由|只是|却|也|便|就)';

const SPEECH_VERBS =
  '(?:说道|问道|笑道|冷笑道|沉声道|淡淡道|低声道|轻声道|小声道|缓声道|温声道|朗声道|厉声道|开口道|喝道|怒喝|低喝|叹道|叹了口气|叹息|喃喃道|喃喃|应道|答道|回道|回应道|回答道|接道|补充道|嘟囔道|嘀咕道|解释道|追问道|反问道|提醒道|吩咐道|脱口问道|脱口道|开口|道|说|问)';

// 语境正则定义
const POST_QUOTE_RE = new RegExp(
  `[”」』]\\s*([\\u4e00-\\u9fa5]{2,4}?)${SPEECH_ADVERBS}*(?:${SPEECH_VERBS}|冷笑|苦笑|轻笑|皱眉|挑眉|颔首|摇头|点头|转身|抬眼|垂眸|沉默|微怔|一怔)`,
  'g'
);

const PRE_QUOTE_RE = new RegExp(
  `(?:^|[，。！？；、\\s\\u3000])([\\u4e00-\\u9fa5]{2,4}?)${SPEECH_ADVERBS}*(?:${SPEECH_VERBS}|笑了笑|冷笑一声)[：:，,]\\s*[“「『]`,
  'g'
);

// 零指代跨逗句引语归属：例如 “阿狸抬起头看着两人，小声问道：‘……’” 或 “陆昭宁走到桌旁坐下，压低声音说道”
const BRIDGED_PRE_QUOTE_RE = new RegExp(
  `(?:^|[。！？；，\\s\\u3000]|的)([\\u4e00-\\u9fa5]{2,5}?)(?:看着|望向|看向|盯着|转身|转过身|抬起头|抬头|低头|低下头|皱眉|走到|站在|坐在|蹲在|立在|立于|放下|收起|握紧|接过|叹了口气|摇了摇头|点了点头|神色微变)[^。！？；”」』]{0,22}[，,]${SPEECH_ADVERBS}*${SPEECH_VERBS}[：:，,]\\s*[“「『]`,
  'g'
);

const SUBJECT_ACTION_RE =
  /(?:^|[，。！？；、“”「」\s\u3000]|的)([\u4e00-\u9fa5]{2,4}?)(?:看着|望向|看向|盯着|瞥见|瞥了|凝视|打量|转身|转过身|转过头|回过头|抬起头|抬头|低头|低下头|皱眉|皱起眉|眉头微蹙|眉头紧锁|眉头一皱|神色微变|神色平静|脸色微变|脸色发白|脸色一沉|目光落在|目光微凝|目光穿过|眼神微冷|心中一凛|心中微动|心里清楚|心头一震|暗自|伸手|抬手|手按|按着|推开|合上|晃了晃|递给|接过|握紧|攥紧|抓住|抽出|收起|拿出|掏出|走到|走向|走在|走去|走来|站在|坐在|蹲在|缩在|立在|立于|快步|愣了|怔了|迟疑|犹豫|撑着头|轻轻一叹|用他自己|用她自己|停下脚步|深吸一口气|叹了口气|摇了摇头|点了点头|微微颔首|嘴角微扬|嘴角勾起)/g;

const OBJECT_INTERACTION_RE =
  /(?:望向|看向|盯着|瞥了|对着|转向|扶起|拦住|叫住|喊住|问向|递给|交给|便见|却见|只见|等|等着|等待|去找|去见|见过|告诉|通知)([\u4e00-\u9fa5]{2,4}?)(?:回来|过来|前来|离开|出手|立于|站在|[，。！？；、]|说道|问道|道|一眼|一只|一个|一枚|一把|拱手|点头|摇头|行礼)/g;

const POSSESSIVE_PERSON_RE =
  /(?:看见了|找到了|发现了|听见了|认出了|抓住了|握住|替)([\u4e00-\u9fa5]{2,4}?)(?:的(?:佩剑|长剑|短匕|工牌|名牌|手机|声音|背影|身影|衣袖|手腕|气息|字迹|信件|下落|踪迹)|把|将)/g;

const INDIRECT_PERSON_RE =
  /(?:^|[，。！？；、“”「」\s\u3000])([\u4e00-\u9fa5]{2,4}?)(?:昨日|今日|当日|方才|刚才|先前|以前|曾经|曾|并未|并没有|没有|尚未|还没|已经|早已|终于)+(?:曾)?(?:对[\u4e00-\u9fa5]{2,4}?(?:说过|说道|提起|提过|交代)|回来|归来|离开|离去|出现|现身|醒来|开口|说话|动身|失踪)/g;

const SURNAME_PREFIX_PATTERN = `(?:${Array.from(COMPOUND_SURNAMES).join('|')}|[${Array.from(COMMON_SINGLE_SURNAMES).join('')}])`;

const INLINE_HONORIFIC_SCAN_RE = new RegExp(
  `(${SURNAME_PREFIX_PATTERN}(?:${HONORIFIC_SUFFIXES.join('|')}))`,
  'g'
);

function countNonOverlapping(haystack: string, needle: string): number {
  return countBoundaryMatches(haystack, needle);
}

/**
 * 核心入口：从已解析的 `.nvl` 段落块与 Frontmatter 中自动检测角色并计算全文高亮坐标
 */
export function detectCharactersAndOccurrences(
  blocks: NvlBlock[],
  frontmatter: NvlFrontmatter
): {
  characters: NvlCharacter[];
  occurrences: NvlCharacterOccurrence[];
} {
  const ignoreSet = new Set(frontmatter.ignore.map((s) => s.trim()).filter(Boolean));

  // 只扫描正文与标题文本，彻底跳过 frontmatter 与 // 作者暗注
  const narrativeBlocks = blocks.filter(
    (b) =>
      (b.kind === 'paragraph' ||
        b.kind === 'chapter' ||
        b.kind === 'volume' ||
        b.kind === 'section') &&
      b.bodyText.length > 0
  );

  const joinedCorpus = narrativeBlocks.map((b) => b.bodyText).join('\n');

  const candidateMap = new Map<string, CandidateStats>();

  const recordCue = (
    rawCapture: string,
    cueType: 'dialogue' | 'action' | 'object' | 'honorific'
  ) => {
    const cleaned =
      cueType === 'honorific' ? rawCapture.trim() : trimCandidateParticles(rawCapture);
    if (!isPlausibleCharacterName(cleaned, ignoreSet)) return;

    let entry = candidateMap.get(cleaned);
    if (!entry) {
      entry = {
        name: cleaned,
        dialogueCues: 0,
        actionCues: 0,
        objectCues: 0,
        honorificCue: HONORIFIC_RE.test(cleaned),
        hasSurname:
          startsWithKnownSurname(cleaned) ||
          (cleaned.length === 2 && (cleaned[0] === '阿' || cleaned[0] === '小')),
      };
      candidateMap.set(cleaned, entry);
    }

    if (cueType === 'dialogue') entry.dialogueCues++;
    else if (cueType === 'action') entry.actionCues++;
    else if (cueType === 'object') entry.objectCues++;
    else if (cueType === 'honorific') entry.honorificCue = true;
  };

  // 1. 扫描所有小说语境锚点
  for (const block of narrativeBlocks) {
    if (block.kind !== 'paragraph') continue;
    const text = block.bodyText;

    for (const m of text.matchAll(POST_QUOTE_RE)) {
      recordCue(m[1], 'dialogue');
    }
    for (const m of text.matchAll(PRE_QUOTE_RE)) {
      recordCue(m[1], 'dialogue');
    }
    for (const m of text.matchAll(BRIDGED_PRE_QUOTE_RE)) {
      recordCue(m[1], 'dialogue');
    }
    for (const m of text.matchAll(SUBJECT_ACTION_RE)) {
      recordCue(m[1], 'action');
    }
    for (const m of text.matchAll(OBJECT_INTERACTION_RE)) {
      recordCue(m[1], 'object');
    }
    for (const m of text.matchAll(INDIRECT_PERSON_RE)) {
      recordCue(m[1], 'action');
    }
    for (const m of text.matchAll(POSSESSIVE_PERSON_RE)) {
      recordCue(m[1], 'object');
    }
    for (const m of text.matchAll(INLINE_HONORIFIC_SCAN_RE)) {
      const full = m[1];
      const hm = full.match(HONORIFIC_RE);
      if (hm && startsWithKnownSurname(hm[1])) {
        recordCue(full, 'honorific');
      }
    }
  }

  // 2. 计算全文频次与综合置信度得分
  interface ScoredCandidate extends CandidateStats {
    totalFreq: number;
    score: number;
  }

  const scoredList: ScoredCandidate[] = [];
  for (const cand of candidateMap.values()) {
    const totalFreq = countNonOverlapping(joinedCorpus, cand.name);
    if (totalFreq === 0) continue;

    let score =
      cand.dialogueCues * 5 +
      cand.actionCues * 3.5 +
      cand.objectCues * 3 +
      (cand.honorificCue ? 4 : 0) +
      (cand.hasSurname ? 2 : 0) +
      Math.min(totalFreq, 15) * 1.2;

    // 准入门槛：
    // - 命中至少 1 次强对话锚点，或
    // - 命中动作/宾语/称谓锚点且全文出现 >= 2 次，或
    // - 带姓氏称谓（如“周捕头”）出现 >= 1 次且得分达标
    const passesThreshold =
      cand.dialogueCues >= 1 ||
      (cand.honorificCue && cand.hasSurname && totalFreq >= 1) ||
      ((cand.actionCues + cand.objectCues >= 1) && totalFreq >= 2 && score >= 7.5) ||
      (cand.actionCues >= 2 && score >= 8);

    if (passesThreshold) {
      scoredList.push({ ...cand, totalFreq, score });
    }
  }

  // 3. 子串与粘连边界消歧（例如剔除“沈青舟眼”或完全依附于“沈青舟”的非独立前缀“沈青”）
  scoredList.sort((a, b) => b.score - a.score || b.name.length - a.name.length);
  const survivingAuto: ScoredCandidate[] = [];

  for (const cand of scoredList) {
    let shadowed = false;
    for (const kept of survivingAuto) {
      // Case A: cand 是已确认高分名字的超串粘连（如 kept="沈青舟", cand="沈青舟眼"）
      if (
        cand.name.length > kept.name.length &&
        cand.name.includes(kept.name) &&
        cand.totalFreq <= Math.max(1, Math.floor(kept.totalFreq * 0.25))
      ) {
        shadowed = true;
        break;
      }
      // Case B: cand 是已确认名字的子串（如 kept="沈青舟", cand="沈青" 或 "青舟"）
      if (kept.name.length > cand.name.length && kept.name.includes(cand.name)) {
        // 计算独立于 kept 之外出现的次数
        const independentFreq = cand.totalFreq - kept.totalFreq;
        if (independentFreq <= 0) {
          shadowed = true;
          break;
        }
      }
    }
    if (!shadowed) {
      survivingAuto.push(cand);
    }
  }

  // 4. 构建角色实体表（优先合并 Frontmatter 显式配置的角色与别名）
  interface WorkingCharacter {
    name: string;
    aliases: Set<string>;
    score: number;
    source: 'configured' | 'auto';
  }

  const workingChars: WorkingCharacter[] = [];
  const claimedTerms = new Set<string>();

  for (const [mainNameRaw, aliasesRaw] of Object.entries(frontmatter.characters)) {
    const mainName = mainNameRaw.trim();
    if (!mainName || ignoreSet.has(mainName)) continue;
    const cleanAliases = aliasesRaw
      .map((a) => a.trim())
      .filter((a) => a && a !== mainName && !ignoreSet.has(a));

    claimedTerms.add(mainName);
    cleanAliases.forEach((a) => claimedTerms.add(a));

    workingChars.push({
      name: mainName,
      aliases: new Set(cleanAliases),
      score: 1000,
      source: 'configured',
    });
  }

  // 将自动检测到的全名角色加入
  const nonHonorificAuto = survivingAuto.filter((c) => !HONORIFIC_RE.test(c.name));
  const honorificAuto = survivingAuto.filter((c) => HONORIFIC_RE.test(c.name));

  for (const cand of nonHonorificAuto) {
    if (claimedTerms.has(cand.name)) continue;
    claimedTerms.add(cand.name);
    workingChars.push({
      name: cand.name,
      aliases: new Set(),
      score: cand.score,
      source: 'auto',
    });
  }

  // 5. 智能别名自动归并：
  // (a) 若检测到独立出现的双字名（如“昭宁” -> “陆昭宁”）或亲昵称呼（如“阿青” -> “许青”），自动归并为唯一主角色别名
  for (let i = workingChars.length - 1; i >= 0; i--) {
    const sub = workingChars[i];
    if (sub.source === 'configured' || sub.name.length !== 2) continue;
    const matchingFull = workingChars.filter(
      (full) =>
        full !== sub &&
        full.name.length === 3 &&
        startsWithKnownSurname(full.name) &&
        full.name.endsWith(sub.name)
    );
    if (matchingFull.length === 1) {
      matchingFull[0].aliases.add(sub.name);
      workingChars.splice(i, 1);
      continue;
    }

    if (sub.name[0] === '阿' || sub.name[0] === '小') {
      const givenChar = sub.name[1];
      const matchingTwoChar = workingChars.filter(
        (full) =>
          full !== sub &&
          full.name.length === 2 &&
          COMMON_SINGLE_SURNAMES.has(full.name[0]) &&
          !HONORIFIC_RE.test(full.name) &&
          full.name[1] === givenChar
      );
      const anyOtherEndingWithChar = workingChars.some(
        (other) =>
          other !== sub &&
          !matchingTwoChar.includes(other) &&
          other.name.endsWith(givenChar)
      );
      if (matchingTwoChar.length === 1 && !anyOtherEndingWithChar) {
        matchingTwoChar[0].aliases.add(sub.name);
        workingChars.splice(i, 1);
      }
    }
  }

  // (b) 若检测到“姓+称谓”（如“沈公子”、“陆姑娘”），且当前角色表中该姓氏仅有唯一一名全名角色，则自动归并为该角色的称谓别名；否则作为独立称谓角色保留
  for (const hon of honorificAuto) {
    if (claimedTerms.has(hon.name)) continue;
    const hm = hon.name.match(HONORIFIC_RE);
    if (hm) {
      const surnamePrefix = hm[1];
      const sameSurnameChars = workingChars.filter(
        (c) =>
          c.name.length >= surnamePrefix.length + 1 &&
          c.name.startsWith(surnamePrefix) &&
          !HONORIFIC_RE.test(c.name)
      );
      if (sameSurnameChars.length === 1) {
        sameSurnameChars[0].aliases.add(hon.name);
        claimedTerms.add(hon.name);
        continue;
      }
    }
    claimedTerms.add(hon.name);
    workingChars.push({
      name: hon.name,
      aliases: new Set(),
      score: hon.score,
      source: 'auto',
    });
  }

  // (c) 顺带扫描正文中与唯一已知姓氏角色匹配的常见“姓+称谓”（即使该称谓只出现 1-2 次未单独跨过独立角色高门槛）
  const surnameOwnerMap = new Map<string, WorkingCharacter | null>();
  for (const ch of workingChars) {
    if (HONORIFIC_RE.test(ch.name)) continue;
    const surname =
      ch.name.length >= 3 && COMPOUND_SURNAMES.has(ch.name.slice(0, 2))
        ? ch.name.slice(0, 2)
        : COMMON_SINGLE_SURNAMES.has(ch.name[0])
          ? ch.name[0]
          : '';
    if (!surname) continue;
    if (!surnameOwnerMap.has(surname)) {
      surnameOwnerMap.set(surname, ch);
    } else {
      // 同姓存在多个角色（如林默、林远），不自动把“林公子”盲目归给其中一个
      surnameOwnerMap.set(surname, null);
    }
  }

  for (const m of joinedCorpus.matchAll(INLINE_HONORIFIC_SCAN_RE)) {
    const term = m[1];
    if (claimedTerms.has(term) || ignoreSet.has(term) || COMMON_NON_NAME_WORDS.has(term)) continue;
    const hm = term.match(HONORIFIC_RE);
    if (!hm) continue;
    const owner = surnameOwnerMap.get(hm[1]);
    if (owner) {
      owner.aliases.add(term);
      claimedTerms.add(term);
    }
  }

  // (d) 自动检测已确认三字姓名角色（单姓+双字名，如“陆昭宁”、“苏晚晴”）在正文中独立出现的双字名亲昵称呼（如“昭宁”、“晚晴”）
  for (const ch of workingChars) {
    if (
      ch.name.length === 3 &&
      COMMON_SINGLE_SURNAMES.has(ch.name[0]) &&
      !COMPOUND_SURNAMES.has(ch.name.slice(0, 2)) &&
      !HONORIFIC_RE.test(ch.name)
    ) {
      const givenName = ch.name.slice(1);
      if (
        claimedTerms.has(givenName) ||
        ignoreSet.has(givenName) ||
        COMMON_NON_NAME_WORDS.has(givenName)
      ) {
        continue;
      }
      // 确保没有其他已确认角色共享相同的双字名
      const conflict = workingChars.some(
        (other) => other !== ch && other.name.endsWith(givenName)
      );
      if (conflict) continue;

      const fullCount = countNonOverlapping(joinedCorpus, ch.name);
      const givenTotalCount = countNonOverlapping(joinedCorpus, givenName);
      if (givenTotalCount > fullCount) {
        ch.aliases.add(givenName);
        claimedTerms.add(givenName);
      }
    }
  }

  // (e) 自动检测已确认二字姓名角色（单姓+单名，如“许青”、“林默”）在正文中出现的“阿X / 小X / 老姓”亲昵称呼（如“阿青”）
  for (const ch of workingChars) {
    if (
      ch.name.length === 2 &&
      COMMON_SINGLE_SURNAMES.has(ch.name[0]) &&
      !HONORIFIC_RE.test(ch.name)
    ) {
      const surname = ch.name[0];
      const givenChar = ch.name[1];
      const givenCharShared = workingChars.some(
        (other) => other !== ch && other.name.endsWith(givenChar)
      );
      const nickCandidates: string[] = [];
      if (!givenCharShared) {
        nickCandidates.push(`阿${givenChar}`, `小${givenChar}`);
      }
      if (surnameOwnerMap.get(surname) === ch) {
        nickCandidates.push(`老${surname}`);
      }
      for (const nick of nickCandidates) {
        if (
          claimedTerms.has(nick) ||
          ignoreSet.has(nick) ||
          COMMON_NON_NAME_WORDS.has(nick)
        ) {
          continue;
        }
        if (countNonOverlapping(joinedCorpus, nick) >= 1) {
          ch.aliases.add(nick);
          claimedTerms.add(nick);
        }
      }
    }
  }

  if (workingChars.length === 0) {
    // 继续尝试英文角色检测
  }

  // 5.5 英文与中英混排角色自动检测（含 Title / Full Name / First & Last Name 自动归并）
  const enDetected = detectEnglishCharacters(narrativeBlocks, ignoreSet);
  for (const enChar of enDetected) {
    // 若 Frontmatter 已经声明了其中某个名字或别名，直接合并进对应已配置角色
    const existingConfigured = workingChars.find(
      (wc) =>
        wc.name === enChar.name ||
        wc.aliases.has(enChar.name) ||
        Array.from(enChar.aliases).some((a) => wc.name === a || wc.aliases.has(a))
    );
    if (existingConfigured) {
      if (enChar.name !== existingConfigured.name && !ignoreSet.has(enChar.name)) {
        existingConfigured.aliases.add(enChar.name);
        claimedTerms.add(enChar.name);
      }
      for (const a of enChar.aliases) {
        if (a !== existingConfigured.name && !ignoreSet.has(a)) {
          existingConfigured.aliases.add(a);
          claimedTerms.add(a);
        }
      }
      continue;
    }

    if (claimedTerms.has(enChar.name)) continue;
    claimedTerms.add(enChar.name);
    const cleanEnAliases = Array.from(enChar.aliases).filter(
      (a) => !claimedTerms.has(a) && !ignoreSet.has(a)
    );
    cleanEnAliases.forEach((a) => claimedTerms.add(a));

    workingChars.push({
      name: enChar.name,
      aliases: new Set(cleanEnAliases),
      score: enChar.score,
      source: 'auto',
    });
  }

  if (workingChars.length === 0) {
    return { characters: [], occurrences: [] };
  }

  // 6. 全文精确最长优先扫描（Longest-Match-First），生成不重叠的角色高亮坐标区间
  interface TermLookup {
    term: string;
    charIndex: number;
  }

  const lookupTerms: TermLookup[] = [];
  workingChars.forEach((wc, idx) => {
    lookupTerms.push({ term: wc.name, charIndex: idx });
    for (const alias of wc.aliases) {
      lookupTerms.push({ term: alias, charIndex: idx });
    }
  });
  // 最长词优先匹配，防止 "昭宁" 抢占 "陆昭宁" 的后两字
  lookupTerms.sort((a, b) => b.term.length - a.term.length);

  const allOccurrences: NvlCharacterOccurrence[] = [];
  const occByCharIndex: NvlCharacterOccurrence[][] = workingChars.map(() => []);

  for (const block of narrativeBlocks) {
    const text = block.bodyText;
    if (!text) continue;

    // 标记当前行已被匹配的字节位，杜绝重叠高亮
    const occupied = new Uint8Array(text.length);
    const blockMatches: NvlCharacterOccurrence[] = [];

    for (const { term, charIndex } of lookupTerms) {
      const latin = isLatinTerm(term);
      let searchPos = 0;
      while ((searchPos = text.indexOf(term, searchPos)) !== -1) {
        const endPos = searchPos + term.length;
        if (!isValidTermBoundary(text, searchPos, endPos, latin)) {
          searchPos += 1;
          continue;
        }
        let hasOverlap = false;
        for (let k = searchPos; k < endPos; k++) {
          if (occupied[k]) {
            hasOverlap = true;
            break;
          }
        }
        if (!hasOverlap) {
          for (let k = searchPos; k < endPos; k++) {
            occupied[k] = 1;
          }
          const occ: NvlCharacterOccurrence = {
            characterId: `char-${workingChars[charIndex].name}`,
            matchedText: term,
            from: block.bodyFrom + searchPos,
            to: block.bodyFrom + endPos,
            blockId: block.id,
            lineNumber: block.lineNumber,
          };
          blockMatches.push(occ);
          occByCharIndex[charIndex].push(occ);
        }
        searchPos += 1;
      }
    }

    blockMatches.sort((a, b) => a.from - b.from);
    allOccurrences.push(...blockMatches);
  }

  // 7. 组装角色结果，过滤掉全文命中为 0 的未出场角色（或保留显式配置？显式配置即使 0 次也可保留，自动检测必定 > 0）
  const rawResult = workingChars
    .map((wc, idx) => ({
      id: `char-${wc.name}`,
      name: wc.name,
      aliases: Array.from(wc.aliases),
      count: occByCharIndex[idx].length,
      score: wc.score,
      source: wc.source,
      occurrences: occByCharIndex[idx].sort((a, b) => a.from - b.from),
    }))
    .filter((c) => c.count > 0 || c.source === 'configured')
    .sort((a, b) => b.count - a.count || b.score - a.score);

  // 按稳定哈希 + 无冲突顺延分配轻阅 7 色矿物色
  const coloredCharacters: NvlCharacter[] = assignStableColors(rawResult);

  return {
    characters: coloredCharacters,
    occurrences: allOccurrences.sort((a, b) => a.from - b.from),
  };
}
