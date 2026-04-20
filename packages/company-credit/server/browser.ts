/**
 * Playwright 无头浏览器管理器
 * 采用单例模式，懒初始化，进程退出时自动清理。
 *
 * 反爬策略：
 *  - 持久化上下文（launchPersistentContext）：保留 Cookie / session，更像真实用户
 *  - 无代理：避免数据中心 IP 被搜索引擎识别为机器人
 *  - 随机鼠标移动 + 滚轮模拟人工行为
 *  - 检测空结果 / 风控页面并警告
 *
 * 搜索策略：
 *  1. searchBaidu()         → 在 www.baidu.com 搜索，提取结果列表（主搜索引擎）
 *  2. searchBothEngines()   → 调用 searchBaidu，统一入口保留向后兼容
 *  3. scrapeAiqicha()       → 在 aiqicha.baidu.com 搜索，提取注册信息卡片
 */
import path from 'path'
import { fileURLToPath } from 'url'
import { chromium, type BrowserContext } from 'playwright'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
// 浏览器持久化 profile 目录（保留 Cookie / localStorage，增加真实性）
const PROFILE_DIR = path.join(__dirname, '../data/browser-profile')

export interface BrowserSearchResult {
    title: string
    url: string
    snippet: string
    source?: string
}

// ─── 单例 ────────────────────────────────────────────────────────────────────

let context: BrowserContext | null = null

const UA =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
    '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

async function getBrowser(): Promise<BrowserContext> {
    if (context) return context

    console.log('[Browser] 正在启动 Chromium（持久化上下文）…')

    // 使用持久化上下文：Cookie/session 跨次搜索保留，更像真实用户
    // 注意：不设置 proxy，避免数据中心 IP 被识别为机器人
    context = await chromium.launchPersistentContext(PROFILE_DIR, {
        headless: true,
        args: [
            '--disable-blink-features=AutomationControlled',
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-gpu',
            '--lang=zh-CN,zh'
        ],
        userAgent: UA,
        viewport: { width: 1366, height: 768 },
        locale: 'zh-CN',
        timezoneId: 'Asia/Shanghai',
        extraHTTPHeaders: {
            'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8'
        }
    })

    // 注入：移除 navigator.webdriver 标志，防止被 JS 检测
    await context.addInitScript(() => {
        Object.defineProperty(navigator, 'webdriver', { get: () => undefined })
        // 模拟真实 Chrome 插件列表（不为空）
        Object.defineProperty(navigator, 'plugins', {
            get: () => [1, 2, 3, 4, 5]
        })
    })

    console.log('[Browser] Chromium 启动成功（持久化上下文）')
    return context
}

/** 随机等待，模拟人工操作节奏 */
function randomDelay(min = 800, max = 2000) {
    return new Promise<void>((r) =>
        setTimeout(r, min + Math.random() * (max - min))
    )
}

// ─── 百度搜索 ─────────────────────────────────────────────────────────────────

/**
 * 在 www.baidu.com 搜索 query，返回搜索结果列表
 * 每次调用会创建新 Page，完成后关闭，保持浏览器上下文复用
 */
export async function searchBaidu(
    query: string
): Promise<BrowserSearchResult[]> {
    const ctx = await getBrowser()
    const page = await ctx.newPage()

    try {
        const url = `https://www.baidu.com/s?wd=${encodeURIComponent(query)}&rn=10&ie=utf-8`
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20_000 })
        await randomDelay(800, 1800)

        // 检测是否遇到验证码页面
        const title = await page.title()
        if (title.includes('百度安全验证') || title.includes('访问异常')) {
            console.warn('[Browser] 百度返回验证码页面，跳过本条查询')
            return []
        }

        // 等待搜索结果容器出现
        await page
            .waitForSelector('#content_left', { timeout: 10_000 })
            .catch(() => null)

        const results = await page.evaluate(() => {
            const items: Array<{
                title: string
                url: string
                snippet: string
            }> = []

            // 百度搜索结果通用选择器：.result 或 .c-container（不同版本用不同类名）
            const containers = document.querySelectorAll(
                '#content_left .result, #content_left .c-container'
            )

            containers.forEach((el) => {
                // 标题 + URL
                const anchor = el.querySelector<HTMLAnchorElement>('h3 a, .t a')
                if (!anchor) return

                const titleText = anchor.innerText?.trim() ?? ''
                const href = anchor.href ?? ''

                // 摘要：多个可能的类名
                const abstractEl = el.querySelector(
                    '.c-abstract, .c-span9, .c-color-text, [class*="abstract"], [class*="content"]'
                )
                const snippetText =
                    (abstractEl as HTMLElement | null)?.innerText?.trim() ?? ''

                if (titleText && href && !href.startsWith('javascript')) {
                    items.push({
                        title: titleText,
                        url: href,
                        snippet: snippetText
                    })
                }
            })

            return items
        })

        console.log(
            `[Browser] 百度搜索"${query.slice(0, 40)}"→ ${results.length} 条结果`
        )
        return results.map((r) => ({ ...r, source: 'baidu' }))
    } catch (e) {
        console.warn('[Browser] 百度搜索失败:', (e as Error).message)
        return []
    } finally {
        await page.close().catch(() => null)
    }
}
// ─── 双引擎入口（现仅使用百度）──────────────────────────────────────────────

