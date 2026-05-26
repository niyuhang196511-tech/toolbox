import 'dotenv/config'
import express from 'express'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import os from 'node:os'
import type { Database } from 'sql.js'
import { getDb } from './db.js'
import {
    getTools,
    getToolById,
    createTool,
    updateTool,
    deleteTool
} from './registry.js'
import { registerToolProxy } from './proxy.js'

import {
    error as logError,
    info as logInfo,
    warn as logWarn
} from './logger.js'
import { requestIdMiddleware } from './middleware.request-id.js'
import { createErrorHandler } from './middleware.error-handler.js'
process.on('unhandledRejection', (reason) =>
    logError('[Portal] 未处理 Promise:', reason as any)
)
process.on('uncaughtException', (err) =>
    logError('[Portal] 未捕获异常:', err as any)
)

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const app = express()
const PORT = Number(process.env.PORT ?? 3000)
const isDev = process.env.NODE_ENV !== 'production'

app.use(express.json({ limit: '50mb' }))
app.use(requestIdMiddleware)

// Serve Vite build output
const staticDir = fs.existsSync(path.join(__dirname, '../dist'))
    ? path.join(__dirname, '../dist')
    : path.join(__dirname, '../frontend/public')
app.use(express.static(staticDir))

let db: Database | null = null
async function ensureDb(): Promise<Database> {
    if (!db) db = await getDb()
    return db
}

/* ════════════════════════════════════════
   Tools routes（无需身份验证）
════════════════════════════════════════ */

// GET /api/tools — 返回所有启用的工具列表
app.get('/api/tools', async (_req, res) => {
    try {
        const database = await ensureDb()
        const tools = getTools(database).filter((t) => t.enabled)
        res.json({ tools })
    } catch (err) {
        res.status(500).json({ error: (err as Error).message })
    }
})

// GET /api/tools/all — 获取所有工具（含禁用）
app.get('/api/tools/all', async (_req, res) => {
    try {
        const database = await ensureDb()
        res.json({ tools: getTools(database) })
    } catch (err) {
        res.status(500).json({ error: (err as Error).message })
    }
})

// POST /api/tools — 创建工具
app.post('/api/tools', async (req, res) => {
    try {
        const database = await ensureDb()
        const tool = req.body
        if (!tool.id || !tool.name || !tool.type) {
            res.status(400).json({ error: 'id / name / type 为必填项' })
            return
        }
        if (getToolById(database, tool.id)) {
            res.status(409).json({ error: `工具 id "${tool.id}" 已存在` })
            return
        }
        createTool(database, {
            id: tool.id,
            name: tool.name,
            description: tool.description ?? '',
            icon: tool.icon ?? '🔧',
            category: tool.category ?? '通用',
            type: tool.type,
            config: tool.config ?? {},
            roles: tool.roles ?? [],
            enabled: tool.enabled ?? true,
            order: tool.order ?? 99
        })
        if (
            ['builtin', 'local-service'].includes(tool.type) &&
            tool.config?.port
        ) {
            const targetPort = isDev
                ? (tool.config.devPort ?? tool.config.port)
                : tool.config.port
            registerToolProxy(app, getToolById(database, tool.id)!, targetPort)
        }
        res.status(201).json({ message: '工具已创建' })
    } catch (err) {
        res.status(500).json({ error: (err as Error).message })
    }
})

// PUT /api/tools/:id — 更新工具
app.put('/api/tools/:id', async (req, res) => {
    try {
        const database = await ensureDb()
        const { id } = req.params
        updateTool(database, id, req.body)
        res.json({ message: '工具已更新' })
    } catch (err) {
        res.status(500).json({ error: (err as Error).message })
    }
})

// DELETE /api/tools/:id — 删除工具（只能删除 DB 中的工具）
app.delete('/api/tools/:id', async (req, res) => {
    try {
        const database = await ensureDb()
        const { id } = req.params
        const tool = getToolById(database, id)
        if (tool?.source === 'default') {
            res.status(400).json({
                error: '内置工具不可删除，只能禁用（enabled=false）'
            })
            return
        }
        deleteTool(database, id)
        res.json({ message: '工具已删除' })
    } catch (err) {
        res.status(500).json({ error: (err as Error).message })
    }
})

/* ════════════════════════════════════════
   Health check
════════════════════════════════════════ */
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

/* ════════════════════════════════════════
   SPA fallback
════════════════════════════════════════ */
app.get('*', (_req, res, next) => {
    // /tool/* 路径由代理中间件处理（代理在 bootstrap 中注册，位于本 fallback 之后），
    // 必须调用 next() 否则 SPA fallback 会拦截所有代理请求，返回 index.html（MIME 错误）。
    if (_req.path.startsWith('/tool/')) return next()
    const indexPath = path.join(staticDir, 'index.html')
    if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath)
    } else {
        res.status(404).send('Not found — run `pnpm build` first')
    }
})

app.use(createErrorHandler({ error: logError }))

/* ════════════════════════════════════════
   Bootstrap
════════════════════════════════════════ */
ensureDb()
    .then(async (database) => {
        // 注册内置工具代理（dev 模式用 devPort，生产模式用 port）
        const tools = getTools(database)
        for (const tool of tools) {
            if (
                ['builtin', 'local-service'].includes(tool.type) &&
                tool.config.port
            ) {
                const targetPort = isDev
                    ? (tool.config.devPort ?? tool.config.port)
                    : tool.config.port
                registerToolProxy(app, tool, targetPort)
            }
        }

        app.listen(PORT, '0.0.0.0', () => {
            const lanIp =
                Object.values(os.networkInterfaces())
                    .flat()
                    .find((i) => i?.family === 'IPv4' && !i.internal)
                    ?.address ?? '0.0.0.0'

            logInfo('\n🧰 工具箱门户已启动')
            logInfo(`📡 本机访问: http://localhost:${PORT}`)
            logInfo(`🌐 局域网:   http://${lanIp}:${PORT}`)
            logInfo(
                `\n已注册工具: ${tools.filter((t) => t.enabled).length} 个\n`
            )
        })
    })
    .catch((err) => {
        logError('[Portal] 启动失败', { error: (err as Error).message })
        process.exit(1)
    })
