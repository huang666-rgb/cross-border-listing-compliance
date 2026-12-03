import type { AiPlatform } from '../ai.dto.js';

export interface PlatformRule {
  titleMax: number;
  highlightMax: number;
  bulletMax: number;
  bulletLenMax: number;
  descMax: number;
  /** backend_terms 按 UTF-8 字节计，不是字符 */
  backendTermsBytesMax: number;
}

/**
 * 平台字数额度（按 2026-11 各平台公开规则校准）
 * - 亚马逊：2026-07-27 起全类目标题硬上限 75 字符（媒体类除外）；Item Highlights 125 字符；
 *   五点每条 255 字符以内（前端展示与索引友好）；详情 2000 字符；后台搜索词 250 字节以内。
 * - Temu：商品名上限 500 字符；五点合计 700 字符、最多 6 行（6 条 × 116 字符）；详情上限 10000 字符。
 * - TikTok Shop：标题上限 255 字符；官方建议单个卖点 250 字符以内、3-5 条；商品描述上限 10000 字符，
 *   商品卡只展示开头约 500 字符，所以核心信息必须前置（500 是展示建议，不是硬上限）。
 * 说明：highlight（一句话卖点）与 backend terms 并非三平台都有独立字段，
 * 属系统自定义的演示额度，改动时请与前端 LENGTH_RULES 同步。
 */
export const PLATFORM_RULES: Record<AiPlatform, PlatformRule> = {
  亚马逊: {
    titleMax: 75,
    highlightMax: 125,
    bulletMax: 5,
    bulletLenMax: 255,
    descMax: 2000,
    backendTermsBytesMax: 249,
  },
  Temu: {
    titleMax: 500,
    highlightMax: 125,
    bulletMax: 6,
    bulletLenMax: 116,
    descMax: 10000,
    backendTermsBytesMax: 200,
  },
  TikTok: {
    titleMax: 255,
    highlightMax: 150,
    bulletMax: 5,
    bulletLenMax: 250,
    descMax: 10000,
    backendTermsBytesMax: 150,
  },
};

/** 车型品牌词：fitment 只允许写车型代码，避免侵权与适配错误 */
export const VEHICLE_BRANDS = [
  'honda',
  'yamaha',
  'suzuki',
  'kawasaki',
  'harley',
  'ducati',
  'triumph',
  'aprilia',
  'ktm',
  '本田',
  '雅马哈',
  '铃木',
  '川崎',
  '哈雷',
  '杜卡迪',
  '宝马',
];

/** 未持证却声称通过审核的措辞，出现即拦截 */
export const CERT_BAD_PHRASES = [
  'dot approved',
  'ece approved',
  'approved by dot',
  'certified by dot',
  'fda approved',
];

/** 各平台通用的风险词，生成与重写都禁止出现 */
export const BANNED_WORDS = [
  'best seller',
  '#1',
  'guaranteed',
  'free shipping',
  'fda',
  'cure',
  'miracle',
  'bestseller',
  'garantiert',
  'kostenloser versand',
  'meilleure vente',
  'livraison gratuite',
  '送料無料',
  '絶対',
];

/** 同一关键词在单个字段（标题 / 单条卖点 / 详情）内允许出现的次数，超过即判关键词堆砌 */
export const KEYWORD_MAX_PER_FIELD = 1;

/**
 * 同一关键词在买家可见正文（标题+一句话卖点+卖点+详情）合计出现的建议上限。
 * 仅用于生成后的提示，不再阻断生成：商品名类关键词自然出现两三次是正常的。
 */
export const KEYWORD_MAX_TOTAL = 3;

/** 长尾关键词按词元覆盖率判定是否已自然融入，达到该比例即算覆盖（避免要求整串照抄） */
export const KEYWORD_TOKEN_COVERAGE = 0.6;

/** 至少要有该比例的关键词被覆盖，否则判关键词覆盖不足 */
export const KEYWORD_MIN_COVERED_RATIO = 0.5;

/**
 * 安全件（头盔）禁止按车型宣称适配。
 * 头盔按头围/尺码适配，车型适配属于误导性声明，且车型代码常带品牌商标风险。
 */
export const SAFETY_CATEGORIES_FOR_FITMENT = ['头盔'] as const;

/** 常见摩托车车型代码模式，头盔文案出现即视为「按车型适配」违规 */
export const VEHICLE_MODEL_PATTERN =
  /\b(?:cb|cbr|gsxr?|ninja|yzf|mt|duke|vfr|drz|klx|crf|gs|zx|er|cbx|cbrr)\s*-?\s*\d{2,4}[a-z]?\b/gi;

/** 车型适配引导词，与车型代码同时出现时强化违规判定（头盔违规判定专用） */
export const FITMENT_LEAD_PHRASES = [
  'fits',
  'fit for',
  'compatible with',
  'designed for',
  'suitable for',
  '适配',
  '适用于',
  '专为',
];

