/** 按逗号、顿号、换行拆分埋词；不拆空格，避免多词短语被拆成多个关键词 */
export function splitKeywords(input: string): string[] {
  return input
    .split(/[,，、\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}
