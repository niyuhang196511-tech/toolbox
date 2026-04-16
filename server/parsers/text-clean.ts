/**
 * 原始文本清洗工具
 * 处理 PDF / DOCX / XLSX 提取出的文本中的常见脏数据
 */

/** 清洗单个字符串：消除多余换行、零宽字符、连续空格、CJK字符间的多余空格、拆散的医保编码 */
export function cleanText(s: string): string {
  let t = s
    .replace(/[\r\n\t]/g, ' ')                       // 所有换行/制表符 → 空格
    .replace(/[\u00a0\u3000]/g, ' ')                  // 全角空格 / NBSP → 普通空格
    .replace(/[\u200b\u200c\u200d\u200e\u200f\ufeff]/g, '') // 零宽字符
    .replace(/\s{2,}/g, ' ')                          // 连续空格合并
    .trim();

  // 修复被拆散的医保编码: "C01010 100113038" → "C01010100113038"
  t = t.replace(/\b([A-Z]\d{3,})\s+(\d{3,})\b/g, '$1$2');

  // 修复CJK字符之间的多余空格: "非 血 管" → "非血管"（循环直至稳定）
  let prev = '';
  while (prev !== t) {
    prev = t;
    t = t.replace(/([\u4e00-\u9fff])\s+([\u4e00-\u9fff\uff08\uff09（）【】、。，！？：；])/g, '$1$2');
  }

  return t.replace(/\s{2,}/g, ' ').trim();
}

/** 清洗数组中的每个元素，过滤空值，join 后再清洗一遍（去除跨列CJK间空格） */
export function cleanJoin(cells: unknown[], sep = ' '): string {
  const joined = cells
    .map(c => cleanText(String(c ?? '')))
    .filter(Boolean)
    .join(sep);
  return cleanText(joined);
}
