import OpenAI from 'openai';
import type { SearchIntent } from './types.js';

let _client: OpenAI | null = null;

function getClient(): OpenAI {
  if (!_client) {
    _client = new OpenAI({
      apiKey: process.env.DASHSCOPE_API_KEY ?? '',
      baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    });
  }
  return _client;
}

const SYSTEM_PROMPT = `你是医保耗材目录智能检索助手。

从用户查询中提取检索意图，只返回严格的 JSON，不要任何额外说明。

字段说明：
- province: 省份/地区名称（如"安徽"、"北京"、"内蒙古"），未指定为 null
- code: 耗材编码/目录编号，未指定为 null
- name: 产品/耗材名称关键词，未指定为 null
- category: 品类/分类关键词（如"骨科"、"心血管"、"导管"），未指定为 null
- keywords: 其他搜索关键词数组

示例：
用户："安徽省耗材编码B2023001"
返回：{"province":"安徽","code":"B2023001","name":null,"category":null,"keywords":[]}

用户："各省骨科植入物报销情况"
返回：{"province":null,"code":null,"name":null,"category":"骨科","keywords":["植入物","报销"]}`;

export async function parseIntent(userQuery: string): Promise<SearchIntent> {
  const apiKey = process.env.DASHSCOPE_API_KEY;
  if (!apiKey || apiKey === 'your_api_key_here') {
    return ruleBasedParse(userQuery);
  }

  try {
    const resp = await getClient().chat.completions.create({
      model: 'qwen-turbo',
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userQuery },
      ],
      temperature: 0,
      response_format: { type: 'json_object' },
    });

    const raw = resp.choices[0]?.message?.content ?? '{}';
    const parsed = JSON.parse(raw) as Partial<SearchIntent>;

    return {
      province: parsed.province ?? null,
      code:     parsed.code ?? null,
      name:     parsed.name ?? null,
      category: parsed.category ?? null,
      keywords: Array.isArray(parsed.keywords) ? parsed.keywords : [],
    };
  } catch (err) {
    console.warn('[Qwen] 意图解析失败，降级为规则解析:', (err as Error).message);
    return ruleBasedParse(userQuery);
  }
}

// 无 LLM 时的规则解析降级方案
function ruleBasedParse(query: string): SearchIntent {
  const PROVINCES = [
    '北京', '天津', '上海', '重庆', '河北', '山西', '辽宁', '吉林', '黑龙江',
    '江苏', '浙江', '安徽', '福建', '江西', '山东', '河南', '湖北', '湖南',
    '广东', '海南', '四川', '贵州', '云南', '陕西', '甘肃', '青海',
    '内蒙古', '广西', '西藏', '宁夏', '新疆',
  ];

  const province = PROVINCES.find(p => query.includes(p)) ?? null;

  const codeMatch = query.match(/编码[为是:：\s]*([A-Za-z0-9\-_]+)/);
  const code = codeMatch?.[1] ?? null;

  const keywords = query
    .replace(province ?? '', '')
    .replace(/编码[为是:：\s]*[A-Za-z0-9\-_]+/, '')
    .replace(/[查询检索看找我要]/g, '')
    .split(/[\s，。,、]+/)
    .map(k => k.trim())
    .filter(k => k.length >= 2);

  return { province, code, name: null, category: null, keywords };
}
