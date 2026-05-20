import 'dotenv/config'
import OpenAI from 'openai'
import type {
    CompanyBasicInfo,
    RiskEvent,
    CoopAssessment,
    RiskLevel
} from './types.js'
import type { SearchResult } from './searcher.js'

let _client: OpenAI | null = null

function getClient(): OpenAI {
    if (!_client) {
        _client = new OpenAI({
            apiKey: process.env.DASHSCOPE_API_KEY ?? '',
            baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
            timeout: 120_000
        })
    }
    return _client
}

function hasValidApiKey(): boolean {
    const k = process.env.DASHSCOPE_API_KEY
    return !!k && k !== 'your_api_key_here'
}

/**
 * 强制超时包装器：SDK 层 timeout 在兼容端点上可能失效。
 * 这里通过 Promise.race + AbortController 做硬超时，确保不会无限挂起。
 */
export async function withTimeout<T>(
    fn: (signal: AbortSignal) => Promise<T>,
    timeoutMs: number,
    label: string
): Promise<T> {
    const controller = new AbortController()
    let timer: NodeJS.Timeout | null = null
    const timeoutPromise = new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
            controller.abort()
            const err = new Error(
                `[AI] ${label} 超时（>${timeoutMs / 1000}s），已中止请求`
            )
            ;(err as Error & { code?: string }).code = 'AI_TIMEOUT'
            reject(err)
        }, timeoutMs)
    })

    return Promise.race([fn(controller.signal), timeoutPromise]).finally(() => {
        if (timer) clearTimeout(timer)
    })
}

/**
 * 从 AI 响应文本中提取 JSON 对象，兜底处理 markdown 代码块包裹的情况
 * 例如：```json\n{...}\n```  →  {...}
 */
function extractJson(raw: string): string {
    const trimmed = raw.trim()
    // 正常情况：直接就是 JSON
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) return trimmed
    // markdown 代码块：```json ... ``` 或 ``` ... ```
    const blockMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/)
    if (blockMatch) return blockMatch[1].trim()
    // 最后尝试找第一个 { ... } 块
    const braceIdx = trimmed.indexOf('{')
    const lastBrace = trimmed.lastIndexOf('}')
    if (braceIdx !== -1 && lastBrace > braceIdx)
        return trimmed.slice(braceIdx, lastBrace + 1)
    return trimmed
}

/** 将搜索结果拼接为上下文字符串，按类别分组，限制 token */
function buildContext(results: SearchResult[], maxLen = 40000): string {
    // 按 category 分组
    const grouped = new Map<string, SearchResult[]>()
    for (const r of results) {
        const cat = r.category ?? '其他'
        if (!grouped.has(cat)) grouped.set(cat, [])
        grouped.get(cat)!.push(r)
    }

    const sections: string[] = []
    for (const [cat, items] of grouped) {
        const entries = items
            .slice(0, 15)
            .map((r, i) => {
                const urlLine = r.url
                    ? `来源URL: ${r.url}`
                    : r.source
                      ? `来源: ${r.source}`
                      : '来源: 未知'
                return `  [${i + 1}] ${r.title}\n  ${urlLine}\n  ${r.snippet}`
            })
            .join('\n\n')
        sections.push(`【${cat}】\n${entries}`)
    }

    return sections.join('\n\n═══\n\n').slice(0, maxLen)
}

