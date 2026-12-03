import {
  AI_LANGUAGE_LABELS,
  AI_LANGUAGE_NAMES,
  type AiCopyType,
  type AiLanguage,
  type GenerateCopyDto,
} from '../ai.dto.js';
import {
  BANNED_WORDS,
  CHEAP_TIERS,
  CJK_PATTERN,
  HEAD_CIRCUMFERENCE_HINTS,
  KEYWORD_MAX_TOTAL,
  LOAD_IMPLY_PHRASES,
  LOAD_RATING_CATEGORIES,
  PIECE_UNITS_RECOMMENDED,
  PLATFORM_RULES,
  SAFETY_CATEGORIES_FOR_FITMENT,
  STRONG_VAGUE_QUALIFIERS,
  TITLE_STRUCTURE_HINT,
  TITLE_SYNONYM_GROUPS,
  TITLE_WORD_MAX,
  UNSUPPORTED_PERFORMANCE_CLAIMS,
  UNSUPPORTED_SAFETY_CLAIMS,
  WEAK_VAGUE_QUALIFIERS,
} from './rules.js';

export const GENERATE_SYSTEM_PROMPT =
  '你是跨境电商文案专家，熟悉 Amazon、Temu、TikTok 的商品文案规范。' +
  '只输出一个 JSON 对象，不要输出 Markdown 代码块、解释或多余文字。';

/**
 * 文案生成提示词：商品事实 + 平台硬性要求 + JSON 输出结构。
 * 所有数值来自 PLATFORM_RULES，改规则只需改 rules.ts。
 */
