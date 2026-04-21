import 'dotenv/config'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import initSqlJs from 'sql.js'
import type { Database } from 'sql.js'
import type { CompanyReport } from './types.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

let _db: Database | null = null

function getDbPath(): string {
    const dbPath = process.env.DB_PATH ?? 'data/company_reports.db'
    return path.isAbsolute(dbPath)
        ? dbPath
        : path.resolve(__dirname, '..', dbPath)
}

export async function getDb(): Promise<Database> {
    if (_db) return _db

    const SQL = await initSqlJs()
    const dbPath = getDbPath()

    // 确保目录存在
    fs.mkdirSync(path.dirname(dbPath), { recursive: true })

    if (fs.existsSync(dbPath)) {
        const fileBuffer = fs.readFileSync(dbPath)
        _db = new SQL.Database(fileBuffer)
    } else {
        _db = new SQL.Database()
    }

    initSchema(_db)
    return _db
}

function initSchema(db: Database): void {
    db.run(`
        CREATE TABLE IF NOT EXISTS company_reports (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            credit_code     TEXT    UNIQUE NOT NULL,
            company_name    TEXT,
            data            TEXT,
            events          TEXT,
            assessment      TEXT,
            search_records  TEXT,
            search_provider TEXT,
            created_at      TEXT,
            updated_at      TEXT
        )
    `)

    try {
        db.run('ALTER TABLE company_reports ADD COLUMN search_records TEXT')
    } catch {
        /* ignore */
    }
    try {
        db.run('ALTER TABLE company_reports ADD COLUMN search_provider TEXT')
    } catch {
        /* ignore */
    }

    persistDb(db)
}

export function persistDb(db: Database): void {
    try {
        const data = db.export()
        const buffer = Buffer.from(data)
        fs.writeFileSync(getDbPath(), buffer)
    } catch (err) {
        console.warn('[DB] 持久化失败:', (err as Error).message)
    }
}

export function getReportByCode(
    db: Database,
    creditCode: string
): CompanyReport | null {
    const stmt = db.prepare(
        'SELECT * FROM company_reports WHERE credit_code = ?'
    )
    stmt.bind([creditCode])
    if (stmt.step()) {
        const row = stmt.getAsObject() as Record<string, unknown>
        stmt.free()
        return rowToReport(row)
    }
    stmt.free()
    return null
}

export function saveReport(
    db: Database,
    report: Omit<CompanyReport, 'id'>
): void {
    const now = new Date().toISOString()
    db.run(
        `INSERT INTO company_reports
            (credit_code, company_name, data, events, assessment, search_records, search_provider, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            report.creditCode,
            report.companyInfo.name,
            JSON.stringify(report.companyInfo),
            JSON.stringify(report.events),
            JSON.stringify(report.assessment),
            JSON.stringify(report.searchRecords ?? []),
            report.searchProvider,
            now,
            now
        ]
    )
    persistDb(db)
}

export function updateReport(
    db: Database,
    report: Omit<CompanyReport, 'id'>
): void {
    const now = new Date().toISOString()
    db.run(
        `UPDATE company_reports SET
            company_name    = ?,
            data            = ?,
            events          = ?,
            assessment      = ?,
            search_records  = ?,
            search_provider = ?,
            updated_at      = ?
         WHERE credit_code = ?`,
        [
            report.companyInfo.name,
            JSON.stringify(report.companyInfo),
            JSON.stringify(report.events),
            JSON.stringify(report.assessment),
            JSON.stringify(report.searchRecords ?? []),
            report.searchProvider,
            now,
            report.creditCode
        ]
    )
    persistDb(db)
}

export function deleteReport(db: Database, creditCode: string): void {
    db.run('DELETE FROM company_reports WHERE credit_code = ?', [creditCode])
    persistDb(db)
}

export function listReports(
    db: Database
): Array<{ creditCode: string; companyName: string; updatedAt: string }> {
    const results: Array<{
        creditCode: string
        companyName: string
        updatedAt: string
    }> = []
    const stmt = db.prepare(
        'SELECT credit_code, company_name, updated_at FROM company_reports ORDER BY updated_at DESC'
    )
    while (stmt.step()) {
        const row = stmt.getAsObject() as Record<string, unknown>
        results.push({
            creditCode: String(row.credit_code ?? ''),
            companyName: String(row.company_name ?? ''),
            updatedAt: String(row.updated_at ?? '')
        })
    }
    stmt.free()
    return results
}

function rowToReport(row: Record<string, unknown>): CompanyReport {
    return {
        id: row.id as number,
        creditCode: String(row.credit_code ?? ''),
        companyInfo: safeJson(row.data, {
            name: '未知',
            creditCode: String(row.credit_code ?? '')
        }),
        events: safeJson(row.events, []),
        assessment: safeJson(row.assessment, {
            riskLevel: 'unknown',
            riskScore: 50,
            recommended: false,
            summary: '',
            riskPoints: [],
            highlights: [],
            suggestion: ''
        }),
        searchRecords: safeJson(row.search_records, []),
        searchProvider: String(row.search_provider ?? ''),
        createdAt: String(row.created_at ?? ''),
        updatedAt: String(row.updated_at ?? '')
    }
}

function safeJson<T>(raw: unknown, fallback: T): T {
    if (raw === null || raw === undefined || raw === '') return fallback
    try {
        const parsed = JSON.parse(String(raw))
        return parsed === null ? fallback : (parsed as T)
    } catch {
        return fallback
    }
}
