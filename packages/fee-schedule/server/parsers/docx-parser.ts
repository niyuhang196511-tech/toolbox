import mammoth from 'mammoth';
import path from 'node:path';
import type { ConsumeRecord } from '../types.js';
import { cleanText } from './text-clean.js';

export async function parseDocx(filePath: string, province: string): Promise<ConsumeRecord[]> {
  const fileName = path.basename(filePath);
  const records: ConsumeRecord[] = [];

  let text = '';
  try {
    const result = await mammoth.extractRawText({ path: filePath });
    text = result.value ?? '';
  } catch (err) {
    console.warn(`  [警告] DOCX 解析失败: ${fileName} - ${(err as Error).message}`);
    return records;
  }

  const lines = text.split('\n').map(l => cleanText(l)).filter(l => l.length > 2);

  const chunkSize = 15;
  for (let i = 0; i < lines.length; i += chunkSize) {
    const chunk = cleanText(lines.slice(i, i + chunkSize).join(' '));
    if (chunk.trim().length > 5) {
      records.push({
        province, code: '', name: '', category: '',
        spec: '', unit: '', price: '', notes: '',
        source_file: fileName,
        source_row: Math.floor(i / chunkSize),
        raw_text: chunk,
      });
    }
  }

  return records;
}
