import 'dotenv/config'
import express from 'express'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import os from 'node:os'
import type { Database } from 'sql.js'
import { getDb, dbQuery } from './db.js'
import { parseIntent } from './qwen.js'
import { searchConsumables, getStats, getProvinces } from './search.js'
import { getDocumentContext } from './view.js'
import type { SearchIntent } from './types.js'
import { createLogger } from './logger.js'
import { requestIdMiddleware } from './middleware.request-id.js'
import { createErrorHandler } from './middleware.error-handler.js'

const logger = createLogger('fee-schedule')

process.on('unhandledRejection', (reason) => {
    logger.error('[Server] 未处理的 Promise 拒绝', { reason: String(reason) })
})
process.on('uncaughtException', (err) => {
    logger.error('[Server] 未捕获的异常', {
        message: err instanceof Error ? err.message : String(err)
    })
})

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const app = express()
const PORT = Number(process.env.PORT ?? 3000)

app.use(express.json())
app.use(requestIdMiddleware)
const staticDir = fs.existsSync(path.join(__dirname, '../dist'))
    ? path.join(__dirname, '../dist')
    : path.join(__dirname, '../public')
app.use(express.static(staticDir))

let db: Database | null = null

async function ensureDb(): Promise<Database> {
    if (!db) db = await getDb()
    return db
}

app.get('/api/search', async (req, res) => {
    const q = String(req.query.q ?? '').trim()
    const province = String(req.query.province ?? '').trim()
    const page = Math.max(1, Number(req.query.page ?? 1))
    const pageSize = Math.min(200, Math.max(10, Number(req.query.pageSize ?? 50)))

    if (!q && !province) {
        res.json({
            results: [],
            intent: {},
            total: 0,
            page: 1,
            pageSize,
            totalPages: 0,
            provinceCounts: {},
            error: '请输入查询内容或选择省份'
        })
        return
    }

    try {
        const database = await ensureDb()
        let intent: SearchIntent

        if (q) {
            intent = await parseIntent(q)
        } else {
            intent = {
                province: '',
                code: '',
                name: '',
                category: '',
                keywords: []
            }
        }

        const response = searchConsumables(database, intent, {
            page,
            pageSize,
            provinceFilter: province || undefined
        })

        res.json({ ...response, intent })
    } catch (err) {
        logger.error('/api/search 错误', {
            error: (err as Error).message,
            requestId: res.locals.requestId
        })
        res.status(500).json({
            error: '查询失败，请稍后重试',
            details: (err as Error).message
        })
    }
})

app.get('/api/stats', async (_req, res) => {
    try {
        const database = await ensureDb()
        res.json(getStats(database))
    } catch (err) {
        res.status(500).json({ error: (err as Error).message })
    }
})

app.get('/api/provinces', async (_req, res) => {
    try {
        const database = await ensureDb()
        res.json({ provinces: getProvinces(database) })
    } catch (err) {
        res.status(500).json({ error: (err as Error).message })
    }
})

app.get('/api/health', async (_req, res) => {
    try {
        const database = await ensureDb()
        const { total } = getStats(database)
        res.json({ status: 'ok', totalRecords: total })
    } catch (err) {
        res.status(500).json({
            status: 'error',
            message: (err as Error).message
        })
    }
})

const DATA_ROOT = path.resolve(
    __dirname,
    '..',
    process.env.DATA_DIR ?? '各省可单独收费耗材目录'
)

app.get('/files/:province/*', (req, res) => {
    const province = decodeURIComponent(req.params.province)
    const rest = decodeURIComponent((req.params as Record<string, string>)[0] ?? '')
    const filePath = path.join(DATA_ROOT, province, rest)
    if (!filePath.startsWith(DATA_ROOT)) {
        res.status(403).send('Forbidden')
        return
    }
    if (!fs.existsSync(filePath)) {
        res.status(404).send('File not found')
        return
    }
    res.download(filePath, path.basename(filePath))
})

app.get('/api/view/:id', async (req, res) => {
    try {
        const id = Number(req.params.id)
        if (!id) {
            res.status(400).json({ error: '无效 id' })
            return
        }
        const database = await ensureDb()
        const rows = dbQuery<{
            id: number
            province: string
            source_file: string
            source_row: number
            raw_text: string
            code: string
            name: string
        }>(
            database,
            'SELECT id, province, source_file, source_row, raw_text, code, name FROM consumables WHERE id = ?',
            [id]
        )
        if (!rows.length) {
            res.status(404).json({ error: '记录不存在' })
            return
        }
        const ctx = await getDocumentContext(rows[0])
        res.json(ctx)
    } catch (err) {
        logger.error('/api/view 错误', {
            error: (err as Error).message,
            requestId: res.locals.requestId
        })
        res.status(500).json({ error: (err as Error).message })
    }
})

app.get('*', (_req, res) => {
    const indexPath = path.join(staticDir, 'index.html')
    if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath)
    } else {
        res.status(404).send('Not found — run `npm run build` first')
    }
})

app.use(createErrorHandler(logger))

ensureDb()
    .then(() => {
        app.listen(PORT, '0.0.0.0', () => {
            const lanIp =
                Object.values(os.networkInterfaces())
                    .flat()
                    .find((i) => i?.family === 'IPv4' && !i.internal)?.address ?? '0.0.0.0'

            logger.info('医保耗材目录检索系统已启动', { port: PORT, lanIp })
            logger.info('本机访问地址', { url: `http://localhost:${PORT}` })
            logger.info('局域网访问地址', { url: `http://${lanIp}:${PORT}` })
        })
    })
    .catch((err) => {
        logger.error('启动失败', { error: (err as Error).message })
        process.exit(1)
    })
