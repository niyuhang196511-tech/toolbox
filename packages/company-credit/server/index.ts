import 'dotenv/config'
import express from 'express'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import os from 'node:os'
import type { Database } from 'sql.js'
import {
    getDb,
    getReportByCode,
    saveReport,
    updateReport,
    listReports,
    deleteReport
} from './db.js'
import { validateCreditCode, normalizeCreditCode } from './validate.js'
import {
    buildIdentifyQuery,
    buildDeepQueries,
    runSearch,
    runSingleSearch
} from './searcher.js'
import { extractCompanyInfo, extractEvents, generateAssessment } from './ai.js'
import { generateHtmlReport } from './report.js'
import { closeBrowser } from './browser.js'
import { getSearchEngineConfig } from './browser.js'
import { createLogger } from './logger.js'
import { requestIdMiddleware } from './middleware.request-id.js'
import { createErrorHandler } from './middleware.error-handler.js'


// 进程退出时关闭 Playwright 浏览器实例
async function shutdown() {
    await closeBrowser()
    process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

const logger = createLogger('company-credit')

process.on('unhandledRejection', (r) =>
    logger.error('[Server] 未处理 Promise 拒绝', { reason: String(r) })
)
process.on('uncaughtException', (e) =>
    logger.error('[Server] 未捕获异常', { message: e instanceof Error ? e.message : String(e) })
)

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const app = express()
const PORT = Number(process.env.PORT ?? 3002)

app.use(express.json({ limit: '10mb' }))
app.use(requestIdMiddleware)

function parsePositiveInt(value: string | undefined, fallback: number): number {
    const num = Number.parseInt(value ?? '', 10)
    return Number.isFinite(num) && num > 0 ? num : fallback
}

function getFlowTimeoutMs(env: NodeJS.ProcessEnv = process.env): number {
    // Hard upper bound so a request never stays “analyzing” forever.
    // Default 5 minutes; allow 1–30 minutes.
    const raw = parsePositiveInt(env.COMPANY_CREDIT_FLOW_TIMEOUT_MS, 5 * 60_000)
    return Math.max(60_000, Math.min(30 * 60_000, raw))
}

const staticDir = fs.existsSync(path.join(__dirname, '../dist'))
    ? path.join(__dirname, '../dist')
    : path.join(__dirname, '../public')
app.use(express.static(staticDir))

let db: Database | null = null
async function ensureDb(): Promise<Database> {
    if (!db) db = await getDb()
    return db
}

/** 执行完整的企业信息抓取流程（必须提供公司名称和信用代码） */
async function fetchCompanyData(
    creditCode: string,
    companyName: string,
    onProgress?: (msg: string) => void
) {
    const { results, companyInfo } = await searchPhase(
        creditCode,
        companyName,
        onProgress
    )
    return analyzePhase(
        creditCode,
        companyInfo.name !== '未知企业' ? companyInfo.name : companyName,
        results,
        onProgress
    )
}

/** 阶段一：仅执行搜索，返回原始结果和基础信息（不做 AI 分析） */
async function searchPhase(
    creditCode: string,
    companyName: string,
    onProgress?: (msg: string) => void
) {
    const progress = (msg: string) => {
        logger.debug('[Fetch] progress', { message: msg })
        onProgress?.(msg)
    }

    progress(
        `正在验证企业名称"${companyName}"与信用代码 ${creditCode} 是否匹配…`
    )

    const [identifyResp] = await Promise.all([
        runSingleSearch(buildIdentifyQuery(creditCode, companyName))
    ])

    const identifyResults = [...identifyResp.results]
    const verifiedInfo = await extractCompanyInfo(
        creditCode,
        companyName,
        identifyResults
    )
    const nameForQuery =
        verifiedInfo.name !== '未知企业' ? verifiedInfo.name : companyName

    progress(`验证完成，开始多引擎深度搜索（15个维度）…`)

    const deepQueries = buildDeepQueries(
        creditCode,
        nameForQuery,
        verifiedInfo.legalPerson,
        verifiedInfo.shareholders
    )
    progress(
        `正在搜索：工商、处罚、司法、异常、资质、舆情、招投标、股权、税务、产品、官网、知产、许可、年报、招聘，以及法人与主要股东关联信用…`
    )
    const deepResp = await runSearch(deepQueries)

    const allResults = [...identifyResults, ...deepResp.results]
    progress(`搜索完成，共获取 ${allResults.length} 条原始数据`)

    return {
        results: allResults,
        companyInfo: verifiedInfo,
        provider: deepResp.provider
    }
}

/** 阶段二：对提供的搜索结果执行 AI 分析，生成报告 */
async function analyzePhase(
    creditCode: string,
    companyName: string,
    results: import('./searcher.js').SearchResult[],
    onProgress?: (msg: string) => void
) {
    const progress = (msg: string) => {
        logger.debug('[Fetch] progress', { message: msg })
        onProgress?.(msg)
    }

    const apiKey = process.env.DASHSCOPE_API_KEY
    if (!apiKey || apiKey === 'your_api_key_here') {
        progress(
            '⚠️ 警告：未配置 DASHSCOPE_API_KEY，AI 分析将跳过，报告内容为默认占位值'
        )
    }

    // 增加全局超时，防止整个分析流卡死
    const analyzeTask = async () => {
        progress(`AI 提取公司基础信息中（共 ${results.length} 条数据）…`)
        const fullInfo = await extractCompanyInfo(
            creditCode,
            companyName,
            results
        )

        progress(`AI 提取事件时间线中…`)
        const events = await extractEvents(companyName, creditCode, results)

        progress(`提取完成（${events.length} 条事件），生成合作评估报告…`)
        const assessment = await generateAssessment(fullInfo, events)

        const citationCount = results.filter(
            (r) => r.url && r.url.length > 0
        ).length
        progress(`报告生成完成！共获取 ${citationCount} 条真实网页引用。`)

        return {
            creditCode,
            companyInfo: fullInfo,
            events,
            assessment,
            searchProvider: 'browser' as const,
            citationCount,
            searchRecords: JSON.stringify(results),
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
        }
    }

    // 使用 Promise.race 增加简单的异步超时包装
    // 实际超时由外层 SSE 逻辑控制，这里防止单个复杂 AI 调用无限阻塞
    const measureTime = (ms: number) =>
        new Promise<CoopAssessment>((_, reject) =>
            setTimeout(() => reject(new Error('AI 全局超时')), ms)
        )
    return await Promise.race([
        analyzeTask(),
        measureTime(getFlowTimeoutMs() + 5000)
    ])
}

/* ══════════════════════════
   GET /api/company/:code/search
   阶段一：仅搜索，返回原始结果供前端审核
   ?name=公司名称（必填）&stream=1（SSE模式）
══════════════════════════ */
app.get('/api/company/:code/search', async (req, res) => {
    const useSSE = req.query.stream === '1'
    const companyName = String(req.query.name ?? '').trim()

    const errReply = (status: number, msg: string) => {
        if (useSSE) {
            res.setHeader('Content-Type', 'text/event-stream')
            res.write(
                `data: ${JSON.stringify({ type: 'error', message: msg })}\n\n`
            )
            res.end()
        } else {
            res.status(status).json({ error: msg })
        }
    }

    try {
        const code = normalizeCreditCode(req.params.code)
        const validation = validateCreditCode(code)
        if (!validation.valid) {
            errReply(400, validation.error!)
            return
        }
        if (!companyName) {
            errReply(400, '请填写企业名称')
            return
        }

        if (!useSSE) {
            const { results, companyInfo } = await searchPhase(
                code,
                companyName
            )
            res.json({ results, companyInfo })
            return
        }

        res.setHeader('Content-Type', 'text/event-stream')
        res.setHeader('Cache-Control', 'no-cache')
        res.setHeader('Connection', 'keep-alive')
        res.flushHeaders()

        const sendEvent = (data: unknown) => {
            if (!res.writableEnded) {
                try {
                    res.write(`data: ${JSON.stringify(data)}\n\n`)
                } catch {
                    /* 连接已断，忽略 */
                }
            }
        }

        const { results, companyInfo } = await searchPhase(
            code,
            companyName,
            (msg) => {
                sendEvent({ type: 'progress', message: msg })
            }
        )
        sendEvent({ type: 'search_done', results, companyInfo })
        if (!res.writableEnded) res.end()
    } catch (err) {
        logger.error('/api/company/search 错误', { error: (err as Error).message, requestId: res.locals.requestId })
        if (useSSE) {
            res.write(
                `data: ${JSON.stringify({ type: 'error', message: (err as Error).message })}\n\n`
            )
            res.end()
        } else {
            res.status(500).json({ error: (err as Error).message })
        }
    }
})

/* ══════════════════════════
   POST /api/company/:code/analyze
   阶段二：对用户审核后的结果执行 AI 分析，生成报告
   ?name=公司名称（必填）&stream=1（SSE模式）
   Body: { results: SearchResult[] }
══════════════════════════ */
app.post('/api/company/:code/analyze', async (req, res) => {
    const useSSE = req.query.stream === '1'
    const companyName = String(req.query.name ?? '').trim()

    const errReply = (status: number, msg: string) => {
        if (useSSE) {
            res.setHeader('Content-Type', 'text/event-stream')
            res.write(
                `data: ${JSON.stringify({ type: 'error', message: msg })}\n\n`
            )
            res.end()
        } else {
            res.status(status).json({ error: msg })
        }
    }

    try {
        const code = normalizeCreditCode(req.params.code)
        const validation = validateCreditCode(code)
        if (!validation.valid) {
            errReply(400, validation.error!)
            return
        }
        if (!companyName) {
            errReply(400, '请填写企业名称')
            return
        }

        const results = req.body?.results
        if (!Array.isArray(results) || results.length === 0) {
            errReply(400, '请提供搜索结果数据（results 不能为空）')
            return
        }

        // 添加路由级别日志
        logger.debug('访问路由: POST /api/company/:code/analyze', { code, requestId: res.locals.requestId })

        if (JSON.stringify(results).length > 5000000) {
            logger.warn('接收到的数据体可能过大', { bytes: JSON.stringify(results).length, requestId: res.locals.requestId })
        }

        if (!useSSE) {
            const database = await ensureDb()
            const report = await analyzePhase(code, companyName, results)
            const existing = getReportByCode(database, code)
            if (existing) updateReport(database, report)
            else saveReport(database, report)
            res.json({ report, fromCache: false })
            return
        }

        res.setHeader('Content-Type', 'text/event-stream')
        res.setHeader('Cache-Control', 'no-cache')
        res.setHeader('Connection', 'keep-alive')
        res.setHeader('X-Accel-Buffering', 'no')
        res.flushHeaders()

        const flowTimeoutMs = getFlowTimeoutMs()
        const sendEvent = (data: unknown) => {
            if (!res.writableEnded) {
                try {
                    res.write(`data: ${JSON.stringify(data)}\n\n`)
                } catch {
                    /* 连接已断，忽略 */
                }
            }
        }

        // 每 15 秒发一次心跳，防止 Vite proxy / 浏览器因空闲超时关闭连接
        const heartbeat = setInterval(
            () => sendEvent({ type: 'heartbeat' }),
            15_000
        )
        const flowTimeout = setTimeout(() => {
            clearInterval(heartbeat)
            sendEvent({
                type: 'error',
                message: `分析超时（>${Math.round(flowTimeoutMs / 1000)}秒），已终止本次连接。请检查代理/网络与服务端日志后重试。`
            })
            if (!res.writableEnded) res.end()
        }, flowTimeoutMs)

        let closed = false
        req.on('close', () => {
            closed = true
            clearInterval(heartbeat)
            clearTimeout(flowTimeout)
        })

        try {
            const report = await analyzePhase(
                code,
                companyName,
                results,
                (msg) => {
                    if (!closed) sendEvent({ type: 'progress', message: msg })
                }
            )
            clearInterval(heartbeat)
            clearTimeout(flowTimeout)
            // 先把结果发给前端，再保存 DB——避免 DB 写磁盘耗时阻塞 done 事件
            logger.debug('发送 done 事件', { writableEnded: res.writableEnded, requestId: res.locals.requestId })
            sendEvent({ type: 'done', report, fromCache: false })
            if (!res.writableEnded) res.end()
            logger.debug('响应已关闭', { requestId: res.locals.requestId })
            // DB 保存在响应已结束后异步进行，错误只记录不影响前端
            try {
                const database = await ensureDb()
                const existing = getReportByCode(database, code)
                if (existing) updateReport(database, report)
                else saveReport(database, report)
                logger.info('DB 保存成功', { requestId: res.locals.requestId })
            } catch (dbErr) {
                logger.error('DB 保存失败（不影响前端）', { requestId: res.locals.requestId, error: (dbErr as Error).message })
            }
        } catch (innerErr) {
            clearInterval(heartbeat)
            clearTimeout(flowTimeout)
            throw innerErr
        }
    } catch (err) {
        logger.error('/api/company/analyze 错误', { requestId: res.locals.requestId, error: (err as Error).message })
        if (req && (req as any).closed) return // Ignore if connection is already closed
        if (res.writableEnded) return // Ignore if response is already finished
        if (useSSE) {
            if (!res.headersSent) {
                res.setHeader('Content-Type', 'text/event-stream')
                res.setHeader('X-Accel-Buffering', 'no')
            }
            try {
                res.write(
                    `data: ${JSON.stringify({ type: 'error', message: (err as Error).message })}\n\n`
                )
                res.end()
            } catch (writeErr) {
                logger.warn('Failed to write error to SSE stream', { requestId: res.locals.requestId, error: (writeErr as Error).message })
            }
        } else {
            if (!res.headersSent) {
                res.status(500).json({ error: (err as Error).message })
            }
        }
    }
})

/* ══════════════════════════
   GET /api/company/:code
   历史版本的单步骤旧接口或兜底查询
   ?name=公司名称（必填）&stream=1（SSE模式）
══════════════════════════ */
app.get('/api/company/:code', async (req, res) => {
    const useSSE = req.query.stream === '1'
    const companyName = String(req.query.name ?? '').trim()

    const errReply = (status: number, msg: string) => {
        if (useSSE) {
            res.setHeader('Content-Type', 'text/event-stream')
            res.setHeader('X-Accel-Buffering', 'no')
            res.write(
                `data: ${JSON.stringify({ type: 'error', message: msg })}\n\n`
            )
            res.end()
        } else {
            res.status(status).json({ error: msg })
        }
    }

    try {
        const code = normalizeCreditCode(req.params.code)
        const validation = validateCreditCode(code)
        if (!validation.valid) {
            errReply(400, validation.error!)
            return
        }
        if (!companyName) {
            errReply(
                400,
                '请填写企业名称，名称和信用代码必须同时提供才能保证查询准确性'
            )
            return
        }

        const database = await ensureDb()
        const cached = getReportByCode(database, code)
        if (cached) {
            if (useSSE) {
                res.setHeader('Content-Type', 'text/event-stream')
                res.write(
                    `data: ${JSON.stringify({ type: 'done', report: cached, fromCache: true })}\n\n`
                )
                res.end()
            } else {
                res.json({ report: cached, fromCache: true })
            }
            return
        }

        if (!useSSE) {
            const report = await fetchCompanyData(code, companyName)
            saveReport(database, report)
            res.json({ report, fromCache: false })
            return
        }

        res.setHeader('Content-Type', 'text/event-stream')
        res.setHeader('Cache-Control', 'no-cache')
        res.setHeader('Connection', 'keep-alive')
        res.flushHeaders()

        const flowTimeoutMs = getFlowTimeoutMs()
        let closed = false
        req.on('close', () => {
            closed = true
        })
        const sendProgress = (msg: string) => {
            if (!closed && !res.writableEnded) {
                try {
                    res.write(
                        `data: ${JSON.stringify({ type: 'progress', message: msg })}\n\n`
                    )
                } catch {
                    closed = true
                }
            }
        }

        // Heartbeat ensures some proxies/browsers won't drop the SSE connection.
        const heartbeat = setInterval(() => {
            if (!closed && !res.writableEnded) {
                try {
                    res.write(
                        `data: ${JSON.stringify({ type: 'heartbeat' })}\n\n`
                    )
                } catch {
                    closed = true
                }
            }
        }, 15_000)

        const flowTimeout = setTimeout(() => {
            clearInterval(heartbeat)
            if (!closed && !res.writableEnded) {
                try {
                    res.write(
                        `data: ${JSON.stringify({
                            type: 'error',
                            message: `查询超时（>${Math.round(flowTimeoutMs / 1000)}秒），已终止本次连接。请检查代理/网络与服务端日志后重试。`
                        })}\n\n`
                    )
                    res.end()
                } catch {
                    closed = true
                }
            }
        }, flowTimeoutMs)

        let report: Awaited<ReturnType<typeof fetchCompanyData>> | null = null
        try {
            report = await fetchCompanyData(code, companyName, sendProgress)
        } finally {
            clearInterval(heartbeat)
            clearTimeout(flowTimeout)
        }

        if (!closed && !res.writableEnded && report) {
            try {
                // Send done first, then persist asynchronously (disk can be slow in prod).
                res.write(
                    `data: ${JSON.stringify({ type: 'done', report, fromCache: false })}\n\n`
                )
                res.end()
            } catch {
                closed = true
            }
        }

        if (report) {
            try {
                saveReport(database, report)
            } catch (dbErr) {
                logger.error('DB 保存失败（不影响前端）', { requestId: res.locals.requestId, error: (dbErr as Error).message })
            }
        }
    } catch (err) {
        logger.error('/api/company 错误', { requestId: res.locals.requestId, error: (err as Error).message })
        if (useSSE) {
            if (!res.writableEnded) {
                try {
                    res.write(
                        `data: ${JSON.stringify({ type: 'error', message: (err as Error).message })}\n\n`
                    )
                    res.end()
                } catch {
                    /* ignore */
                }
            }
        } else {
            res.status(500).json({ error: (err as Error).message })
        }
    }
})

/* ══════════════════════════
   POST /api/company/:code/refresh
   强制重新搜索（支持 SSE）
   ?name=公司名称（必填）&stream=1
══════════════════════════ */
app.post('/api/company/:code/refresh', async (req, res) => {
    const useSSE = req.query.stream === '1'
    const companyName = String(req.query.name ?? '').trim()

    const errReply = (status: number, msg: string) => {
        if (useSSE) {
            res.setHeader('Content-Type', 'text/event-stream')
            res.write(
                `data: ${JSON.stringify({ type: 'error', message: msg })}\n\n`
            )
            res.end()
        } else {
            res.status(status).json({ error: msg })
        }
    }

    try {
        const code = normalizeCreditCode(req.params.code)
        const validation = validateCreditCode(code)
        if (!validation.valid) {
            errReply(400, validation.error!)
            return
        }
        if (!companyName) {
            errReply(400, '刷新时请提供企业名称')
            return
        }

        if (!useSSE) {
            const database = await ensureDb()
            const report = await fetchCompanyData(code, companyName)
            const existing = getReportByCode(database, code)
            if (existing) updateReport(database, report)
            else saveReport(database, report)
            res.json({ report, fromCache: false })
            return
        }

        res.setHeader('Content-Type', 'text/event-stream')
        res.setHeader('Cache-Control', 'no-cache')
        res.setHeader('Connection', 'keep-alive')
        res.setHeader('X-Accel-Buffering', 'no')
        res.flushHeaders()

        let closed = false
        req.on('close', () => {
            closed = true
        })
        const sendProgress = (msg: string) => {
            if (!closed && !res.writableEnded) {
                try {
                    res.write(
                        `data: ${JSON.stringify({ type: 'progress', message: msg })}\n\n`
                    )
                } catch {
                    closed = true
                }
            }
        }

        const database2 = await ensureDb()
        const report = await fetchCompanyData(code, companyName, sendProgress)
        const existing = getReportByCode(database2, code)
        if (existing) updateReport(database2, report)
        else saveReport(database2, report)
        if (!closed && !res.writableEnded) {
            try {
                res.write(
                    `data: ${JSON.stringify({ type: 'done', report, fromCache: false })}\n\n`
                )
                res.end()
            } catch {
                /* client disconnected */
            }
        }
    } catch (err) {
        logger.error('/api/company/refresh 错误', { requestId: res.locals.requestId, error: (err as Error).message })
        if (useSSE) {
            if (!res.writableEnded) {
                try {
                    res.write(
                        `data: ${JSON.stringify({ type: 'error', message: (err as Error).message })}\n\n`
                    )
                    res.end()
                } catch {
                    /* ignore */
                }
            }
        } else {
            res.status(500).json({ error: (err as Error).message })
        }
    }
})

/* ══════════════════════════
   DELETE /api/company/:code
   删除缓存报告
══════════════════════════ */
app.delete('/api/company/:code', async (req, res) => {
    try {
        const code = normalizeCreditCode(req.params.code)
        const database = await ensureDb()
        const existing = getReportByCode(database, code)
        if (!existing) {
            res.status(404).json({ error: '报告不存在' })
            return
        }
        deleteReport(database, code)
        res.json({ success: true })
    } catch (err) {
        res.status(500).json({ error: (err as Error).message })
    }
})

/* ══════════════════════════
   GET /api/company/:code/html-report
   返回 HTML 报告模板（供前端 PDF 导出）
══════════════════════════ */
app.get('/api/company/:code/html-report', async (req, res) => {
    try {
        const code = normalizeCreditCode(req.params.code)
        const database = await ensureDb()
        const report = getReportByCode(database, code)
        if (!report) {
            res.status(404).json({ error: '报告不存在，请先查询' })
            return
        }
        const html = generateHtmlReport(report)
        res.setHeader('Content-Type', 'text/html; charset=utf-8')
        res.send(html)
    } catch (err) {
        res.status(500).json({ error: (err as Error).message })
    }
})

/* ══════════════════════════
   GET /api/history
   查询历史记录列表
══════════════════════════ */
app.get('/api/history', async (_req, res) => {
    try {
        const database = await ensureDb()
        res.json({ history: listReports(database) })
    } catch (err) {
        res.status(500).json({ error: (err as Error).message })
    }
})

/* ══════════════════════════
   GET /api/health
══════════════════════════ */
app.get('/api/health', async (_req, res) => {
    try {
        await ensureDb()
        res.json({ status: 'ok', timestamp: new Date().toISOString() })
    } catch (err) {
        res.status(500).json({
            status: 'error',
            message: (err as Error).message
        })
    }
})

/* SPA fallback */
app.get('*', (_req, res) => {
    const indexPath = path.join(staticDir, 'index.html')
    if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath)
    } else {
        res.status(404).send('Not found — run `pnpm build` first')
    }
})

app.use(createErrorHandler(logger))

ensureDb()
    .then(() => {
        app.listen(PORT, '0.0.0.0', () => {
            const lanIp =
                Object.values(os.networkInterfaces())
                    .flat()
                    .find((i) => i?.family === 'IPv4' && !i.internal)
                    ?.address ?? '0.0.0.0'
            const cfg = getSearchEngineConfig()
            logger.info('企业信用智能查询工具已启动', { port: PORT, lanIp })
            logger.info('Search config', {
                engines: cfg.engines,
                timeoutMs: cfg.timeoutMs,
                maxResultsPerEngine: cfg.maxResultsPerEngine,
                proxyEnabled: Boolean(cfg.proxyServer)
            })
            logger.info('Flow timeout', { timeoutMs: getFlowTimeoutMs() })
            logger.info('访问地址', {
                local: `http://localhost:${PORT}`,
                lan: `http://${lanIp}:${PORT}`
            })
        })
    })
    .catch((err) => {
        logger.error('启动失败', { error: (err as Error).message })
        process.exit(1)
    })
