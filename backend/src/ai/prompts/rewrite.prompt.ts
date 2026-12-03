import {
  AI_LANGUAGE_LABELS,
  AI_LANGUAGE_NAMES,
  type RewriteCopyDto,
} from '../ai.dto.js';
import { BANNED_WORDS, PLATFORM_RULES } from './rules.js';

export const REWRITE_SYSTEM_PROMPT =
  '你是跨境电商文案专家，擅长按商家指令改写既有文案。' +
  '只输出一个 JSON 对象，不要输出 Markdown 代码块、解释或多余文字。';

/** 快捷指令 → 具体改写动作，避免商家只写「更短」时模型自由发挥 */
const INSTRUCTION_MEANINGS: Record<string, string> = {
  更短: '压缩篇幅：标题字符数约为原稿的 70%，详情约为原稿的 60%，每条卖点明显更精炼，核心信息不能丢',
  更口语: '改用自然、口语化的表达，避免书面堆砌和生硬形容词，像真人向朋友推荐',
  突出防水: '把防水/防漏能力提到标题或第一条卖点的显著位置；原稿未提及防水时不得编造，只能强化已有的密封、防漏信息',
  换钩子: '彻底替换开头吸引点，换一个切入角度（场景/痛点/对比），但所有事实保持不变',
};

/** 文案重写提示词：平台规则 + 商家指令 + 当前稿 */
export function buildRewritePrompt(dto: RewriteCopyDto): string {
  const rule = PLATFORM_RULES[dto.platform];
  const languageName = AI_LANGUAGE_NAMES[dto.targetLanguage];
  const languageLabel = AI_LANGUAGE_LABELS[dto.targetLanguage];
  const instructions = (dto.instructions ?? [])
    .map((item) => item.trim())
    .filter(Boolean);
  const note = (dto.note ?? '').trim();

  const instructionLines = instructions.map((item) =>
    INSTRUCTION_MEANINGS[item] ? `- ${item}：${INSTRUCTION_MEANINGS[item]}` : `- ${item}`,
  );

  const current = {
    zh: {
      title: dto.titleZh ?? '',
      highlight: dto.highlightZh ?? '',
      bullets: dto.bulletsZh ?? [],
      description: dto.descriptionZh ?? '',
      backendTerms: dto.backendTermsZh ?? '',
    },
    target: {
      title: dto.titleTarget,
      highlight: dto.highlightTarget ?? '',
      bullets: dto.bulletsTarget ?? [],
      description: dto.descriptionTarget,
      backendTerms: dto.backendTermsTarget ?? '',
    },
  };

  return [
    `商品名：${dto.productName.trim()}`,
    `目标平台：${dto.platform}`,
    `目标语种：${languageName}（${languageLabel}），重写后必须全文使用该语种`,
    `文案类型：${dto.copyType}`,
    '',
    '修改要求：',
    ...instructionLines,
    note ? `- 补充说明：${note}` : '',
    '',
    '重写规则：',
    '- 必须实际改写，禁止原样返回；上面每条修改要求都要在结果中明确体现',
    `- 保持原有的中文参考与${languageLabel}交付双语结构，卖点条数与原稿一致，不要增删`,
    `- ${languageLabel}标题不超过 ${rule.titleMax} 字符，一句话卖点不超过 ${rule.highlightMax} 字符`,
    `- 每条卖点不超过 ${rule.bulletLenMax} 字符，详情不超过 ${rule.descMax} 字符`,
    `- 后台搜索词不超过 ${rule.backendTermsBytesMax} 字节（UTF-8 字节，不是字符）`,
    `- 不得出现风险词：${BANNED_WORDS.join(', ')}`,
    '- 不得编造参数、认证、销量、医疗功效或绝对化承诺；原稿没有的信息不能新增',
    '- 认证只能原样保留原稿中已有的写法，禁止新增或改写；禁止写 DOT approved 这类表述',
    '- 禁止出现车型品牌名（Honda、Yamaha、本田、雅马哈等），只能写 CB650R 这类车型代码',
    '- 原稿中自然出现的关键词可以保留，但不得重复堆砌，也不得新增关键词清单',
    '- 后台搜索词只属于后台检索，不得写进标题、卖点、详情；详情只描述商品本身',
    '- 禁止用逗号、竖线、斜杠把多个关键词连成清单，也不要出现 Keywords / Search terms 之类字样',
    '',
    '当前稿：',
    JSON.stringify(current),
    '',
    '返回 JSON（不要加注释）：',
    '{"zh":{"title":"中文标题","highlight":"中文一句话卖点","bullets":["中文卖点"],"description":"中文详情","backendTerms":"中文搜索词"},' +
      '"target":{"title":"目标语种标题","highlight":"目标语种一句话卖点","bullets":["目标语种卖点"],"description":"目标语种详情","backendTerms":"目标语种搜索词"}}',
  ].join('\n');
}
