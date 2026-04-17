import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDb, saveDb, dbRun, dbRunBatch } from '../server/db.js';
import { parseXlsx } from '../server/parsers/xlsx-parser.js';
import { parsePdf } from '../server/parsers/pdf-parser.js';
import { parseDocx } from '../server/parsers/docx-parser.js';
import type { ConsumeRecord } from '../server/types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '..', process.env.DATA_DIR ?? ' ');

type SyncParser = (filePath: string, province: string) => ConsumeRecord[];
type AsyncParser = (filePath: string, province: string) => Promise<ConsumeRecord[]>;

const PARSERS: Record<string, SyncParser | AsyncParser> = {
  '.xlsx': parseXlsx,
  '.xls':  parseXlsx,
  '.pdf':  parsePdf,
  '.docx': parseDocx,
};

const SKIP_EXTENSIONS = new Set(['.zip', '.rar', '.7z', '.png', '.jpg', '.jpeg']);

async function ingestProvince(
  db: Awaited<ReturnType<typeof getDb>>,
  provinceDir: string,
  provinceName: string,
): Promise<number> {
  const entries = fs.readdirSync(provinceDir, { withFileTypes: true });
  let total = 0;

  for (const entry of entries) {
    if (!entry.isFile()) continue;

    const filePath = path.join(provinceDir, entry.name);
    const ext = path.extname(entry.name).toLowerCase();

    if (SKIP_EXTENSIONS.has(ext)) {
      console.log(`  [跳过] ${entry.name}`);
      continue;
    }

    const parser = PARSERS[ext];
    if (!parser) {
      console.log(`  [未知格式，跳过] ${entry.name}`);
      continue;
    }

    console.log(`  [解析] ${entry.name} ...`);

    let records: ConsumeRecord[] = [];
    try {
      records = await parser(filePath, provinceName);
    } catch (err) {
      console.warn(`  [错误] ${entry.name}: ${(err as Error).message}`);
      continue;
    }

    if (records.length === 0) {
      console.log(`  [空] ${entry.name} 未提取到记录`);
      continue;
    }

    const sql = `
      INSERT INTO consumables
        (province, code, name, category, spec, unit, price, notes, source_file, source_row, raw_text)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    const params = records.map(r => [
      r.province, r.code, r.name, r.category,
      r.spec, r.unit, r.price, r.notes,
      r.source_file, r.source_row ?? 0, r.raw_text,
    ]);

    dbRunBatch(db, sql, params);
    total += records.length;
    console.log(`  [完成] ${entry.name} → ${records.length} 条记录`);
  }

  return total;
}

async function main(): Promise<void> {
  console.log('🚀 开始导入医保耗材目录数据...\n');

  if (!fs.existsSync(DATA_DIR)) {
    console.error(`❌ 数据目录不存在: ${DATA_DIR}`);
    process.exit(1);
  }

  const db = await getDb();
  dbRun(db, 'DELETE FROM consumables');
  console.log('已清空旧数据\n');

  const provinces = fs
    .readdirSync(DATA_DIR, { withFileTypes: true })
    .filter(e => e.isDirectory())
    .map(e => e.name);

  let grandTotal = 0;
  const stats: Array<{ province: string; count: number }> = [];

  for (const province of provinces) {
    const provinceDir = path.join(DATA_DIR, province);
    console.log(`\n📁 处理省份: ${province}`);
    const count = await ingestProvince(db, provinceDir, province);
    grandTotal += count;
    stats.push({ province, count });
    console.log(`  → 共 ${count} 条记录`);
  }

  saveDb(db);

  console.log('\n' + '='.repeat(50));
  console.log(`✅ 导入完成！共 ${grandTotal} 条记录`);
  console.log('\n各省统计：');
  stats.forEach(({ province, count }) => console.log(`  ${province}: ${count} 条`));
}

main().catch(err => {
  console.error('导入失败:', err);
  process.exit(1);
});