/** AI 提取公司基础信息 */
export async function extractCompanyInfo(
    creditCode: string,
    companyName: string,
    searchResults: SearchResult[]
): Promise<CompanyBasicInfo> {
    const fallback: CompanyBasicInfo = {
        name: companyName || '未知企业',
        creditCode,
        status: '未知'
    }

    if (!hasValidApiKey()) return fallback

    const context = buildContext(searchResults, 12000)
    const prompt = `你是一名企业信息核实员。以下是关于企业"${companyName}"（统一社会信用代码：${creditCode}）的网络搜索结果原文。

【严格规则】：
1. 只能从下方搜索结果原文中提取信息，禁止使用任何外部知识或常识推断
2. 某字段若在搜索结果中没有明确出现，必须填 null，绝对不可推测或编造
3. 如果搜索结果显示的企业名称与 "${companyName}" 不完全一致，以搜索结果为准填写实际名称，并在 status 中注明"名称存疑"
4. 特别注意：名称相似但信用代码不同的企业，视为不同企业，不得混用其信息
5. businessScope 尽量详细，可超过200字，把原文中出现的经营范围原文完整保留

只返回严格的 JSON，不含任何说明文字：
{
  "name": "企业全称（只能从原文中提取，确实没有则填 null）",
  "creditCode": "${creditCode}",
  "legalPerson": "法定代表人（原文未出现则 null）",
  "registeredCapital": "注册资本（原文未出现则 null）",
  "establishDate": "成立日期 YYYY-MM-DD（原文未出现则 null）",
  "status": "经营状态（只能填：存续/注销/吊销/迁出/未知）",
  "address": "注册地址（原文未出现则 null）",
  "businessScope": "经营范围（原文未出现则 null，尽量完整）",
  "industry": "所属行业（原文未出现则 null）",
  "phone": "联系电话（原文未出现则 null）",
  "email": "邮箱（原文未出现则 null）",
  "website": "官网地址（原文未出现则 null）",
  "shareholders": "主要股东/实控人（原文未出现则 null）",
  "branches": "分支机构数量或名称（原文未出现则 null）"
}

搜索结果原文：
${context}`

    try {
        const resp = await withTimeout(
            (signal) =>
                getClient().chat.completions.create(
                    {
                        model: 'qwen-plus',
                        messages: [{ role: 'user', content: prompt }],
                        temperature: 0,
                        response_format: { type: 'json_object' }
                    },
                    { signal }
                ),
            60_000,
            'extractCompanyInfo'
        )
        const raw = resp.choices[0]?.message?.content ?? '{}'
        const finishReason = resp.choices[0]?.finish_reason
        console.log(
            `[AI] extractCompanyInfo: finish_reason=${finishReason}, raw_len=${raw.length}`
        )
        const parsed = JSON.parse(extractJson(raw)) as Partial<CompanyBasicInfo>
        return {
            name: parsed.name || companyName || '未知企业',
            creditCode,
            legalPerson: parsed.legalPerson ?? undefined,
            registeredCapital: parsed.registeredCapital ?? undefined,
            establishDate: parsed.establishDate ?? undefined,
            status: parsed.status ?? '未知',
            address: parsed.address ?? undefined,
            businessScope: parsed.businessScope ?? undefined,
            industry: parsed.industry ?? undefined,
            phone: (parsed as any).phone ?? undefined,
            email: (parsed as any).email ?? undefined,
            website: (parsed as any).website ?? undefined,
            shareholders: (parsed as any).shareholders ?? undefined,
            branches: (parsed as any).branches ?? undefined
        }
    } catch (err) {
        console.error('[AI] 提取公司信息失败:', err)
        return fallback
    }
}

/** AI 提取风险事件时间线 */
export async function extractEvents(
    companyName: string,
    creditCode: string,
    searchResults: SearchResult[]
): Promise<RiskEvent[]> {
    if (!hasValidApiKey()) return []

    const context = buildContext(searchResults, 25000)
    const prompt = `你是一名企业信用及风控分析员。以下是关于企业"${companyName}"（统一社会信用代码：${creditCode}）及其法定代表人、主要股东/实际控制人的网络搜索结果（标题 + 来源URL + 摘要）。

【提取规则】：
1. 从标题和摘要中提取任何涉及该企业、其法定代表人、或其主要股东/实际控制人的具体事件（如法人被限制高消费/列入失信人名单、股东股权被冻结/被起诉、关联公司存在严重失信/经营异常、大股东历史股权变动等），标题本身就是有效证据，哪怕摘要很短。
2. 以下内容均应提取：
   - 负面：企业及关键人（法人、大股东）的行政处罚、被执行人、失信惩戒、限制消费令、司法诉讼/纠纷/判决、欠税/偷税、拖欠工资、环保或质量安全事故、股权冻结或质押、关联企业暴雷/严重异常。
   - 正面：中标公告、荣誉认定（高新/专精特新/资质认证/评级）、融资/上市、重大合同签署、扩产/新建项目、获奖。
   - 中性：工商变更（法人/地址/名称/注册资本/股东）、年报公示、资质到期/续期、招聘动态、产品发布。
3. 事件类型：negative=负面；positive=正面；neutral=中性
4. 严格验证负面事件（negative）！不能仅因零星负面字眼（如"查询"、"防骗"）直接定性。如果搜索片段不足以证实企业或其关键人存在负面事实，必须判定为 neutral（中性）并在 detail 中注明"无确凿风险信息"。
5. 日期：能从标题/摘要/URL中推断年月日就填，只能确定年份则填 YYYY，无法推断填 null
6. 每条搜索结果尽量挖掘出一个事件，不要跳过任何有意义的条目
7. 同一类事件若有多条来源，每条单独记录（不合并），保留不同来源的细节
8. 注意区分该企业及其关键人与同名/相近名称人企，不确定时可在 detail 中注明"存疑"
9. 不限制事件数量，有多少提取多少

以以下 JSON 格式返回（无事件则 events 为空数组）：
{
  "events": [
    {
      "date": "YYYY-MM-DD 或 YYYY-MM 或 YYYY（无法确定则 null）",
      "type": "positive | negative | neutral",
      "title": "事件标题（20字以内，描述清晰具体）",
      "detail": "基于搜索结果的详细描述，包含金额/处罚机关/中标单位/奖项名称等关键信息，注明来源，不超过300字",
      "source": "来源网站名称（如'企查查'、'国家信用公示系统'、'政府官网'，原文未注明则 null）"
    }
  ]
}

搜索结果原文：
${context}`

    try {
        const resp = await withTimeout(
            (signal) =>
                getClient().chat.completions.create(
                    {
                        model: 'qwen-plus',
                        messages: [{ role: 'user', content: prompt }],
                        temperature: 0.1,
                        response_format: { type: 'json_object' }
                    },
                    { signal }
                ),
            90_000,
            'extractEvents'
        )
        const raw = resp.choices[0]?.message?.content ?? '{}'
        const finishReason = resp.choices[0]?.finish_reason
        console.log(
            `[AI] extractEvents: finish_reason=${finishReason}, raw_len=${raw.length}`
        )
        const parsed = JSON.parse(extractJson(raw)) as { events?: RiskEvent[] }
        const events = parsed.events ?? (Array.isArray(parsed) ? parsed : [])
        return Array.isArray(events) ? events : []
    } catch (err) {
        console.error('[AI] 提取事件失败:', err)
        return []
    }
}

