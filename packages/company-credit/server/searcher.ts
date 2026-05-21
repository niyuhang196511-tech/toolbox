import 'dotenv/config'
import { searchBothEngines } from './browser.js'

export type SearchProvider = 'browser'

export interface SearchResult {
    title: string
    url: string
    snippet: string
    category?: string
    source?: string
    score?: number
}

export interface SearchResponse {
    results: SearchResult[]
    provider: SearchProvider
}

function normalizeUrl(url: string): string {
    try {
        const parsed = new URL(url)
        parsed.hash = ''
        parsed.searchParams.sort()
        return parsed.toString().replace(/\/$/, '')
    } catch {
        return url.trim()
    }
}

function normalizeText(text: string): string {
    return text.replace(/\s+/g, ' ').trim().toLowerCase()
}

function isLikelyJunkResult(r: SearchResult): boolean {
    if (!r.url || !r.title) return true
    const title = normalizeText(r.title)
    const snippet = normalizeText(r.snippet)
    if (title.length < 3) return true
    const junkMarkers = ['验证码', '访问受限', 'robot check', '人机验证']
    return junkMarkers.some((marker) => title.includes(marker) || snippet.includes(marker))
}

function dedupeAndTrimResults(results: SearchResult[]): SearchResult[] {
    const seen = new Set<string>()
    const perCategoryCount = new Map<string, number>()
    const output: SearchResult[] = []
    const MAX_PER_CATEGORY = 12

    for (const r of results) {
        if (isLikelyJunkResult(r)) continue
        const key = `${normalizeUrl(r.url)}|${normalizeText(r.title)}`
        if (seen.has(key)) continue

        const category = r.category ?? 'unknown'
        const used = perCategoryCount.get(category) ?? 0
        if (used >= MAX_PER_CATEGORY) continue

        seen.add(key)
        perCategoryCount.set(category, used + 1)
        output.push(r)
    }

    return output
}

function domainFromUrl(url: string): string {
    try {
        return new URL(url).hostname.toLowerCase()
    } catch {
        return ''
    }
}

function sourceTrustScore(url: string): number {
    const domain = domainFromUrl(url)
    if (!domain) return 0
    if (
        domain.endsWith('.gov.cn') ||
        domain === 'court.gov.cn' ||
        domain.endsWith('zxgk.court.gov.cn')
    )
        return 1
    if (
        domain.includes('qcc.com') ||
        domain.includes('tianyancha.com') ||
        domain.includes('aiqicha.baidu.com')
    )
        return 0.7
    if (
        domain.includes('sina.com.cn') ||
        domain.includes('163.com') ||
        domain.includes('qq.com') ||
        domain.includes('sohu.com')
    )
        return 0.5
    return 0.35
}

function entityMatchScore(r: SearchResult, q: QueryItem): number {
    const haystack = normalizeText(`${r.title} ${r.snippet}`)
    const quotedTerms = [...q.query.matchAll(/"([^"]+)"/g)].map((m) =>
        normalizeText(m[1])
    )
    if (!quotedTerms.length) return 0.4
    const matched = quotedTerms.filter((t) => t && haystack.includes(t)).length
    return matched / quotedTerms.length
}

function scoreResult(r: SearchResult, q: QueryItem): number {
    const trust = sourceTrustScore(r.url)
    const match = entityMatchScore(r, q)
    const contentLen = Math.min(1, normalizeText(r.snippet).length / 120)
    return Number((trust * 0.5 + match * 0.4 + contentLen * 0.1).toFixed(4))
}

/** 构建第一阶段查询：公司名称 + 信用代码 交叉验证 */
export function buildIdentifyQuery(
    creditCode: string,
    companyName?: string
): string {
    if (companyName) {
        return `"${companyName}" "${creditCode}" 工商注册 法定代表人 注册资本 经营状态 统一社会信用代码`
    }
    return `统一社会信用代码 "${creditCode}" 企业工商注册信息 法定代表人`
}