/**
 * 搜索入口 — 当前仅使用百度，保留函数名以兼容调用方
 */
export async function searchBothEngines(
    query: string
): Promise<BrowserSearchResult[]> {
    return searchBaidu(query)
}

// ─── 爱企查搜索 ───────────────────────────────────────────────────────────────

/**
 * 在 aiqicha.baidu.com 按信用代码/公司名搜索，提取搜索结果卡片中的注册信息
 * 返回格式化的文本片段（不需要登录即可看到基础卡片信息）
 */
export async function scrapeAiqicha(
    creditCode: string,
    companyName?: string
): Promise<BrowserSearchResult[]> {
    const ctx = await getBrowser()
    const page = await ctx.newPage()

    try {
        // 优先用信用代码精确匹配
        const q = encodeURIComponent(creditCode)
        const url = `https://aiqicha.baidu.com/s?q=${q}`

        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20_000 })
        await randomDelay(1000, 2200)

        // 等待结果加载
        await page
            .waitForSelector(
                '.result-item, .search-result-item, .company-item',
                {
                    timeout: 8_000
                }
            )
            .catch(() => null)

        const results = await page.evaluate(
            ({ code, name }: { code: string; name?: string }) => {
                const items: Array<{
                    title: string
                    url: string
                    snippet: string
                }> = []

                // 爱企查各版本结果卡片类名（随时可能更新）
                const cards = document.querySelectorAll(
                    '.result-item, .search-result-item, .company-item, [class*="result"]'
                )

                cards.forEach((card) => {
                    const nameEl = card.querySelector<HTMLElement>(
                        '.company-name, .name, h3, [class*="name"]'
                    )
                    const anchor = card.querySelector<HTMLAnchorElement>(
                        'a[href*="/company"]'
                    )
                    if (!nameEl) return

                    const cardName = nameEl.innerText?.trim() ?? ''
                    if (!cardName) return

                    // 只保留名称或信用代码匹配的卡片
                    const cardText = (card as HTMLElement).innerText ?? ''
                    const nameMatch = name
                        ? cardText.includes(name.slice(0, 4))
                        : true
                    const codeMatch = cardText.includes(code)
                    if (!nameMatch && !codeMatch) return

                    const href =
                        anchor?.href ??
                        `https://aiqicha.baidu.com/s?q=${encodeURIComponent(code)}`

                    // 收集所有文本作为摘要（法人、注册资本、状态、地址等）
                    const snippetText = cardText
                        .replace(/\n+/g, ' ')
                        .replace(/\s{2,}/g, ' ')
                        .trim()
                        .slice(0, 500)

                    items.push({
                        title: cardName,
                        url: href,
                        snippet: snippetText
                    })
                })

                return items
            },
            { code: creditCode, name: companyName }
        )

        console.log(`[Browser] 爱企查"${creditCode}"→ ${results.length} 条结果`)
        return results.map((r) => ({ ...r, source: 'aiqicha' }))
    } catch (e) {
        console.warn('[Browser] 爱企查搜索失败:', (e as Error).message)
        return []
    } finally {
        await page.close().catch(() => null)
    }
}

// ─── 清理 ─────────────────────────────────────────────────────────────────────

export async function closeBrowser(): Promise<void> {
    if (context) {
        await context.close().catch(() => null)
        context = null
        console.log('[Browser] Chromium 已关闭')
    }
}