/** AI 生成合作评估报告 */
export async function generateAssessment(
    companyInfo: CompanyBasicInfo,
    events: RiskEvent[]
): Promise<CoopAssessment> {
    const fallback: CoopAssessment = {
        riskLevel: 'unknown',
        riskScore: 50,
        recommended: false,
        summary: '信息不足，无法完成评估，建议人工核实。',
        riskPoints: [],
        highlights: [],
        suggestion:
            '建议通过官方渠道（国家企业信用信息公示系统）进一步核实企业信息后再决策。'
    }

    if (!hasValidApiKey()) return fallback

    // 每类事件最多保留 20 条，避免 prompt 超过 token 限制
    const MAX_EVENTS_PER_TYPE = 20
    const negativeEvents = events
        .filter((e) => e.type === 'negative')
        .slice(0, MAX_EVENTS_PER_TYPE)
    const positiveEvents = events
        .filter((e) => e.type === 'positive')
        .slice(0, MAX_EVENTS_PER_TYPE)
    const neutralEvents = events
        .filter((e) => e.type === 'neutral')
        .slice(0, MAX_EVENTS_PER_TYPE)

    const prompt = `你是一位资深企业尽职调查专家，请根据以下企业信息和事件记录，生成详细的合作风险评估报告。
只返回严格的 JSON，不要任何说明或 markdown。

企业基本信息：
${JSON.stringify(companyInfo, null, 2)}

负面事件（${negativeEvents.length}条）：
${JSON.stringify(negativeEvents, null, 2)}

正面事件（${positiveEvents.length}条）：
${JSON.stringify(positiveEvents, null, 2)}

中性事件（${neutralEvents.length}条）：
${JSON.stringify(neutralEvents, null, 2)}

请严格按照以下 JSON 结构返回，每个字段尽量详细：
{
  "riskLevel": "low（低风险）| medium（中等风险）| high（高风险）| unknown（信息不足）",
  "riskScore": 综合风险评分整数（0-100，0=无风险，100=极高风险）,
  "recommended": true或false（是否建议合作）,
  "summary": "综合评估摘要，300字以内，需说明评分依据、主要正面/负面因素、整体印象",
  "riskPoints": ["风险点1，不超过30字", "风险点2，不超过30字"],
  "highlights": ["优势亮点1，不超过30字", "优势亮点2，不超过30字"],
  "suggestion": "合作建议，400字以内，需包含：①合作前置条件 ②合作中注意事项 ③建议合作方式",
  "industryAnalysis": "行业背景分析，50-150字，说明行业特点、竞争情况、监管环境",
  "complianceNotes": ["合规注意事项1，不超过30字", "合规注意事项2，不超过30字"]
}`

    try {
        const resp = await withTimeout(
            (signal) =>
                getClient().chat.completions.create(
                    {
                        model: 'qwen-plus',
                        messages: [{ role: 'user', content: prompt }],
                        temperature: 0.1,
                        response_format: { type: 'json_object' }
                    },
                    { signal }
                ),
            90_000,
            'generateAssessment'
        )
        const raw = resp.choices[0]?.message?.content ?? '{}'
        const finishReason = resp.choices[0]?.finish_reason
        console.log(
            `[AI] generateAssessment: finish_reason=${finishReason}, raw_len=${raw.length}`
        )
        const parsed = JSON.parse(extractJson(raw)) as Partial<CoopAssessment>
        return {
            riskLevel: (parsed.riskLevel as RiskLevel) ?? 'unknown',
            riskScore:
                typeof parsed.riskScore === 'number' ? parsed.riskScore : 50,
            recommended: parsed.recommended ?? false,
            summary: parsed.summary ?? fallback.summary,
            riskPoints: Array.isArray(parsed.riskPoints)
                ? parsed.riskPoints
                : [],
            highlights: Array.isArray(parsed.highlights)
                ? parsed.highlights
                : [],
            suggestion: parsed.suggestion ?? fallback.suggestion,
            industryAnalysis: (parsed as any).industryAnalysis ?? undefined,
            complianceNotes: Array.isArray((parsed as any).complianceNotes)
                ? (parsed as any).complianceNotes
                : []
        }
    } catch (err) {
        console.error('[AI] 生成评估失败:', err)
        return fallback
    }
}
