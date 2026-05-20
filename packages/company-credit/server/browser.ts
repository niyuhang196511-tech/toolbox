/**
 * Playwright 无头浏览器管理器
 * 采用单例模式，懒初始化，进程退出时自动清理。
 *
 * 搜索策略：
 *  1. searchBaidu() / searchBing() / searchGoogle()
 *  2. searchBothEngines() 聚合多引擎结果（降级继续）
 *  3. scrapeAiqicha() 提取注册信息卡片
 */
import path from 'path'
import { fileURLToPath } from 'url'
import fs from 'fs'
import { chromium, type BrowserContext } from 'playwright'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PROFILE_DIR = path.join(__dirname, '../data/browser-profile')
const DEFAULT_DIAG_DIR = path.join(__dirname, '../data/diagnostics')

type BlockKind =
    | 'captcha'
    | 'access_denied'
    | 'consent'
    | 'interstitial'
    | 'no_results'

class BlockedSearchError extends Error {
    public readonly kind: BlockKind
    public readonly source: SearchEngine
    constructor(source: SearchEngine, kind: BlockKind, message: string) {
        super(message)
        this.name = 'BlockedSearchError'
        this.source = source
        this.kind = kind
    }
}

function isDiagnosticsEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
    const v = (env.SEARCH_DIAGNOSTICS ?? '').trim().toLowerCase()
    return v === '1' || v === 'true' || v === 'yes' || v === 'on'
}

function getDiagnosticsDir(env: NodeJS.ProcessEnv = process.env): string {
    const dir = (env.SEARCH_DIAGNOSTICS_DIR ?? '').trim()
    return dir || DEFAULT_DIAG_DIR
}

function safeFileNamePart(raw: string): string {
    return raw.replace(/[^\w.-]+/g, '_').slice(0, 80)
}

function writeDiagnostics(
    engine: SearchEngine,
    kind: string,
    query: string,
    payload: Record<string, unknown>
) {
    try {
        const dir = getDiagnosticsDir()
        fs.mkdirSync(dir, { recursive: true })
        const ts = new Date()
            .toISOString()
            .replace(/[:.]/g, '-')
            .replace('T', '_')
            .replace('Z', '')
        const file = path.join(
            dir,
            `${ts}_${engine}_${safeFileNamePart(kind)}_${safeFileNamePart(query)}.json`
        )
        fs.writeFileSync(
            file,
            JSON.stringify(
                {
                    engine,
                    kind,
                    query,
                    createdAt: new Date().toISOString(),
                    ...payload
                },
                null,
                2
            ),
            'utf-8'
        )
    } catch {
        // diagnostics must never break the main flow
    }
}

export interface BrowserSearchResult {
    title: string
    url: string
    snippet: string
    source?: string
}

export type SearchEngine = 'baidu' | 'duckduckgo' | 'bing' | 'google'

interface SearchEngineConfig {
    engines: SearchEngine[]
    timeoutMs: number
    maxResultsPerEngine: number
    proxyServer?: string
}

const DEFAULT_ENGINES: SearchEngine[] = ['baidu', 'duckduckgo']
const DEFAULT_TIMEOUT_MS = 12_000
const DEFAULT_MAX_RESULTS_PER_ENGINE = 8
type BrowserPage = Awaited<ReturnType<BrowserContext['newPage']>>

// ─── 单例 ────────────────────────────────────────────────────────────────────

let context: BrowserContext | null = null
let contextProxyServer = ''

const UA =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
    '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

function parsePositiveInt(value: string | undefined, fallback: number): number {
    const num = Number.parseInt(value ?? '', 10)
    return Number.isFinite(num) && num > 0 ? num : fallback
}

