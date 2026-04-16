import { createRequire } from 'node:module';
import path from 'node:path';
import type { ConsumeRecord } from '../types.js';
import { cleanText, cleanJoin } from './text-clean.js';

// xlsx 是 CJS 包，ESM 中用 createRequire 才能正常获取所有方法
const require = createRequire(import.meta.url);
const XLSX = require('xlsx') as typeof import('xlsx');

type FieldKey = 'code' | 'name' | 'category' | 'spec' | 'unit' | 'price' | 'notes';

const COLUMN_PATTERNS: Record<FieldKey, RegExp> = {
  code:     /编[码号]|目录编号|医保编码/i,
  name:     /品名|名称|耗材名称|项目名称|材料名称/i,
  category: /[分]?类[别型]|大类|小类|类别|品类/i,
  spec:     /规格|型号|规格型号/i,
  unit:     /单位|计[价量]单位/i,
  price:    /限价|价[格]|支付标准|医保支付|费用|金额|单价/i,
  notes:    /备注|说明|备注说明/i,
};

type HeaderMapping = Partial<Record<FieldKey, number>>;

function detectHeaders(row: unknown[]): HeaderMapping {
  const mapping: HeaderMapping = {};
  row.forEach((cell, idx) => {
    if (cell == null || cell === '') return;
    const text = String(cell).trim();
    for (const [field, pattern] of Object.entries(COLUMN_PATTERNS) as [FieldKey, RegExp][]) {
      if (!(field in mapping) && pattern.test(text)) {
        mapping[field] = idx;
      }
    }
  });
  return mapping;
}

export function parseXlsx(filePath: string, province: string): ConsumeRecord[] {
  const workbook = XLSX.readFile(filePath, { cellText: true, cellDates: false });
  const records: ConsumeRecord[] = [];
  const fileName = path.basename(filePath);

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });

    if (rows.length < 2) continue;

    // 找匹配字段最多的 header 行（搜索前15行）
    let headerRowIdx = -1;
    let headerMapping: HeaderMapping = {};
    let bestScore = 1;

    for (let i = 0; i < Math.min(15, rows.length); i++) {
      const mapping = detectHeaders(rows[i]);
      const score = Object.keys(mapping).length;
      if (score > bestScore) {
        bestScore = score;
        headerRowIdx = i;
        headerMapping = mapping;
      }
    }

    if (headerRowIdx === -1) {
      // 无结构化 header，整行存为 raw_text
      for (let ri = 0; ri < rows.length; ri++) {
        const rawText = cleanJoin(rows[ri] as unknown[]);
        if (rawText.length > 2) {
          records.push({
            province, code: '', name: '', category: '',
            spec: '', unit: '', price: '', notes: '',
            source_file: fileName, source_row: ri, raw_text: rawText,
          });
        }
      }
      continue;
    }

    for (let i = headerRowIdx + 1; i < rows.length; i++) {
      const row = rows[i] as unknown[];
      const rawText = cleanJoin(row);
      if (!rawText || rawText.length < 2) continue;

      const get = (field: FieldKey): string =>
        headerMapping[field] !== undefined
          ? cleanText(String(row[headerMapping[field]!] ?? ''))
          : '';

      const record: ConsumeRecord = {
        province,
        code:     get('code'),
        name:     get('name'),
        category: get('category'),
        spec:     get('spec'),
        unit:     get('unit'),
        price:    get('price'),
        notes:    get('notes'),
        source_file: fileName,
        source_row: i,
        raw_text: rawText,
      };

      if (record.code || record.name || record.raw_text.length > 4) {
        records.push(record);
      }
    }
  }

  return records;
}