export interface QueryItem {
    category: string
    query: string
    siteQuery?: string
}

/**
 * 构建深度查询列表（15 个维度）
 * 包含特定定向网站检索句式（优先），以及对应的全网兜底检索句式。
 */
export function buildDeepQueries(
    creditCode: string,
    companyName: string,
    legalPerson?: string,
    shareholders?: string
): QueryItem[] {
    const both = `"${companyName}" "${creditCode}"`
    const name = `"${companyName}"`

    const queries: QueryItem[] = [
        {
            category: '工商信息',
            siteQuery: `(site:aiqicha.baidu.com | site:tianyancha.com | site:qcc.com) ${both} 工商`,
            query: `${both} 工商注册 法定代表人 注册资本 成立日期 注册地址 经营范围 经营状态`
        },
        {
            category: '行政处罚',
            siteQuery: `(site:creditchina.gov.cn | site:samr.gov.cn | site:tianyancha.com | site:qcc.com) ${both} 行政处罚`,
            query: `${both} 行政处罚 违法记录 罚款 责令整改 处罚决定书 监管处罚`
        },
        {
            category: '司法失信',
            siteQuery: `(site:court.gov.cn | site:zxgk.court.gov.cn | site:tianyancha.com | site:qcc.com) ${both} 失信 被执行人`,
            query: `${both} 失信被执行人 限制消费令 法院判决 被执行人 执行案号 老赖`
        },
        {
            category: '经营异常',
            siteQuery: `(site:gsxt.gov.cn | site:creditchina.gov.cn | site:tianyancha.com | site:qcc.com) ${both} 经营异常`,
            query: `${both} 经营异常名录 列入原因 税务违规 欠税 严重违法 黑名单`
        },
        {
            category: '荣誉资质',
            siteQuery: `(site:innocom.gov.cn | site:miit.gov.cn | site:tianyancha.com | site:qcc.com) ${name} 荣誉 资质`,
            query: `${name} 高新技术企业 ISO认证 AAA信用评级 荣誉证书 资质认证 专精特新`
        },
        {
            category: '新闻舆情',
            siteQuery: `(site:finance.sina.com.cn | site:163.com | site:qq.com | site:sohu.com) ${name} 新闻`,
            query: `${name} 新闻 重大事件 投融资 合同纠纷 产品质量 安全事故 2024 2025 2026`
        },
        {
            category: '招投标记录',
            siteQuery: `(site:ccgp.gov.cn | site:tianyancha.com | site:qcc.com) ${both} 中标 招投标`,
            query: `${both} 中标 招投标 政府采购 投标资格 中标公告`
        },
        {
            category: '股权投资',
            siteQuery: `(site:qcc.com | site:tianyancha.com | site:aiqicha.baidu.com) ${both} 股东 股权`,
            query: `${both} 股东 股权 对外投资 控股 实际控制人 关联企业`
        },
        {
            category: '税务信用',
            siteQuery: `(site:chinatax.gov.cn | site:creditchina.gov.cn | site:tianyancha.com | site:qcc.com) ${both} 税务`,
            query: `${both} 纳税信用等级 A级纳税人 税务评级 守信纳税 纳税信用`
        },
        {
            category: '产品服务',
            siteQuery: `(site:tianyancha.com | site:qcc.com | site:aiqicha.baidu.com) ${name} 产品 服务`,
            query: `${name} 产品 服务 客户评价 口碑 业务范围 主营业务 合作案例`
        },
        {
            category: '官网简介',
            siteQuery: `(site:tianyancha.com | site:qcc.com | site:aiqicha.baidu.com) ${name} 简介`,
            query: `${name} 官网 官方网站 about 公司简介 企业介绍 集团介绍`
        },
        {
            category: '知识产权',
            siteQuery: `(site:cnipa.gov.cn | site:soopat.com | site:tianyancha.com | site:qcc.com) ${name} 专利 商标`,
            query: `${name} 专利 商标注册 知识产权 发明专利 实用新型 外观设计`
        },
        {
            category: '许可资质',
            siteQuery: `(site:miit.gov.cn | site:gov.cn | site:tianyancha.com | site:qcc.com) ${name} 许可`,
            query: `${name} 许可证 经营许可 产品注册证 生产许可 资质证书 备案`
        },
        {
            category: '年报财务',
            siteQuery: `(site:gsxt.gov.cn | site:tianyancha.com | site:qcc.com) ${name} 年报`,
            query: `${name} 年报 工商年报 营业收入 企业规模 员工人数 经营情况`
        },
        {
            category: '招聘动态',
            siteQuery: `(site:bosszhipin.com | site:liepin.com | site:lagou.com) ${name} 招聘`,
            query: `${name} 招聘 招募 岗位 招人 员工 团队 公司规模 扩张`
        }
    ]

    const queriedNames = new Set<string>()

    // 1. 添加法人关联查询
    if (
        legalPerson &&
        legalPerson.trim() &&
        legalPerson !== 'null' &&
        legalPerson !== '未知'
    ) {
        const lp = legalPerson.trim()
        queriedNames.add(lp)
        queries.push({
            category: '法人司法风险',
            siteQuery: `(site:court.gov.cn | site:zxgk.court.gov.cn | site:tianyancha.com | site:qcc.com) "${companyName}" "${lp}" (失信 | 被执行人 | 限高)`,
            query: `"${companyName}" "${lp}" 失信被执行人 限制消费令 司法诉讼 判决书 执行案号`
        })
        queries.push({
            category: '法人关联背景',
            siteQuery: `(site:tianyancha.com | site:qcc.com | site:aiqicha.baidu.com) "${companyName}" "${lp}" (关联公司 | 担任法人 | 股东)`,
            query: `"${companyName}" "${lp}" 担任法定代表人 控股 股东 关联公司 合作伙伴`
        })
    }

    // 2. 添加主要股东/实控人关联查询（最多检索前 3 个大股东）
    const cleanShareholders = extractCleanNames(shareholders)
    for (const sh of cleanShareholders) {
        if (queriedNames.has(sh)) continue
        queriedNames.add(sh)
        queries.push({
            category: '股东司法风险',
            siteQuery: `(site:court.gov.cn | site:zxgk.court.gov.cn | site:tianyancha.com | site:qcc.com) "${companyName}" "${sh}" (股权冻结 | 被执行人 | 诉讼)`,
            query: `"${companyName}" "${sh}" 股权冻结 股权质押 司法协助 强制执行 诉讼 判决书`
        })
        queries.push({
            category: '股东关联背景',
            siteQuery: `(site:tianyancha.com | site:qcc.com | site:aiqicha.baidu.com) "${companyName}" "${sh}" (关联公司 | 控股 | 股东)`,
            query: `"${companyName}" "${sh}" 关联公司 控股企业 合作伙伴 历史变动`
        })
    }

    return queries
}