/**
 * 配件适配声明引导词：判断非安全件标题是否显式声明了车型适配。
 * 与 FITMENT_LEAD_PHRASES 分开——后者是头盔违规判定的强化词，
 * 泛化的 "for" 是配件类目合法写法（for Honda CB650R），不能混进头盔规则。
 */
export const FITMENT_DECL_PHRASES = [
  'for',
  'fit for',
  'fits',
  'compatible with',
  'designed for',
  'suitable for',
  '适配',
  '适用于',
  '专为',
];

/** 头围适配的正确表述，头盔文案应出现其中之一 */
export const HEAD_CIRCUMFERENCE_HINTS = [
  'head circumference',
  'head size',
  'cm',
  'size chart',
  '头围',
  '尺码',
  '尺寸',
];

/**
 * 无证据的安全 / 性能宣称：头盔类目审核最严，出现即要求提供检测报告或删除。
 * 仅拦截明确的性能断言，不含 ABS、EPS 等纯材质词。
 */
export const UNSUPPORTED_SAFETY_CLAIMS = [
  'absorbs impact',
  'impact absorption',
  'absorb shock',
  'shock absorption',
  'structural rigidity',
  'reduces wind noise',
  'wind noise reduction',
  'wide field of vision',
  'wide vision',
  'maximum protection',
  'superior protection',
  'best protection',
  '吸收冲击',
  '吸能',
  '结构刚性',
  '降低风噪',
  '宽视野',
  '最佳防护',
];

/**
 * 亚马逊标题结构：品牌 + 产品类型 + 核心属性 + 件数 + 型号。
 * 品牌不在首位即不合规；把车型代码放首位既有结构问题、也占用了品牌位。
 */
export const TITLE_STRUCTURE_HINT = '品牌 + 产品类型 + 核心属性 + 件数 + 型号';

/** 标题件数表述，用于判断是否交代了件数 */
export const TITLE_PIECE_HINTS = [
  'set',
  'pack',
  'pcs',
  'pc',
  'piece',
  'pair',
  'x2',
  'x4',
  '2pcs',
  '4pcs',
  '件套',
  '套装',
  '件装',
  '個',
  '入り',
  'stück',
  'pièce',
];

/**
 * 标题同义词组：同一组内出现 2 个及以上即判同义词堆砌（关键词填充）。
 * 组内为同一商品的不同叫法，标题只能用最少信息描述商品。
 */
export const TITLE_SYNONYM_GROUPS: string[][] = [
  ['engine guard', 'crash bar', 'crash guard', 'engine bar', 'protection bar', 'fall guard', 'engine protector'],
  ['saddlebag', 'side bag', 'pannier', 'side case'],
  ['tail light', 'taillight', 'rear light'],
  ['headlight', 'head light', 'front light'],
  ['fender', 'mudguard', 'mud guard'],
  ['windscreen', 'windshield', 'wind screen'],
  ['mirror', 'rearview mirror', 'rear view mirror'],
  ['muffler', 'exhaust pipe', 'silencer'],
  ['chain', 'drive chain'],
  ['sprocket', 'chain wheel'],
  ['grab bar', 'pillion bar', 'passenger bar'],
  ['crash bar', 'crash cage', 'protection cage'],
  ['footpeg', 'foot peg', 'rider peg'],
  ['seat', 'saddle', 'cushion'],
];

/** 标题内允许的停用词，统计重复词时忽略 */
export const TITLE_STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'a',
  'an',
  'of',
  'to',
  'in',
  'on',
  'or',
  'by',
]);

/** 同一实词在标题中出现的最大次数，超过即判重复堆砌 */
export const TITLE_WORD_MAX = 2;

/**
 * 无证据的绩效 / 耐用性宣称（通用，不限品类）。
 * 出现即要求提供测试报告（如盐雾、耐磨、冲击），无法举证必须删除。
 */
export const UNSUPPORTED_PERFORMANCE_CLAIMS = [
  'buffer layer',
  'takes the first contact',
  'first contact',
  'absorbs impact',
  'impact absorption',
  'absorb shock',
  'shock absorption',
  'rust resistance',
  'rust and weather resistance',
  'weather resistance',
  'corrosion resistance',
  'salt spray',
  'anti-rust',
  'rustproof',
  'weatherproof',
  'impact resistant',
  'scratch resistant',
  '缓冲层',
  '率先接触',
  '第一接触',
  '防锈',
  '耐候',
  '抗腐蚀',
  '耐盐雾',
  '抗冲击',
  '耐刮擦',
];

/** 单独出现即属夸大的强模糊限定词 */
export const STRONG_VAGUE_QUALIFIERS = [
  'premium quality',
  'best quality',
  'high quality',
  'top quality',
  'professional grade',
  'perfect quality',
  '100% quality',
  '顶级品质',
  '高品质',
  '顶级',
];