export function getSearchEngineConfig(
    env: NodeJS.ProcessEnv = process.env
): SearchEngineConfig {
    const enginesRaw = (env.SEARCH_ENGINES ?? '').trim().toLowerCase()
    const parsed = enginesRaw
        ? enginesRaw
              .split(',')
              .map((s) => s.trim())
              .filter(
                  (s): s is SearchEngine =>
                      s === 'baidu' ||
                      s === 'duckduckgo' ||
                      s === 'bing' ||
                      s === 'google'
              )
        : []

    const uniqueEngines = Array.from(
        new Set(parsed.length > 0 ? parsed : DEFAULT_ENGINES)
    )

    const timeoutMs = Math.max(
        1_000,
        Math.min(
            120_000,
            parsePositiveInt(env.SEARCH_ENGINE_TIMEOUT_MS, DEFAULT_TIMEOUT_MS)
        )
    )
    const maxResultsPerEngine = Math.max(
        1,
        Math.min(
            20,
            parsePositiveInt(
                env.SEARCH_MAX_RESULTS_PER_ENGINE,
                DEFAULT_MAX_RESULTS_PER_ENGINE
            )
        )
    )

    const proxyServer = (env.SEARCH_PROXY_SERVER ?? '').trim() || undefined

    return {
        engines: uniqueEngines as SearchEngine[],
        timeoutMs,
        maxResultsPerEngine,
        proxyServer
    }
}

