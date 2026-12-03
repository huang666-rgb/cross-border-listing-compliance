import {
  AI_LANGUAGE_LABELS,
  AI_LANGUAGE_NAMES,
  type AiLanguage,
  type RecommendKeywordsDto,
} from '../ai.dto.js';
import { RECOMMEND_KEYWORD_COUNT } from './rules.js';

export const KEYWORD_SYSTEM_PROMPT =
  '你是跨境电商关键词专家，熟悉 Amazon、Temu、TikTok 的搜索习惯。' +
  '只输出一个 JSON 对象，不要输出 Markdown、解释或多余文字。';

/** 关键词推荐提示词：只用商家给的事实，按搜索价值排序取前 3 */
export function buildKeywordPrompt(
  dto: RecommendKeywordsDto,
  targetLanguage: AiLanguage,
): string {
  const fields: Array<[string, string | undefined]> = [
    ['英文名', dto.nameEn],
    ['分类', dto.category],
    ['品牌', dto.brand],
    ['核心材质', dto.material],
    ['规格参数', dto.specs],
    ['使用场景', dto.scenarios],
    ['目标人群', dto.audience],
  ];
  const lines = [
    `商品名（中文）：${dto.productName.trim()}`,
    `目标平台：${dto.platform}`,
  ];
  for (const [label, value] of fields) {
    if (value?.trim()) lines.push(`${label}：${value.trim()}`);
  }

  const languageName = AI_LANGUAGE_NAMES[targetLanguage];
  const languageLabel = AI_LANGUAGE_LABELS[targetLanguage];

  return [
    ...lines,
    '',
    `请基于以上资料推荐 ${RECOMMEND_KEYWORD_COUNT} 个${languageName}（${languageLabel}）搜索关键词，要求：`,
    '- 1 个核心词（品类/产品名），1 个属性词（属性+品类），1 个场景或人群长尾词',
    `- 关键词必须使用${languageLabel}，不要混入其他语种（品牌名、型号、数字和单位可保留原文）`,
    '- 只能使用给定资料中的事实，不得编造参数、认证、销量或医疗功效',
    '- 不使用他人品牌名，不使用 best seller、guaranteed、free shipping 等风险词及其对应语种说法',
    '- 每个关键词 2-8 个词，去重，不要加引号',
    `- 按商家搜索价值从高到低排序，只返回 ${RECOMMEND_KEYWORD_COUNT} 个`,
    '',
    '返回 JSON，格式如下（不要加注释）：',
    '{"keywords":["core keyword","attribute keyword","scenario keyword"]}',
  ].join('\n');
}
