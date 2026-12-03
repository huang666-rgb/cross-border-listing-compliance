import {
  AI_LANGUAGE_LABELS,
  AI_LANGUAGE_NAMES,
  type FixCopyDto,
} from '../ai.dto.js';
import type { CopyContent, CopyViolation } from '../ai.types.js';
import {
  CJK_PATTERN,
  HEAD_CIRCUMFERENCE_HINTS,
  LOAD_IMPLY_PHRASES,
  LOAD_RATING_CATEGORIES,
  PIECE_UNITS_RECOMMENDED,
  PLATFORM_RULES,
  SAFETY_CATEGORIES_FOR_FITMENT,
  TITLE_STRUCTURE_HINT,
  TITLE_SYNONYM_GROUPS,
  TITLE_WORD_MAX,
  UNSUPPORTED_PERFORMANCE_CLAIMS,
  UNSUPPORTED_SAFETY_CLAIMS,
} from './rules.js';

export const FIX_SYSTEM_PROMPT =
  '你是跨境电商文案修正助手，只按违规清单做最小必要修改，' +
  '不新增商品未声明的认证、材质或性能。' +
  '只输出一个 JSON 对象，不要输出 Markdown 代码块、解释或多余文字。';

/** 合规修正提示词：上版文案 + 后端检测出的违规项清单 */
export function buildFixPrompt(
  dto: FixCopyDto,
  current: { zh: CopyContent; target: CopyContent },
  violations: CopyViolation[],
): string {
  const rule = PLATFORM_RULES[dto.platform];
  const languageName = AI_LANGUAGE_NAMES[dto.targetLanguage];
  const languageLabel = AI_LANGUAGE_LABELS[dto.targetLanguage];
  const certs = (dto.certs ?? [])
    .map((item) => item.trim())
    .filter((item) => item !== '');

  const instructionLines = violations.map(
    (item) => `- [${item.category}] ${item.field}：${item.instruction}`,
  );

  const brand = dto.brand?.trim() ?? '';
  const titleRules = [
    `- 标题改为「${TITLE_STRUCTURE_HINT}」结构，品牌必须在最前面${
      brand ? `（本商品品牌：${brand}${CJK_PATTERN.test(brand) ? '，中文名，须换写成备案英文名' : ''}）` : ''
    }`,
    brand && CJK_PATTERN.test(brand)
      ? `- 品牌「${brand}」是中文名，不得直接写进标题品牌位：改用其备案英文名（如 LONCIN），中文名只留在中文参考稿`
      : '- 品牌位必须是英文（拉丁字母）品牌名，中文品牌名只能出现在中文参考稿',
    '- 删除开头或品牌位的车型代码（如 CB650R），车型代码只能留在型号 / 适配位置',
    `- 删除同义词堆砌，同一组只留一个：${TITLE_SYNONYM_GROUPS.slice(0, 4).map((group) => group.slice(0, 3).join(' / ')).join('；')}`,
    `- 标题内同一实词最多出现 ${TITLE_WORD_MAX} 次，删掉重复词`,
    `- 件数只用 ${PIECE_UNITS_RECOMMENDED[0]} / ${PIECE_UNITS_RECOMMENDED[2]} 这类写法；Set 表示成套多件，单件商品必须改成 1 Pack 或 1 Piece，不能保留 1 Set`,
    '',
    '- 删除无证据的绩效 / 耐用性宣称，无法提供检测报告就改成客观构造描述',
    '- 删除强模糊限定词，以及 everyday / durable 与耐候宣称的搭配',
  ];

  const isSafetyPart = SAFETY_CATEGORIES_FOR_FITMENT.some(
    (item) => item === (dto.category ?? '').trim(),
  );
  const safetyRules = isSafetyPart
    ? [
        '- 安全件（头盔）按头围 / 尺码适配：删除一切车型代码与"适配 XX 车型"表述（如 CB650R、CBR650R），改用头围 / 尺码信息',
        `- 删除无证据的安全 / 性能宣称（${UNSUPPORTED_SAFETY_CLAIMS.slice(0, 6).join('、')}），只保留可验证的客观构造描述`,
        `- 头围 / 尺码表述参考：${HEAD_CIRCUMFERENCE_HINTS.slice(0, 4).join(' / ')}`,
        '- 认证只能原样使用已声明项，未声明不得暗示通过任何安全标准',
      ]
    : [];

  const isLoadCategory = LOAD_RATING_CATEGORIES.some(
    (item) => item === (dto.category ?? '').trim(),
  );
  const loadRules = isLoadCategory
    ? [
        '- 承重类目必须补数字载重上限（如 Max load 5 kg / 11 lb）：只有素材给出了承重数值才能写，未给出就删除「加固筋 / 分散载荷」这类暗示承载的表述，绝不编造数字',
        `- 不要用这些说法代替数字：${LOAD_IMPLY_PHRASES.slice(0, 8).join('、')}`,
        '- 承重类目必须补禁止坐人 / 载客免责句：Never sit or stand on the rack. Not for use with a passenger.（按目标语种翻译）',
      ]
    : [];

  return [
    '上版文案（JSON）：',
    JSON.stringify(current),
    '',
    `商品名：${dto.productName.trim()}`,
    `目标平台：${dto.platform}`,
    `目标语种：${languageName}（${languageLabel}）`,
    `已持认证（只能原样保留，不能新增或改写）：${
      certs.length > 0 ? certs.join(' / ') : '无，正文不得出现任何认证宣称'
    }`,
    '',
    '违规项与修正指令（必须逐项执行，不可保留违规表述）：',
    ...instructionLines,
    '',
    '修正要求：',
    '- 仅修改上述违规项，其他合规内容保持不变',
    `- 交付稿仍使用${languageLabel}，中文参考同步修改，两者内容一致、卖点条数一致`,
    `- 字数上限：标题 ${rule.titleMax}、一句话卖点 ${rule.highlightMax}、每条卖点 ${rule.bulletLenMax}、详情 ${rule.descMax} 字符，后台搜索词 ${rule.backendTermsBytesMax} 字节（UTF-8）`,
    '- 不新增任何未在原产品数据中体现的认证、材质、性能、适配车型或数据',
    '- 不得出现风险词与车型品牌名；认证只能原样使用已声明项',
    '- 同一关键词在标题、一句话卖点、卖点、详情中合计最多出现 2 次，同一字段内最多 1 次；'
    + '修复堆砌优先级最高，可直接删掉多余的关键词，宁可少埋词也不要重复',
    '- 后台搜索词只属于后台检索，禁止写进标题、卖点、详情',
    ...titleRules,
    ...safetyRules,
    ...loadRules,
    '',
    '返回 JSON（不要加注释）：',
    '{"zh":{"title":"中文标题","highlight":"中文一句话卖点","bullets":["中文卖点"],"description":"中文详情","backendTerms":"中文搜索词"},' +
      '"target":{"title":"目标语种标题","highlight":"目标语种一句话卖点","bullets":["目标语种卖点"],"description":"目标语种详情","backendTerms":"目标语种搜索词"},' +
      '"revisionNote":"本次修改了哪些违规项"}',
  ].join('\n');
}
