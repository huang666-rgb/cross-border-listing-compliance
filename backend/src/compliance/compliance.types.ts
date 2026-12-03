/** 单条自检结果：等级 + 类别 + 字段 + 说明 + 可执行建议 */
export interface ComplianceIssue {
  /** error = 必须修复才能上架；warning = 建议确认；pass = 该项通过 */
  level: 'error' | 'warning' | 'pass';
  category: string;
  field: string;
  detail: string;
  suggestion: string;
}

/** 字数统计快照，前端可用来画进度条 */
export interface ComplianceStats {
  titleChars: number;
  highlightChars: number;
  bulletsChars: number[];
  descriptionChars: number;
  backendBytes: number;
  titleMax: number;
  highlightMax: number;
  bulletLenMax: number;
  bulletMax: number;
  descMax: number;
  backendBytesMax: number;
}

/** POST /compliance/check 的返回结构 */
export interface CheckCopyResult {
  /** 无 error 项即为 true */
  passed: boolean;
  /** 通过率 0-100：通过项 / 总检查项 */
  score: number;
  issues: ComplianceIssue[];
  stats: ComplianceStats;
  /** 命中规则的简要统计，便于展示「查了 N 条规则」 */
  summary: {
    errors: number;
    warnings: number;
    passes: number;
    isSafetyPart: boolean;
  };
}