/**
 * 弱模糊限定词：单独出现可能正常（如 everyday use 是场景描述），
 * 但与绩效 / 耐用性宣称同现时即放大成夸大声明。
 */
export const WEAK_VAGUE_QUALIFIERS = [
  'everyday',
  'long lasting',
  'long-lasting',
  'durable',
  'heavy duty',
  'super strong',
  '日常',
  '持久',
  '耐用',
  '超强',
];

/** 正文里出现即说明把后台字段写进了买家可见内容 */
export const BACKEND_FIELD_PHRASES = [
  'keywords:',
  'keyword:',
  'search terms',
  'search term',
  'backend terms',
  'backend keywords',
  '关键词：',
  '关键词:',
  '搜索词：',
  '搜索词:',
];

/**
 * 中文字符检测：美站 / 欧洲站标题品牌位与 Brand 字段必须是备案英文（拉丁字母）品牌名，
 * 中文名只允许出现在包装、说明书与中文参考稿里。
 */
export const CJK_PATTERN = /[\u3400-\u4dbf\u4e00-\u9fff]/;

/** 亚马逊官方件数写法；Set 表示成套多件，单件商品写 1 Set 属规格表述不实 */
export const PIECE_UNITS_RECOMMENDED = ['1 Pack', '1 Piece', '2 PCS'];

/** 标题中「N Set / N 套」的件数表述，N 为 1 且商品为单件时即为不实描述 */
export const SET_PIECE_PATTERN = /\b(\d+)\s*-?\s*sets?\b|(\d+)\s*套/gi;

/**
 * 承重类目：必须写数字载重上限 + 禁止坐人 / 载客免责语。
 * 这类商品退货与索赔的头号原因是「压弯了 / 坐上去断了」，两条缺一不可。
 */
export const LOAD_RATING_CATEGORIES = [
  '尾架',
  '后尾架',
  '货架',
  '后货架',
  '行李架',
  '尾箱架',
  '载物架',
  '行李框',
  '后支架',
  '尾板',
];

/**
 * 数字载重上限的正确写法，覆盖四类目标语种：
 * Max load 5 kg / 11 lb、Traglast 5 kg、Charge max. 5 kg、耐荷重 5kg、承重 15kg
 */
export const LOAD_RATING_PATTERN =
  /(?:max(?:imum)?\.?\s*(?:load|capacity|weight|traglast|belastung)|load\s*(?:capacity|rating|limit)|traglast|maximale?\s+belastung|charge\s*max\.?(?:imale?)?|耐荷重|荷重|積載量|承重|载重)\s*[:：]?\s*(?:up\s*to\s*|max\.?\s*|約)?\d+(?:[.,]\d+)?\s*(?:kgs?|kilograms?|lbs?|pounds?|公斤|千克|磅|キロ)/i;

/** 载客 / 坐人免责语：承重类目必须出现其中之一（含日语、德语、法语写法） */
export const NO_RIDER_DISCLAIMER_PATTERNS: RegExp[] = [
  /never\s+(?:sit|stand)/i,
  /do\s+not\s+(?:sit|stand|ride)/i,
  /not\s+for\s+use\s+with\s+(?:a\s+)?passenger/i,
  /not\s+(?:designed|intended)\s+(?:to\s+carry|for)\s+(?:a\s+)?(?:passenger|people|riders?)/i,
  /no\s+passengers?/i,
  /(?:乗|立)っ[^。]{0,12}ないで/,
  /同乗者/,
  /載せないで/,
  /nicht\s+(?:darauf\s+)?(?:setzen|stellen|stehen|sitzen)/i,
  /kein(?:e)?\s+(?:sozius|beifahrer)/i,
  /ne\s+pas\s+(?:s'asseoir|monter|se\s+tenir)/i,
  /(?:pas|sans)\s+de?\s+passager/i,
  /禁止坐人/,
  /不可载人/,
  /不得载人/,
  /禁止载人/,
];

/**
 * 暗示承载能力但没有数字的表述：与"无证据宣称"同源，但更具体——
 * 说了加固筋、分散载荷却不给载重数字，等于把举证责任留给买家。
 */
export const LOAD_IMPLY_PHRASES = [
  'spread the load',
  'spreads the load',
  'load bearing',
  'load-bearing',
  'reinforcing rib',
  'reinforcing ribs',
  'reinforced rib',
  'reinforced ribs',
  'supports the weight',
  'weight distribution',
  'carry heavy loads',
  'heavy load capacity',
  '加固筋',
  '加强筋',
  '分散载荷',
  '承重能力',
  '承载能力',
];

export const CHEAP_TIERS = new Set(['高性价比']);

/** 系统固定推荐 3 个词，其余由商家自行补充 */
export const RECOMMEND_KEYWORD_COUNT = 3;
