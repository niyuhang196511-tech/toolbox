import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import type { ConsumeRecord } from '../types.js';
import { parsePdfOcr } from './pdf-ocr-parser.js';
import { cleanText } from './text-clean.js';

// pdf-parse 是 CJS 模块，用 createRequire 兼容 ESM
const require = createRequire(import.meta.url);
const pdfParse = require('pdf-parse') as (
  buf: Buffer,
  options?: object
) => Promise<{ text: string }>;

interface PdfTableHeader {
  code?: number;
  name?: number;
  category?: number;
  spec?: number;
  unit?: number;
  price?: number;
  notes?: number;
}

const HEADER_FIELD_RE: [keyof PdfTableHeader, RegExp][] = [
  ['code',     /编[码号]/],
  ['name',     /名称|品名/],
  ['category', /类别|分类/],
  ['spec',     /规格|型号/],
  ['unit',     /单位/],
  ['price',    /价格|限价|支付/],
  ['notes',    /备注/],
];

function splitToColumns(line: string): string[] {
  return line.split(/\s{2,}|\t/).map(c => c.trim()).filter(Boolean);
}

function chunkText(text: string, chunkSize = 15): string[] {
  const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 1);
  const chunks: string[] = [];
  for (let i = 0; i < lines.length; i += chunkSize) {
    chunks.push(lines.slice(i, i + chunkSize).join(' '));
  }
  return chunks;
}

export async function parsePdf(filePath: string, province: string): Promise<ConsumeRecord[]> {
  const fileName = path.basename(filePath);
  const records: ConsumeRecord[] = [];

  let text = '';
  try {
    const buf = fs.readFileSync(filePath);
    const data = await pdfParse(buf, { max: 0 });
    text = data.text ?? '';
  } catch (err) {
    console.warn(`  [警告] PDF 解析失败: ${fileName} - ${(err as Error).message}`);
    return records;
  }

  if (!text.trim()) {
    console.warn(`  [警告] PDF 无可提取文本（扫描件），尝试 OCR: ${fileName}`);
    return parsePdfOcr(filePath, province);
  }

  const lines = text.split('\n').map(l => cleanText(l)).filter(l => l.length > 1);
  const tableRows = lines.map(splitToColumns);

  const HEADER_DETECT_RE = /编[码号]|名称|品名|类别|规格|价格|单位/;
  let headerRowIdx = -1;

  for (let i = 0; i < Math.min(20, tableRows.length); i++) {
    const joined = tableRows[i].join('');
    if (HEADER_DETECT_RE.test(joined) && tableRows[i].length >= 3) {
      headerRowIdx = i;
      break;
    }
  }

  if (headerRowIdx !== -1) {
    const headers = tableRows[headerRowIdx];
    const fieldMap: PdfTableHeader = {};
    headers.forEach((h, idx) => {
      for (const [field, re] of HEADER_FIELD_RE) {
        if (re.test(h) && !(field in fieldMap)) {
          fieldMap[field] = idx;
        }
      }
    });

    for (let i = headerRowIdx + 1; i < tableRows.length; i++) {
      const row = tableRows[i];
      const rawText = cleanText(row.join(' '));
      const get = (f: keyof PdfTableHeader): string =>
        fieldMap[f] !== undefined ? cleanText(row[fieldMap[f]!] ?? '') : '';

      records.push({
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
      });
    }
  } else {
    // 无表格结构，按 chunk 存全文
    const chunks = chunkText(text, 15);
    for (let ci = 0; ci < chunks.length; ci++) {
      if (chunks[ci].trim().length > 5) {
        records.push({
          province, code: '', name: '', category: '',
          spec: '', unit: '', price: '', notes: '',
          source_file: fileName,
          source_row: ci,
          raw_text: chunks[ci],
        });
      }
    }
  }

  return records;
}