export function buildGeneratePrompt(
  dto: GenerateCopyDto,
  keywords: string[],
  targetLanguage: AiLanguage,
): string {
  const rule = PLATFORM_RULES[dto.platform];
  const tone = dto.brandTone?.trim() || '专业可靠';
  const tier = CHEAP_TIERS.has(tone)
    ? '突出性价比，减少形容词堆砌'
    : `整体语感：${tone}`;
  const keywordText =
    keywords.length > 0
      ? keywords.join(', ')
      : '无（可自然补充 1-2 个相关长尾词）';
  const languageName = AI_LANGUAGE_NAMES[targetLanguage];
  const languageLabel = AI_LANGUAGE_LABELS[targetLanguage];
  const typeInstruction: Record<AiCopyType, string> = {
    整套文案: `输出标题、一句话卖点、恰好 ${rule.bulletMax} 条卖点（不能多也不能少）、详情描述、后台搜索词，五部分都要有内容`,
    标题: '只输出标题与一句话卖点：bullets 返回空数组，description 与 backendTerms 返回空字符串',
    五点卖点: `只输出一句话卖点与卖点，条数恰好 ${rule.bulletMax} 条：title、description、backendTerms 返回空字符串`,
    详情: '只输出详情：title、highlight 返回空字符串，bullets 返回空数组，backendTerms 返回空字符串',
  };

  const fitment = dto.fitment?.trim() ?? '';
  const certs = (dto.certs ?? [])
    .map((item) => item.trim())
    .filter((item) => item !== '');

  const brand = dto.brand?.trim() ?? '';
  const synonymExamples = TITLE_SYNONYM_GROUPS.map((group) => group.slice(0, 3).join(' / '))
    .slice(0, 5)
    .join('；');

  const titleRules = [
    '',
    '标题结构规则（亚马逊强约束，违反视为失败）：',
    `- 标题必须按「${TITLE_STRUCTURE_HINT}」组织，品牌必须在最前面`,
    brand && !CJK_PATTERN.test(brand)
      ? `- 本商品品牌为「${brand}」，标题必须以「${brand}」开头`
      : brand
        ? `- 本商品品牌「${brand}」是中文名，标题品牌位必须写其备案英文名`
        : '- 若素材给出品牌，标题必须以该品牌开头',
    brand && CJK_PATTERN.test(brand)
      ? `- 品牌「${brand}」是中文名，不得直接写进标题品牌位：请改用其备案英文名（如 LONCIN），无法确定时用商品名里的英文品牌词，中文名只留在中文参考稿`
      : '- 品牌位与 Brand 字段必须是英文（拉丁字母）品牌名，中文品牌名只能出现在中文参考稿',
    '- 禁止用车型代码（如 CB650R、CBR650R）开头，车型代码只能出现在型号 / 适配位置；车型代码常为他厂商标，占品牌位有侵权风险',
    `- 禁止同义词堆砌：同一商品只用一个叫法，以下每组只能出现一个：${synonymExamples}`,
    `- 标题内同一实词最多出现 ${TITLE_WORD_MAX} 次，禁止用重复词填充标题`,
    '- 标题用最少信息描述商品，不要堆砌近义词，否则会被平台 AI 自动改写',
    `- 件数只用 ${PIECE_UNITS_RECOMMENDED[0]} / ${PIECE_UNITS_RECOMMENDED[2]} 这类写法；Set 表示成套多件，单件商品绝对禁止写 1 Set（会被判描述不符）`,
    '',
    '宣称规则（所有品类，违反视为失败）：',
    `- 禁止无证据的绩效 / 耐用性宣称：${UNSUPPORTED_PERFORMANCE_CLAIMS.slice(0, 12).join('、')}；除非素材提供检测报告，否则不得声称防锈、耐候、抗冲击、缓冲等`,
    `- 禁止强模糊限定词：${STRONG_VAGUE_QUALIFIERS.slice(0, 6).join('、')}`,
    `- 谨慎使用弱模糊词（${WEAK_VAGUE_QUALIFIERS.slice(0, 5).join('、')}）；尤其不得与耐候 / 耐用宣称搭配（如 everyday rust resistance 属夸大）`,
    '- 只写可验证的客观构造：材质、表面处理工艺、尺寸、安装方式、包装清单',
  ];

  const isSafetyPart = SAFETY_CATEGORIES_FOR_FITMENT.some(
    (item) => item === (dto.category ?? '').trim(),
  );
  const safetyRules = isSafetyPart
    ? [
        '',
        '安全件（头盔）专项规则（最高优先级，违反视为生成失败）：',
        '- 头盔按头围 / 尺码适配，绝对禁止按摩托车车型适配：不得出现 CB650R、CBR650R 等任何车型代码，不得写"适配 XX 车型""专为 XX 设计"',
        '- 禁止出现车型品牌名；头盔不是车身配件，不得借用任何摩托车品牌或车型做适配宣传',
        `- 必须写明头围 / 尺码信息（如尺码表、头围 cm 范围），正确表述参考：${HEAD_CIRCUMFERENCE_HINTS.slice(0, 4).join(' / ')}`,
        `- 禁止无证据的安全 / 性能宣称：${UNSUPPORTED_SAFETY_CLAIMS.slice(0, 9).join('、')}；如需描述结构，只写可验证的客观构造（如 ABS 外壳、EPS 内衬、可拆卸内衬、通风口）`,
        '- 认证只能在已声明列表中原样出现；没有认证时不得暗示通过任何安全标准',
        '- 详情不要写"外壳形状匹配骑行姿态"这类无依据的适配性描述',
      ]
    : [];

  const isLoadCategory = LOAD_RATING_CATEGORIES.some(
    (item) => item === (dto.category ?? '').trim(),
  );
  const loadRules = isLoadCategory
    ? [
        '',
        '承重类目专项规则（尾架 / 货架 / 行李架，违反视为生成失败）：',
        '- 必须写明数字载重上限，写法如「Max load 5 kg / 11 lb」；数字只能取自素材提供的承重参数，素材没给就不得编造，也不得用文字暗示承载能力',
        `- 禁止用这些说法代替数字：${LOAD_IMPLY_PHRASES.slice(0, 8).join('、')}`,
        '- 必须写明禁止坐人 / 载客的免责句：「Never sit or stand on the rack. Not for use with a passenger.」（按目标语种翻译，语气必须明确）',
        '- 载重与免责两条都写进卖点与详情，不能只写其一',
      ]
    : [];

  return [
    `商品名：${dto.productName.trim()}`,
    `品牌：${brand || '未提供，标题按素材内容判断，不得编造品牌'}`,
    `目标平台：${dto.platform}`,
    `目标语种：${languageName}（${languageLabel}），交付稿必须全文使用该语种`,
    `品牌调性：${tier}`,
    `需要自然融入的关键词：${keywordText}`,
    `适配车型（fitment）：${fitment || '未提供，禁止编造任何适配车型'}`,
    `已持认证（只能原样使用，不能改写、不能新增）：${
      certs.length > 0 ? certs.join(' / ') : '无，禁止出现任何认证或 approved 表述'
    }`,
    `文案类型：${dto.copyType}（${typeInstruction[dto.copyType]}）`,
    '',
    '平台硬性要求（违反任意一条都算失败）：',
    `- ${languageLabel}标题不超过 ${rule.titleMax} 字符，中文标题仅作参考`,
    `- ${languageLabel}一句话卖点（highlight）不超过 ${rule.highlightMax} 字符`,
    `- ${languageLabel}卖点恰好 ${rule.bulletMax} 条，每条不超过 ${rule.bulletLenMax} 字符，前 150 字符内说完核心信息`,
    `- ${languageLabel}详情不超过 ${rule.descMax} 字符`,
    `- 后台搜索词 backendTerms 不超过 ${rule.backendTermsBytesMax} 字节（按 UTF-8 字节计，不是字符），用空格分隔`,
    `- 禁止出现这些风险词及其对应语种说法：${BANNED_WORDS.join(', ')}`,
    '- 不得编造认证、销量、医疗功效或绝对化承诺',
    '- 认证只允许原样出现上面列出的已持认证；禁止写 DOT approved、ECE approved 之类未持证表述',
    '- 禁止出现车型品牌名（Honda、Yamaha、本田、雅马哈、哈雷等）；车型代码（如 CB650R）只能用来说明适配型号，不得出现在标题开头或品牌位',
    '- 适配车型必须与给定 fitment 完全一致，不能改写车型代码或年份区间',
    `- ${languageLabel}为交付稿，中文为内部参考，两者卖点条数必须一致`,
    '- 卖点要具体、可验证，避免空泛口号',
    ...titleRules,
    ...safetyRules,
    ...loadRules,
    '',
    '关键词使用规则（平台把关键词堆砌列为滥用，请严格遵守）：',
    `- 关键词要自然融入正文：长尾短语可拆成词组分散写，不必整串照抄；同一个关键词合计最多出现 ${KEYWORD_MAX_TOTAL} 次，同一字段内不得超过 1 次`,
    '- 关键词必须融进完整句子，禁止用逗号、竖线、斜杠、顿号把多个关键词连成清单，也不要把标题写成关键词串',
    '- 每个卖点、每段详情都要有独立信息，不要为了埋词反复改写同一句意思',
    '- 关键词若为英文，可保留原文并自然融入目标语种句子，但不得生硬堆砌',
    '- 后台搜索词 backendTerms 只用于后台检索，禁止把它的内容、关键词清单或 Keywords / Search terms 这类字样写进标题、卖点、详情',
    '',
    '详情写作规则：',
    '- 详情只描述商品本身：结构、材质、规格、适配车型、安装方式、使用场景、包装清单、保养说明',
    '- 详情建议 800~1500 字符，前 500 字符写清核心信息（商品卡只展示开头部分）',
    '- 不得出现搜索词清单、后台字段、平台规则说明，也不得逐条复述卖点原文',
    '- 详情写成连贯段落，不要用逗号堆叠形容词或同义词',
    '',
    '返回 JSON，结构如下（不要加注释）：',
    '{"zh":{"title":"中文标题","highlight":"中文一句话卖点","bullets":["中文卖点"],"description":"中文详情","backendTerms":"中文搜索词"},' +
      '"target":{"title":"目标语种标题","highlight":"目标语种一句话卖点","bullets":["目标语种卖点"],"description":"目标语种详情","backendTerms":"目标语种搜索词"}}',
  ].join('\n');
}
