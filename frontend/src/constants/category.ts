/**
 * 商品品类两级结构：第一级区分「摩托车及配件」与「其他通用商品」，第二级为具体品类。
 * 摩托车配件品类名与后端安全件、承重类目规则按原名精确匹配，修改时需同步后端 rules.ts。
 */
export interface CategoryGroup {
  value: string
  label: string
  categories: string[]
}

export const MOTORCYCLE_CATEGORIES = ['水箱护网', '护杠', '车把', '灯罩', '脚踏', '改装外壳']

export const GENERAL_CATEGORIES = ['小家电', '户外用品', '家居配件']

export interface CategoryCascaderOption {
  value: string
  label: string
  children: { value: string; label: string }[]
}

export const CATEGORY_GROUPS: CategoryGroup[] = [
  { value: 'motorcycle', label: '摩托车及配件', categories: MOTORCYCLE_CATEGORIES },
  { value: 'general', label: '其他通用商品', categories: GENERAL_CATEGORIES },
]

export const DEFAULT_CATEGORY_GROUP = 'motorcycle'

/**
 * 构建两级级联选项。
 * 当前品类不在预设列表时（历史数据或示例值）临时追加到所属一级下，保证回显不空白。
 */
export function buildCategoryCascaderOptions(
  currentGroup: string,
  currentCategory: string,
): CategoryCascaderOption[] {
  return CATEGORY_GROUPS.map((group) => {
    const categories =
      currentCategory && group.value === currentGroup && !group.categories.includes(currentCategory)
        ? [...group.categories, currentCategory]
        : group.categories

    return {
      value: group.value,
      label: group.label,
      children: categories.map((category) => ({ value: category, label: category })),
    }
  })
}

/** 按二级品类反推一级分类；历史数据或自定义品类默认归入摩托车及配件 */
export function inferCategoryGroup(category: string): string {
  return GENERAL_CATEGORIES.includes(category) ? 'general' : DEFAULT_CATEGORY_GROUP
}
