/**
 * 文档上下文提取
 * 根据数据库记录的 source_row 定位到源文件中的位置，提取上下文内容用于前端展示。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const XLSX = require('xlsx') as typeof import('xlsx');

/** 原始文件根目录 */
const DATA_ROOT = path.resolve(__dirname, '..', process.env.DATA_DIR ?? '各省可单独收费耗材目录');

const CONTEXT_ROWS = 20; // 上下文行数（前后各 N 行）

export interface ContextRow {
  rowIndex: number;
  cells: string[];
  isTarget: boolean;
}

export interface DocumentContext {
  type: 'xlsx' | 'pdf' | 'docx' | 'text';
  province: string;
  sourceFile: string;
  sourceRow: number;
  /** 文件下载 URL（相对路径） */
  fileUrl: string;
  /** XLSX: 列标题行 */
  headers?: string[];
  /** XLSX: 上下文数据行 */
  rows?: ContextRow[];
  /** PDF/DOCX: 文本段落上下文 */
  textContext?: string;
  /** 关键词（用于前端高亮） */
  keywords?: string[];
}

/** 解析源文件路径 */
function resolveFilePath(province: string, sourceFile: string): string {
  return path.join(DATA_ROOT, province, sourceFile);
}

/** 从 XLSX 提取上下文表格行 */
function extractXlsxContext(
  filePath: string,
  sourceRow: number,
): { headers: string[]; rows: ContextRow[] } {
  const workbook = XLSX.readFile(filePath, { cellText: true, cellDates: false });
  // 取第一个有数据的 sheet
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const allRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
    if (allRows.length === 0) continue;

    // 找表头行（含最多列名的行，搜前15行）
    let headerRowIdx = 0;
    for (let i = 0; i < Math.min(15, allRows.length); i++) {
      if ((allRows[i] as unknown[]).filter(Boolean).length >
          (allRows[headerRowIdx] as unknown[]).filter(Boolean).length) {
        headerRowIdx = i;
      }
    }
    const headers = (allRows[headerRowIdx] as unknown[]).map(c => String(c ?? '').trim());

    const start = Math.max(headerRowIdx + 1, sourceRow - CONTEXT_ROWS);
    const end   = Math.min(allRows.length - 1, sourceRow + CONTEXT_ROWS);

    const rows: ContextRow[] = [];
    for (let i = start; i <= end; i++) {
      const row = allRows[i] as unknown[];
      rows.push({
        rowIndex: i,
        cells: headers.map((_, ci) => String(row[ci] ?? '').trim()),
        isTarget: i === sourceRow,
      });
    }
    return { headers, rows };
  }
  return { headers: [], rows: [] };
}

/** 从 PDF 提取文本上下文 */
async function extractPdfContext(filePath: string, sourceRow: number): Promise<string> {
  const pdfParse = require('pdf-parse') as (buf: Buffer) => Promise<{ text: string }>;
  const buf = fs.readFileSync(filePath);
  const data = await pdfParse(buf);
  const lines = data.text.split('\n').map(l => l.trim()).filter(l => l.length > 1);

  const start = Math.max(0, sourceRow - CONTEXT_ROWS);
  const end   = Math.min(lines.length - 1, sourceRow + CONTEXT_ROWS);
  return lines.slice(start, end + 1).join('\n');
}

/** 从 DOCX 提取文本上下文 */
async function extractDocxContext(filePath: string, sourceRow: number): Promise<string> {
  const mammoth = await import('mammoth');
  const result = await mammoth.extractRawText({ path: filePath });
  const lines = result.value.split('\n').map(l => l.trim()).filter(l => l.length > 2);

  // sourceRow 是 chunk index (每15行一块)
  const chunkSize = 15;
  const lineStart = Math.max(0, (sourceRow - 1) * chunkSize);
  const lineEnd   = Math.min(lines.length - 1, (sourceRow + 2) * chunkSize);
  return lines.slice(lineStart, lineEnd + 1).join('\n');
}

/** 主入口：获取某条记录的文档上下文 */
export async function getDocumentContext(record: {
  id: number;
  province: string;
  source_file: string;
  source_row: number;
  raw_text: string;
  code?: string;
  name?: string;
}): Promise<DocumentContext> {
  const { province, source_file, source_row } = record;
  const ext = path.extname(source_file).toLowerCase();
  const filePath = resolveFilePath(province, source_file);

  // 构建下载 URL（encode 处理中文路径）
  const fileUrl = `/files/${encodeURIComponent(province)}/${encodeURIComponent(source_file)}`;

  // 关键词收集用于前端高亮
  const keywords: string[] = [];
  if (record.code)  keywords.push(record.code);
  if (record.name)  keywords.push(record.name);
  // 从 raw_text 尝试提取编码
  const codeMatch = record.raw_text?.match(/\b([A-Z]\d{10,})\b/);
  if (codeMatch && !keywords.includes(codeMatch[1])) keywords.push(codeMatch[1]);

  if (!fs.existsSync(filePath)) {
    return {
      type: 'text',
      province, sourceFile: source_file, sourceRow: source_row,
      fileUrl,
      textContext: record.raw_text || '（文件不存在）',
      keywords,
    };
  }

  if (ext === '.xlsx' || ext === '.xls') {
    const { headers, rows } = extractXlsxContext(filePath, source_row);
    return {
      type: 'xlsx',
      province, sourceFile: source_file, sourceRow: source_row,
      fileUrl, headers, rows, keywords,
    };
  }

  if (ext === '.pdf') {
    const textContext = await extractPdfContext(filePath, source_row);
    return {
      type: 'pdf',
      province, sourceFile: source_file, sourceRow: source_row,
      fileUrl, textContext, keywords,
    };
  }

  if (ext === '.docx') {
    const textContext = await extractDocxContext(filePath, source_row);
    return {
      type: 'docx',
      province, sourceFile: source_file, sourceRow: source_row,
      fileUrl, textContext, keywords,
    };
  }

  return {
    type: 'text',
    province, sourceFile: source_file, sourceRow: source_row,
    fileUrl,
    textContext: record.raw_text,
    keywords,
  };
}
