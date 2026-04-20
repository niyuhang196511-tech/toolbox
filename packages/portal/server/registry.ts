import 'dotenv/config'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Database } from 'sql.js'
import type { ToolEntry } from './types.js'
const isDev = process.env.NODE_ENV !== 'production'
import { dbQuery, dbRun } from './db.js'
import { info, warn, error, debug } from './logger.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

/** 读取 tools.default.json 中的内置工具（更鲁棒：尝试多个候选路径） */
function loadDefaultTools(): ToolEntry[] {
    const candidates: string[] = []
    if (process.env.TOOLS_DEFAULT_FILE)
        candidates.push(path.resolve(process.env.TOOLS_DEFAULT_FILE))
    // usual location when running from packages/portal/server
    candidates.push(path.resolve(__dirname, '../../../tools.default.json'))
    // when script is run from repo root
    candidates.push(path.resolve(process.cwd(), 'tools.default.json'))
    // possible packaged locations (public/dist)
    candidates.push(
        path.resolve(__dirname, '../frontend/public/tools.default.json')
    )
    candidates.push(path.resolve(__dirname, '../dist/tools.default.json'))

    for (const p of candidates) {
        try {
            if (fs.existsSync(p)) {
                const raw = fs.readFileSync(p, 'utf-8')
                const tools = JSON.parse(raw) as ToolEntry[]
                info(`[Registry] loaded default tools from ${p}`)
                return tools.map((t) => ({ ...t, source: 'default' as const }))
            }
        } catch (err) {
            warn(`[Registry] 尝试读取 ${p} 失败: ${(err as Error).message}`)
        }
    }

    warn('[Registry] 未找到 tools.default.json（尝试过多个候选路径）')
    return []
}

/** 读取数据库中的动态工具 */
function loadDbTools(db: Database): ToolEntry[] {
    const rows = dbQuery<{
        id: string
        name: string
        description: string
        icon: string
        category: string
        type: string
        config: string
        roles: string
        enabled: number
        sort_order: number
    }>(db, 'SELECT * FROM tools ORDER BY sort_order ASC')

    return rows.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        icon: r.icon,
        category: r.category,
        type: r.type as ToolEntry['type'],
        config: JSON.parse(r.config),
        roles: JSON.parse(r.roles),
        enabled: r.enabled === 1,
        order: r.sort_order,
        source: 'db' as const
    }))
}

/**
 * 由服务端计算工具的 iframe/embed URL。
 * - builtin / local-service: 统一使用相对代理路径 /tool/:id/，无论 dev/prod。
 *   portal 代理已按运行模式将该路径转发到正确端口（dev→devPort, prod→port），
 *   使用相对路径可确保局域网访问正常。
 * - iframe / redirect: 直接用 config.url
 */
function computeIframeUrl(tool: ToolEntry): string | undefined {
    if (tool.type === 'builtin' || tool.type === 'local-service') {
        // 开发模式：直接指向 Vite dev server，避免绝对路径资源（/src/main.ts 等）
        // 被 portal SPA fallback 拦截而返回 text/html 导致 MIME 错误
        if (isDev && tool.config?.devPort) {
            return `http://localhost:${tool.config.devPort}/`
        }
        return `/tool/${tool.id}/`
    }
    if (tool.type === 'iframe' || tool.type === 'redirect') {
        return tool.config.url
    }
    return undefined
}

/**
 * 合并策略：DB 中同 id 的条目覆盖 default 中对应字段；
 * DB 独有条目追加；default 独有条目保留。
 */
export function getTools(db: Database): ToolEntry[] {
    const defaults = loadDefaultTools()
    const dbTools = loadDbTools(db)
    const dbMap = new Map(dbTools.map((t) => [t.id, t]))

    const merged: ToolEntry[] = defaults.map((t) =>
        dbMap.has(t.id) ? { ...t, ...dbMap.get(t.id)! } : t
    )

    // 追加 DB 中 default 里没有的工具
    for (const t of dbTools) {
        if (!defaults.find((d) => d.id === t.id)) {
            merged.push(t)
        }
    }

    return merged
        .sort((a, b) => a.order - b.order)
        .map((t) => ({ ...t, iframeUrl: computeIframeUrl(t) }))
}

export function getToolById(db: Database, id: string): ToolEntry | null {
    return getTools(db).find((t) => t.id === id) ?? null
}

export function createTool(
    db: Database,
    tool: Omit<ToolEntry, 'source'>
): void {
    dbRun(
        db,
        `
    INSERT INTO tools (id, name, description, icon, category, type, config, roles, enabled, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `,
        [
            tool.id,
            tool.name,
            tool.description,
            tool.icon,
            tool.category,
            tool.type,
            JSON.stringify(tool.config),
            JSON.stringify(tool.roles),
            tool.enabled ? 1 : 0,
            tool.order
        ]
    )
}

export function updateTool(
    db: Database,
    id: string,
    patch: Partial<Omit<ToolEntry, 'id' | 'source'>>
): void {
    const fields: string[] = []
    const values: unknown[] = []

    if (patch.name !== undefined) {
        fields.push('name = ?')
        values.push(patch.name)
    }
    if (patch.description !== undefined) {
        fields.push('description = ?')
        values.push(patch.description)
    }
    if (patch.icon !== undefined) {
        fields.push('icon = ?')
        values.push(patch.icon)
    }
    if (patch.category !== undefined) {
        fields.push('category = ?')
        values.push(patch.category)
    }
    if (patch.type !== undefined) {
        fields.push('type = ?')
        values.push(patch.type)
    }
    if (patch.config !== undefined) {
        fields.push('config = ?')
        values.push(JSON.stringify(patch.config))
    }
    if (patch.roles !== undefined) {
        fields.push('roles = ?')
        values.push(JSON.stringify(patch.roles))
    }
    if (patch.enabled !== undefined) {
        fields.push('enabled = ?')
        values.push(patch.enabled ? 1 : 0)
    }
    if (patch.order !== undefined) {
        fields.push('sort_order = ?')
        values.push(patch.order)
    }

    if (!fields.length) return
    values.push(id)
    dbRun(db, `UPDATE tools SET ${fields.join(', ')} WHERE id = ?`, values)
}

export function deleteTool(db: Database, id: string): void {
    dbRun(db, 'DELETE FROM tools WHERE id = ?', [id])
}