function extractCleanNames(input: string | undefined): string[] {
    if (!input || input === 'null' || input === '未知') return []
    // 按照常见分隔符（逗号、分号、空格、顿号、换行）拆分
    const parts = input.split(/[,，;；、\s\n]+/)
    const names: string[] = []
    for (const part of parts) {
        // 去除持股比例（如 50%、(50%)、股东名中夹杂的括号等）和数字/小数点
        const clean = part.replace(/[\d%()（）.]/g, '').trim()
        // 长度介于 2 与 25 之间的有效姓名或公司名才予以保留
        if (clean.length >= 2 && clean.length <= 25) {
            names.push(clean)
        }
    }
    return names.slice(0, 3)
}

/**
 * 执行深度搜索
 * 优先采用专门定向网站搜索，若无结果或执行出错则自动降级为全网通用搜索。
 *
 * @param queries 查询项列表
 * @param searchFn 底层搜索执行函数（支持测试时进行 Mock 注入）
 */
export async function runSearch(
    queries: QueryItem[],
    searchFn = searchBothEngines
): Promise<SearchResponse> {
    const allResults: SearchResult[] = []
    let totalSuccess = 0
    const maxQueries = Number.parseInt(process.env.SEARCH_MAX_QUERIES ?? '', 10)
    const queryBudget =
        Number.isFinite(maxQueries) && maxQueries > 0
            ? Math.min(maxQueries, queries.length)
            : queries.length
    const timeoutMs = Number.parseInt(
        process.env.SEARCH_MAX_WALL_TIME_MS ?? '',
        10
    )
    const wallTimeMs = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 0
    const startAt = Date.now()

    for (let i = 0; i < queryBudget; i++) {
        if (wallTimeMs > 0 && Date.now() - startAt > wallTimeMs) {
            console.warn(
                `[Searcher] 达到总耗时预算 ${wallTimeMs}ms，提前结束后续查询（已执行 ${i}/${queryBudget}）`
            )
            break
        }
        const { query, siteQuery, category } = queries[i]

        // 在连续的检索维度之间引入随机延时，降低请求频率以避免触发反爬虫风控
        if (i > 0) {
            const delayMs = 1500 + Math.random() * 2000
            console.log(
                `[Searcher] 等待 ${Math.round(delayMs)}ms 以缓解搜索引擎风控...`
            )
            await new Promise((resolve) => setTimeout(resolve, delayMs))
        }

        try {
            let raw: import('./browser.js').BrowserSearchResult[] = []

            if (siteQuery) {
                try {
                    console.log(
                        `[Searcher] 尝试对 [${category}] 执行专门网站搜索: ${siteQuery}`
                    )
                    raw = await searchFn(siteQuery)
                } catch (siteErr) {
                    console.warn(
                        `[Searcher] 专门网站搜索失败或被拦截 (${category}):`,
                        (siteErr as Error).message
                    )
                }
            }

            // 降级兜底逻辑：若专门搜索未返回任何结果，则尝试全网通用搜索
            if (raw.length === 0) {
                console.log(
                    `[Searcher] [${category}] 专门网站无结果或检索失败，降级进行全网通用搜索: ${query}`
                )
                raw = await searchFn(query)
            }

            const tagged = raw.map((r) => ({
                title: r.title,
                url: r.url,
                snippet: r.snippet,
                source: r.source,
                category,
                score: scoreResult(
                    {
                        title: r.title,
                        url: r.url,
                        snippet: r.snippet,
                        source: r.source,
                        category
                    },
                    queries[i]
                )
            }))
            allResults.push(...tagged)
            if (raw.length > 0) totalSuccess++
        } catch (e) {
            console.warn(
                `[Searcher] 查询失败 (${category}):`,
                (e as Error).message
            )
        }
    }

    if (totalSuccess === 0) {
        throw new Error(
            '无头浏览器搜索未返回任何结果。\n' +
                '可能原因：Chromium 启动失败、网络不可用、或搜索引擎返回验证码。\n' +
                '请检查服务器日志中 [Browser] 开头的输出。'
        )
    }

    const dedupedResults = dedupeAndTrimResults(allResults).sort(
        (a, b) => (b.score ?? 0) - (a.score ?? 0)
    )
    console.log(
        `[Searcher] 搜索完成，原始 ${allResults.length} 条，清洗后 ${dedupedResults.length} 条（${totalSuccess}/${queries.length} 维度成功）`
    )
    return { results: dedupedResults, provider: 'browser' }
}

/** 单条 query 搜索（用于第一阶段识别） */
export async function runSingleSearch(query: string): Promise<SearchResponse> {
    return runSearch([{ query, category: '识别' }])
}
