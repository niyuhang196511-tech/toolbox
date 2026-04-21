import 'dotenv/config'
import { searchBothEngines, scrapeAiqicha } from './browser.js'

export type SearchProvider = 'browser'

export interface SearchResult {
    title: string
    url: string
    snippet: string
    category?: string
    source?: string
}

export interface SearchResponse {
    results: SearchResult[]
    provider: SearchProvider
}

/** 构建第一阶段查询：公司名称 + 信用代码 交叉验证 */
export function buildIdentifyQuery(creditCode: string, companyName?: string): string {
    if (companyName) {
        return `"${companyName}" "${creditCode}" 工商注册 法定代表人 注册资本 经营状态 统一社会信用代码`
    }
    return `统一社会信用代码 "${creditCode}" 企业工商注册信息 法定代表人`
}

/**
 * 构建深度查询列表（15 个维度）
 * 不限定特定网站，让搜索引擎自然排序权威来源
 * （企查查、天眼查、国家信用公示系统、中国裁判文书网等）
 */
export function buildDeepQueries(
    creditCode: string,
    companyName: string
): Array<{ query: string; category: string }> {
    const both = `"${companyName}" "${creditCode}"`
    const name = `"${companyName}"`

    return [
        {
            query: `${both} 工商注册 法定代表人 注册资本 成立日期 注册地址 经营范围 经营状态`,
            category: '工商信息'
        },
        {
            query: `${both} 行政处罚 违法记录 罚款 责令整改 处罚决定书 监管处罚`,
            category: '行政处罚'
        },
        {
            query: `${both} 失信被执行人 限制消费令 法院判决 被执行人 执行案号 老赖`,
            category: '司法失信'
        },
        {
            query: `${both} 经营异常名录 列入原因 税务违规 欠税 严重违法 黑名单`,
            category: '经营异常'
        },
        {
            query: `${name} 高新技术企业 ISO认证 AAA信用评级 荣誉证书 资质认证 专精特新`,
            category: '荣誉资质'
        },
        {
            query: `${name} 新闻 重大事件 投融资 合同纠纷 产品质量 安全事故 2024 2025 2026`,
            category: '新闻舆情'
        },
        {
            query: `${both} 中标 招投标 政府采购 投标资格 中标公告`,
            category: '招投标记录'
        },
        {
            query: `${both} 股东 股权 对外投资 控股 实际控制人 关联企业`,
            category: '股权投资'
        },
        {
            query: `${both} 纳税信用等级 A级纳税人 税务评级 守信纳税 纳税信用`,
            category: '税务信用'
        },
        {
            query: `${name} 产品 服务 客户评价 口碑 业务范围 主营业务 合作案例`,
            category: '产品服务'
        },
        {
            query: `${name} 官网 官方网站 about 公司简介 企业介绍 集团介绍`,
            category: '官网简介'
        },
        {
            query: `${name} 专利 商标注册 知识产权 发明专利 实用新型 外观设计`,
            category: '知识产权'
        },
        {
            query: `${name} 许可证 经营许可 产品注册证 生产许可 资质证书 备案`,
            category: '许可资质'
        },
        {
            query: `${name} 年报 工商年报 营业收入 企业规模 员工人数 经营情况`,
            category: '年报财务'
        },
        {
            query: `${name} 招聘 招募 岗位 招人 员工 团队 公司规模 扩张`,
            category: '招聘动态'
        }
    ]
}

/**
 * 执行深度搜索
 * 每条查询使用配置化多引擎并行（百度/Bing/Google），所有查询串行执行
 * （串行是为了避免触发搜索引擎反爬机制）
 */
export async function runSearch(
    queries: Array<{ query: string; category: string }>
): Promise<SearchResponse> {
    const allResults: SearchResult[] = []
    let totalSuccess = 0

    for (const { query, category } of queries) {
        try {
            const raw = await searchBothEngines(query)
            const tagged = raw.map((r) => ({
                title: r.title,
                url: r.url,
                snippet: r.snippet,
                source: r.source,
                category
            }))
            allResults.push(...tagged)
            if (raw.length > 0) totalSuccess++
        } catch (e) {
            console.warn(`[Searcher] 查询失败 (${category}):`, (e as Error).message)
        }
    }

    if (totalSuccess === 0) {
        throw new Error(
            '无头浏览器搜索未返回任何结果。\n' +
            '可能原因：Chromium 启动失败、网络不可用、或搜索引擎返回验证码。\n' +
            '请检查服务器日志中 [Browser] 开头的输出。'
        )
    }

    console.log(`[Searcher] 搜索完成，共 ${allResults.length} 条（${totalSuccess}/${queries.length} 维度成功）`)
    return { results: allResults, provider: 'browser' }
}

/** 单条 query 搜索（用于第一阶段识别） */
export async function runSingleSearch(query: string): Promise<SearchResponse> {
    return runSearch([{ query, category: '识别' }])
}

/**
 * 爱企查直接爬取
 * 用于第一阶段快速获取公司注册信息卡片（无需登录）
 */
export async function runAiqichaSearch(
    creditCode: string,
    companyName?: string
): Promise<SearchResult[]> {
    try {
        const results = await scrapeAiqicha(creditCode, companyName)
        return results.map((r) => ({
            title: r.title,
            url: r.url,
            snippet: r.snippet,
            source: r.source,
            category: '工商信息（爱企查）'
        }))
    } catch (e) {
        console.warn('[Searcher] 爱企查爬取失败:', (e as Error).message)
        return []
    }
}
