import fs from 'node:fs';
import path from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import OpenAI from 'openai';
import type { ChatCompletionContentPart } from 'openai/resources/chat/completions.js';
import type { ConsumeRecord } from '../types.js';

// OCR 结果缓存文件后缀（避免重复调用 API）
const CACHE_SUFFIX = '.ocr.cache.txt';

// Qwen-VL 模型（可通过环境变量覆盖）
const VL_MODEL = process.env.QWEN_VL_MODEL ?? 'qwen-vl-plus';

// 每页 OCR 识别的提示词
const OCR_PROMPT = `这是一份医保医用耗材目录的扫描件，请仔细识别图片中的所有文字内容。
要求：
1. 如果包含表格，按行提取，各列用"|"分隔
2. 完整输出编码、名称、规格型号、计价单位、医保支付标准/限价、备注等字段
3. 不要省略任何行，不要总结，直接输出原始内容`;

let _vl: OpenAI | null = null;

function getVlClient(): OpenAI {
  if (!_vl) {
    _vl = new OpenAI({
      apiKey: process.env.DASHSCOPE_API_KEY ?? '',
      baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    });
  }
  return _vl;
}

async function renderPageToPng(
  pdfDoc: pdfjs.PDFDocumentProxy,
  pageNum: number,
  scale = 2.0,
): Promise<Buffer> {
  const page = await pdfDoc.getPage(pageNum);
  const viewport = page.getViewport({ scale });

  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  const ctx = canvas.getContext('2d');

  await page.render({
    canvasContext: ctx as unknown as CanvasRenderingContext2D,
    canvas: canvas as unknown as HTMLCanvasElement,
    viewport,
  }).promise;

  return canvas.toBuffer('image/png');
}

async function ocrImageWithQwen(pngBuffer: Buffer): Promise<string> {
  const base64 = pngBuffer.toString('base64');
  const client = getVlClient();

  const content: ChatCompletionContentPart[] = [
    {
      type: 'image_url',
      image_url: { url: `data:image/png;base64,${base64}` },
    },
    { type: 'text', text: OCR_PROMPT },
  ];

  const resp = await client.chat.completions.create({
    model: VL_MODEL,
    messages: [{ role: 'user', content }],
  });

  return resp.choices[0]?.message?.content ?? '';
}

/** 将 OCR 文本转换为 ConsumeRecord 数组 */
function parseOcrText(text: string, province: string, sourceFile: string): ConsumeRecord[] {
  const records: ConsumeRecord[] = [];
  const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 2);

  // 检测是否有分隔符格式
  const hasPipe = lines.some(l => l.includes('|'));

  if (hasPipe) {
    // 尝试找 header 行
    const HEADER_RE = /编[码号]|名称|品名|规格|价格|单位|类别/;
    let headerCols: string[] = [];
    let headerIdx = -1;

    for (let i = 0; i < Math.min(10, lines.length); i++) {
      if (HEADER_RE.test(lines[i]) && lines[i].includes('|')) {
        headerCols = lines[i].split('|').map(c => c.trim());
        headerIdx = i;
        break;
      }
    }

    const fieldIdx: Record<string, number> = {};
    headerCols.forEach((h, idx) => {
      if (/编[码号]/.test(h)) fieldIdx.code = idx;
      else if (/名称|品名/.test(h)) fieldIdx.name = idx;
      else if (/类别|分类/.test(h)) fieldIdx.category = idx;
      else if (/规格|型号/.test(h)) fieldIdx.spec = idx;
      else if (/单位/.test(h)) fieldIdx.unit = idx;
      else if (/价格|限价|支付/.test(h)) fieldIdx.price = idx;
      else if (/备注/.test(h)) fieldIdx.notes = idx;
    });

    const dataLines = headerIdx >= 0 ? lines.slice(headerIdx + 1) : lines;
    for (const line of dataLines) {
      const cols = line.split('|').map(c => c.trim());
      const get = (f: string) => fieldIdx[f] !== undefined ? (cols[fieldIdx[f]] ?? '') : '';
      records.push({
        province,
        code:     get('code'),
        name:     get('name'),
        category: get('category'),
        spec:     get('spec'),
        unit:     get('unit'),
        price:    get('price'),
        notes:    get('notes'),
        source_file: sourceFile,
        raw_text: line,
      });
    }
  } else {
    // 无分隔符，按 chunk 存储
    const chunkSize = 10;
    for (let i = 0; i < lines.length; i += chunkSize) {
      const chunk = lines.slice(i, i + chunkSize).join(' ');
      if (chunk.trim().length > 5) {
        records.push({
          province, code: '', name: '', category: '',
          spec: '', unit: '', price: '', notes: '',
          source_file: sourceFile,
          raw_text: chunk,
        });
      }
    }
  }

  return records;
}

export async function parsePdfOcr(filePath: string, province: string): Promise<ConsumeRecord[]> {
  const fileName = path.basename(filePath);
  const cachePath = filePath + CACHE_SUFFIX;

  const apiKey = process.env.DASHSCOPE_API_KEY;
  if (!apiKey || apiKey === 'your_api_key_here') {
    console.warn(`  [OCR跳过] 未配置 DASHSCOPE_API_KEY，无法处理扫描件: ${fileName}`);
    return [];
  }

  // 命中缓存则直接解析
  if (fs.existsSync(cachePath)) {
    console.log(`  [OCR缓存] ${fileName}`);
    const cachedText = fs.readFileSync(cachePath, 'utf-8');
    return parseOcrText(cachedText, province, fileName);
  }

  const pdfBuffer = new Uint8Array(fs.readFileSync(filePath));
  let pdfDoc: pdfjs.PDFDocumentProxy;

  try {
    pdfDoc = await pdfjs.getDocument({ data: pdfBuffer, useSystemFonts: true }).promise;
  } catch (err) {
    console.warn(`  [OCR错误] PDF 加载失败: ${fileName} - ${(err as Error).message}`);
    return [];
  }

  const totalPages = pdfDoc.numPages;
  console.log(`  [OCR] ${fileName}，共 ${totalPages} 页，调用 Qwen-VL (${VL_MODEL})...`);

  const allPageTexts: string[] = [];

  for (let p = 1; p <= totalPages; p++) {
    process.stdout.write(`    第 ${p}/${totalPages} 页...`);
    try {
      const png = await renderPageToPng(pdfDoc, p);
      const pageText = await ocrImageWithQwen(png);
      allPageTexts.push(pageText);
      process.stdout.write(' ✓\n');
    } catch (err) {
      process.stdout.write(` ✗ ${(err as Error).message}\n`);
    }
    // 避免触发 API 限流
    if (p < totalPages) await new Promise(r => setTimeout(r, 300));
  }

  const fullText = allPageTexts.join('\n');

  // 写入缓存
  fs.writeFileSync(cachePath, fullText, 'utf-8');
  console.log(`  [OCR完成] 已缓存到 ${path.basename(cachePath)}`);

  return parseOcrText(fullText, province, fileName);
}