async function getBrowser(proxyServer?: string): Promise<BrowserContext> {
    const proxy = proxyServer?.trim() ?? ''
    if (context && contextProxyServer === proxy) return context

    if (context) {
        await context.close().catch(() => null)
        context = null
    }

    console.log('[Browser] 正在启动 Chromium（持久化上下文）…')

    // 开启详细的诊断记录
    console.log('[System] 搜索诊断模式已开启，将自动保存风控快照数据。')
    process.env.SEARCH_DIAGNOSTICS = 'true'
    process.env.SEARCH_DIAGNOSTICS_DIR = path.join(
        __dirname,
        '../data/diagnostics'
    )

    const launchArgs = [
        '--disable-blink-features=AutomationControlled',
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--lang=zh-CN,zh',
        '--ignore-certificate-errors'
    ]

    // 显式禁用代理，避免被持久化 profile 或系统代理污染。
    // 注释掉该段逻辑，使无头浏览器可以继承系统的代理设置（如科学上网环境），以正常访问 Google。

    // 如果没有明确通过环境变量传入，尝试读取系统的 HTTP/HTTPS 代理环境配置，不再硬编码默认代理
    const effectiveProxy =
        proxy || process.env.HTTPS_PROXY || process.env.HTTP_PROXY || undefined

    const headless = process.env.BROWSER_HEADLESS !== 'false'

    context = await chromium.launchPersistentContext(PROFILE_DIR, {
        headless,
        args: launchArgs,
        proxy: effectiveProxy ? { server: effectiveProxy } : undefined,
        userAgent: UA,
        viewport: { width: 1366, height: 768 },
        locale: 'zh-CN',
        timezoneId: 'Asia/Shanghai',
        extraHTTPHeaders: {
            'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
            'sec-ch-ua':
                '"Chromium";v="124", "Google Chrome";v="124", "Not-A.Brand";v="99"',
            'sec-ch-ua-mobile': '?0',
            'sec-ch-ua-platform': '"Windows"',
            'sec-fetch-dest': 'document',
            'sec-fetch-mode': 'navigate',
            'sec-fetch-site': 'none',
            'sec-fetch-user': '?1',
            'upgrade-insecure-requests': '1'
        }
    })
    contextProxyServer = proxy

    await context.addInitScript(() => {
        // 1. webdriver override to false
        Object.defineProperty(navigator, 'webdriver', { get: () => false })

        // 2. languages override
        Object.defineProperty(navigator, 'languages', {
            get: () => ['zh-CN', 'zh', 'en-US', 'en']
        })

        // 3. chrome override
        ;(window as any).chrome = {
            runtime: {},
            loadTimes: function () {},
            csi: function () {},
            app: {}
        }

        // 4. plugins override
        Object.defineProperty(navigator, 'plugins', {
            get: () => [
                {
                    description: 'Portable Document Format',
                    filename: 'internal-pdf-viewer',
                    name: 'Chromium PDF Viewer'
                },
                {
                    description: 'Portable Document Format',
                    filename: 'internal-pdf-viewer',
                    name: 'Chromium PDF Plugin'
                }
            ]
        })

        // 5. mimeTypes override (to make it consistent with plugins)
        const mockMimeTypes = [
            {
                type: 'application/pdf',
                description: 'Portable Document Format',
                suffixes: 'pdf',
                enabledPlugin: null
            }
        ]
        Object.defineProperty(navigator, 'mimeTypes', {
            get: () => mockMimeTypes
        })

        // 6. hardware memory and concurrency overrides
        Object.defineProperty(navigator, 'deviceMemory', { get: () => 8 })
        Object.defineProperty(navigator, 'hardwareConcurrency', {
            get: () => 8
        })

        // 7. WebGL Vendor & Renderer spoofing to avoid SwiftShader CPU renderer leak
        const spoofWebGL = (proto: any) => {
            const getParameter = proto.getParameter
            proto.getParameter = function (parameter: number) {
                // UNMASKED_VENDOR_WEBGL
                if (parameter === 37445) {
                    return 'Intel Open Source Technology Center'
                }
                // UNMASKED_RENDERER_WEBGL
                if (parameter === 37446) {
                    return 'Mesa DRI Intel(R) UHD Graphics 620 (Kabylake GT2)'
                }
                return getParameter.call(this, parameter)
            }
        }
        if (typeof WebGLRenderingContext !== 'undefined') {
            spoofWebGL(WebGLRenderingContext.prototype)
        }
        if (typeof WebGL2RenderingContext !== 'undefined') {
            spoofWebGL(WebGL2RenderingContext.prototype)
        }

        // 8. permissions override
        const originalQuery =
            typeof Symbol !== 'undefined'
                ? (Permissions.prototype.query as any)
                : null
        if (originalQuery) {
            Permissions.prototype.query = (parameters) =>
                parameters.name === 'notifications'
                    ? Promise.resolve({
                          state: Notification.permission
                      } as PermissionStatus)
                    : originalQuery.call(Permissions.prototype, parameters)
        }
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

function dedupeResults(results: BrowserSearchResult[]): BrowserSearchResult[] {
    const seen = new Set<string>()
    const merged: BrowserSearchResult[] = []

    for (const item of results) {
        const key =
            item.url?.trim().toLowerCase() ||
            `${item.title.trim().toLowerCase()}::${item.snippet
                .trim()
                .toLowerCase()}`
        if (!key || seen.has(key)) continue
        seen.add(key)
        merged.push(item)
    }

    return merged
}

/** 模拟真实人机交互行为：鼠标滑动、上下滚动阅读 */
async function emulateHumanInteraction(page: BrowserPage): Promise<void> {
    try {
        const viewport = page.viewportSize() || { width: 1366, height: 768 }

        // 1. 模拟鼠标多次滑动轨迹
        const moves = 2 + Math.floor(Math.random() * 3)
        let currentX = Math.floor(Math.random() * 100) + 100
        let currentY = Math.floor(Math.random() * 100) + 100

        for (let i = 0; i < moves; i++) {
            const targetX =
                Math.floor(Math.random() * (viewport.width - 200)) + 100
            const targetY =
                Math.floor(Math.random() * (viewport.height - 200)) + 100

            // 步进平滑滑动
            const steps = 10 + Math.floor(Math.random() * 15)
            for (let step = 0; step < steps; step++) {
                const ratio = step / steps
                const curX = Math.round(
                    currentX +
                        (targetX - currentX) * ratio +
                        Math.sin(ratio * Math.PI) * 20
                )
                const curY = Math.round(
                    currentY +
                        (targetY - currentY) * ratio +
                        Math.cos(ratio * Math.PI) * 20
                )
                await page.mouse.move(curX, curY).catch(() => null)
                await new Promise((r) => setTimeout(r, 10 + Math.random() * 15))
            }
            currentX = targetX
            currentY = targetY
            await new Promise((r) => setTimeout(r, 100 + Math.random() * 300))
        }

        // 2. 模拟页面上下浏览式滚动
        const scrollTimes = 1 + Math.floor(Math.random() * 2)
        for (let i = 0; i < scrollTimes; i++) {
            const distance = 120 + Math.floor(Math.random() * 180)
            const steps = 10
            // 向下滚
            for (let step = 0; step < steps; step++) {
                await page
                    .evaluate((d) => window.scrollBy(0, d), distance / steps)
                    .catch(() => null)
                await new Promise((r) => setTimeout(r, 20 + Math.random() * 20))
            }
            await new Promise((r) => setTimeout(r, 200 + Math.random() * 300))

            // 偶尔微弱向上回滚（假装阅读回头看）
            if (Math.random() > 0.4) {
                const backDist = -Math.floor(distance * 0.3)
                for (let step = 0; step < steps; step++) {
                    await page
                        .evaluate(
                            (d) => window.scrollBy(0, d),
                            backDist / steps
                        )
                        .catch(() => null)
                    await new Promise((r) =>
                        setTimeout(r, 20 + Math.random() * 20)
                    )
                }
                await new Promise((r) =>
                    setTimeout(r, 100 + Math.random() * 200)
                )
            }
        }
    } catch {
        // 允许失败，防风控策略为非阻塞式
    }
}

async function collectBySelectors(
    query: string,
    source: SearchEngine,
    targetUrl: string,
    selectors: {
        root: string
        title: string
        snippet: string
        blockTitleIncludes?: string[]
    },
    maxResults: number,
    proxyServer?: string,
    timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<BrowserSearchResult[]> {
    const pageRef: { current: BrowserPage | null } = { current: null }
    let timer: ReturnType<typeof setTimeout> | null = null

    try {
        const task = (async () => {
            const ctx = await getBrowser(proxyServer)
            pageRef.current = await ctx.newPage()
            const page = pageRef.current

            await page.goto(targetUrl, {
                waitUntil: 'domcontentloaded',
                timeout: 20_000
            })
            await emulateHumanInteraction(page)
            await randomDelay(400, 1000)

            const title = await page.title()
            const blockedKeywords = selectors.blockTitleIncludes ?? [
                '验证码',
                '安全验证',
                'unusual traffic'
            ]
            if (
                blockedKeywords.some((k) =>
                    title.toLowerCase().includes(k.toLowerCase())
                )
            ) {
                throw new BlockedSearchError(
                    source,
                    'captcha',
                    `[Browser] ${source} 返回风控/验证页面（title 命中关键字），跳过当前查询`
                )
            }

            await page
                .waitForSelector(selectors.root, { timeout: 8_000 })
                .catch(() => null)

            const results = await page.evaluate(
                ({ selectors, maxResults }) => {
                    const items: Array<{
                        title: string
                        url: string
                        snippet: string
                    }> = []

                    const roots = Array.from(
                        document.querySelectorAll(selectors.root)
                    )
                    for (const el of roots) {
                        if (items.length >= maxResults) break

                        const titleEl = el.querySelector<HTMLElement>(
                            selectors.title
                        )
                        // 兼容 a 标签在内或在外的情况：尝试取本身是 a 或者是其祖先的 a 标签
                        const anchor =
                            titleEl?.tagName === 'A'
                                ? (titleEl as HTMLAnchorElement)
                                : titleEl?.closest('a')
                        const titleText = titleEl?.innerText?.trim() ?? ''
                        const href = anchor?.href?.trim() ?? ''
                        if (
                            !titleText ||
                            !href ||
                            href.startsWith('javascript')
                        )
                            continue

                        const snippetText =
                            el
                                .querySelector<HTMLElement>(selectors.snippet)
                                ?.innerText?.trim() ?? ''
                        items.push({
                            title: titleText,
                            url: href,
                            snippet: snippetText
                        })
                    }

                    return items
                },
                { selectors, maxResults }
            )

            // If DOM scraping returns 0, try to classify “blocked / interstitial / true empty”
            if (results.length === 0) {
                const probe = await page.evaluate(() => {
                    const txt =
                        document.body?.innerText?.replace(/\s+/g, ' ').trim() ??
                        ''
                    const title = document.title ?? ''
                    const hasCaptcha =
                        !!document.querySelector(
                            [
                                'input[name*="captcha"]',
                                'input[id*="captcha"]',
                                '#captcha',
                                'iframe[src*="captcha"]',
                                '[class*="captcha"]',
                                '[id*="captcha"]',
                                '[class*="challenge"]',
                                '[id*="challenge"]'
                            ].join(',')
                        ) ||
                        /验证码|安全验证|请完成验证|人机验证|行为验证|unusual traffic|verify you are human/i.test(
                            txt
                        )

                    const duckduckgoCaptcha =
                        /Unfortunately, bots use DuckDuckGo too|complete the following challenge|Select all squares containing a duck|Images not loading/i.test(
                            txt
                        )
                    const hasAccessDenied =
                        /access denied|拒绝访问|禁止访问|403|429|too many requests/i.test(
                            txt
                        )
                    const hasConsent =
                        /consent|cookie|cookies|隐私|privacy|同意|I agree|accept all/i.test(
                            txt
                        )

                    // Engine-specific “no results” markers
                    const bingNoResults =
                        !!document.querySelector('.b_no') ||
                        /No results found|找不到与.*相符的结果|没有与.*相符的结果/i.test(
                            txt
                        )
                    const baiduNoResults =
                        /没有找到该查询相关的结果|未找到相关结果|没有找到与.*相关的结果/i.test(
                            txt
                        )

                    return {
                        title,
                        textHead: txt.slice(0, 500),
                        hasCaptcha,
                        duckduckgoCaptcha,
                        hasAccessDenied,
                        hasConsent,
                        bingNoResults,
                        baiduNoResults
                    }
                })

                if (probe.hasCaptcha || probe.duckduckgoCaptcha) {
                    throw new BlockedSearchError(
                        source,
                        'captcha',
                        `[Browser] ${source} 疑似验证码/风控页（0 结果）。title="${probe.title}" head="${probe.textHead}"`
                    )
                }
                if (probe.hasAccessDenied) {
                    throw new BlockedSearchError(
                        source,
                        'access_denied',
                        `[Browser] ${source} 疑似拒绝访问/限流（0 结果）。title="${probe.title}" head="${probe.textHead}"`
                    )
                }
                if (probe.hasConsent) {
                    throw new BlockedSearchError(
                        source,
                        'consent',
                        `[Browser] ${source} 疑似同意/隐私落地页（0 结果）。title="${probe.title}" head="${probe.textHead}"`
                    )
                }
                if (
                    (source === 'bing' && probe.bingNoResults) ||
                    (source === 'baidu' && probe.baiduNoResults)
                ) {
                    console.log(
                        `[Browser] ${source} 搜索"${query.slice(0, 40)}"→ 0 条结果（判定为真空结果）`
                    )
                    return [] as BrowserSearchResult[]
                }

                // Unknown 0-results page: treat as interstitial and optionally dump diagnostics.
                const msg = `[Browser] ${source} 0 结果但未命中“真空/验证码/限流/同意页”特征，判定为 interstitial。title="${probe.title}" head="${probe.textHead}"`
                throw new BlockedSearchError(source, 'interstitial', msg)
            }

            console.log(
                `[Browser] ${source} 搜索"${query.slice(0, 40)}"→ ${results.length} 条结果`
            )
            return results.map((r) => ({ ...r, source }))
        })()

        const timed = await Promise.race<BrowserSearchResult[]>([
            task,
            new Promise<BrowserSearchResult[]>((_, reject) => {
                timer = setTimeout(() => {
                    if (pageRef.current)
                        pageRef.current.close().catch(() => null)
                    reject(
                        new Error(
                            `[Browser] ${source} 搜索超时（>${timeoutMs}ms）`
                        )
                    )
                }, timeoutMs)
            })
        ])

        return timed
    } catch (e) {
        const err = e as Error
        if (err instanceof BlockedSearchError) {
            console.warn(err.message)
            if (isDiagnosticsEnabled()) {
                writeDiagnostics(err.source, `blocked_${err.kind}`, query, {
                    targetUrl,
                    message: err.message
                })
            }
            return []
        }
        console.warn(`[Browser] ${source} 搜索失败:`, err.message)
        return []
    } finally {
        if (timer) clearTimeout(timer)
        if (pageRef.current) await pageRef.current.close().catch(() => null)
    }
}

// ─── 各引擎搜索 ───────────────────────────────────────────────────────────────

export async function searchBaidu(
    query: string,
    maxResults = DEFAULT_MAX_RESULTS_PER_ENGINE,
    proxyServer?: string,
    timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<BrowserSearchResult[]> {
    const url = `https://www.baidu.com/s?wd=${encodeURIComponent(query)}&rn=${maxResults}&ie=utf-8`
    return collectBySelectors(
        query,
        'baidu',
        url,
        {
            root: '#content_left .result, #content_left .c-container',
            title: 'h3 a, .t a',
            snippet:
                '.c-abstract, .c-span9, .c-color-text, [class*="abstract"], [class*="content"]',
            blockTitleIncludes: ['百度安全验证', '访问异常']
        },
        maxResults,
        proxyServer,
        timeoutMs
    )
}

export async function searchBing(
    query: string,
    maxResults = DEFAULT_MAX_RESULTS_PER_ENGINE,
    proxyServer?: string,
    timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<BrowserSearchResult[]> {
    const url = `https://www.bing.com/search?q=${encodeURIComponent(query)}&count=${maxResults}&setlang=zh-Hans`
    return collectBySelectors(
        query,
        'bing',
        url,
        {
            root: '#b_results .b_algo',
            title: 'h2 a',
            snippet: '.b_caption p, .b_snippet, .b_lineclamp2',
            blockTitleIncludes: ['unusual traffic', '验证', 'captcha']
        },
        maxResults,
        proxyServer,
        timeoutMs
    )
}

export async function searchGoogle(
    query: string,
    maxResults = DEFAULT_MAX_RESULTS_PER_ENGINE,
    proxyServer?: string,
    timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<BrowserSearchResult[]> {
    const url = `https://www.google.com/search?q=${encodeURIComponent(query)}&num=${maxResults}&hl=zh-CN`
    return collectBySelectors(
        query,
        'google',
        url,
        {
            root: '#search .g, #search div[data-ved]',
            title: 'h3 a, a h3',
            snippet: '.VwiC3b, .aCOpRe, [data-sncf], .st',
            blockTitleIncludes: ['unusual traffic', '验证', 'captcha']
        },
        maxResults,
        proxyServer,
        timeoutMs
    )
}

export async function searchDuckDuckGo(
    query: string,
    maxResults = DEFAULT_MAX_RESULTS_PER_ENGINE,
    proxyServer?: string,
    timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<BrowserSearchResult[]> {
    const url = `https://html.duckduckgo.com/?q=${encodeURIComponent(query)}`
    return collectBySelectors(
        query,
        'duckduckgo',
        url,
        {
            root: '.links_main, .result',
            title: '.result__title a',
            snippet: '.result__snippet',
            blockTitleIncludes: [
                'block',
                'captcha',
                'robot',
                'human',
                'forbidden',
                'access denied'
            ]
        },
        maxResults,
        proxyServer,
        timeoutMs
    )
}

type EngineRunner = (
    query: string,
    maxResults: number,
    proxyServer?: string,
    timeoutMs?: number
) => Promise<BrowserSearchResult[]>

export async function runMultiEngineSearch(
    query: string,
    config: SearchEngineConfig,
    runners: Record<SearchEngine, EngineRunner>
): Promise<BrowserSearchResult[]> {
    const settled = await Promise.allSettled(
        config.engines.map(async (engine) => {
            const data = await runners[engine](
                query,
                config.maxResultsPerEngine,
                config.proxyServer,
                config.timeoutMs
            )
            return { engine, data }
        })
    )

    const merged: BrowserSearchResult[] = []
    let successEngines = 0

    for (const item of settled) {
        if (item.status === 'fulfilled') {
            if (item.value.data.length > 0) successEngines++
            merged.push(...item.value.data)
            continue
        }
        console.warn(`[Browser] 引擎失败（降级继续）:`, item.reason)
    }

    if (successEngines === 0) {
        throw new Error(
            '所有搜索引擎均未返回结果。可能原因：网络受限、搜索引擎风控或验证码拦截。'
        )
    }

    return dedupeResults(merged)
}

/**
 * 搜索入口：支持多引擎并行聚合，任一引擎成功即可继续。
 */
export async function searchBothEngines(
    query: string
): Promise<BrowserSearchResult[]> {
    const config = getSearchEngineConfig()
    const runners: Record<SearchEngine, EngineRunner> = {
        baidu: searchBaidu,
        duckduckgo: searchDuckDuckGo,
        bing: searchBing,
        google: searchGoogle
    }
    return runMultiEngineSearch(query, config, runners)
}

// ─── 清理 ─────────────────────────────────────────────────────────────────────

export async function closeBrowser(): Promise<void> {
    if (context) {
        await context.close().catch(() => null)
        context = null
        contextProxyServer = ''
        console.log('[Browser] Chromium 已关闭')
    }
}
