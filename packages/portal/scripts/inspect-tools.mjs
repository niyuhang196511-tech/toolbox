import initSqlJs from 'sql.js'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DB_PATH = path.resolve(__dirname, '../data/portal.db')

async function main() {
    const SQL = await initSqlJs()
    if (!fs.existsSync(DB_PATH)) {
        console.log('DB not found at', DB_PATH)
        process.exit(0)
    }
    const buf = fs.readFileSync(DB_PATH)
    const db = new SQL.Database(buf)
    const stmt = db.prepare(
        'SELECT id,name,enabled,config FROM tools ORDER BY sort_order ASC'
    )
    const rows = []
    while (stmt.step()) {
        const r = stmt.getAsObject()
        rows.push({
            id: r.id,
            name: r.name,
            enabled: Number(r.enabled),
            config: JSON.parse(String(r.config || '{}'))
        })
    }
    stmt.free()
    // load default tools
    const defaultFile = path.resolve(__dirname, '../../../tools.default.json')
    let defaults = []
    if (fs.existsSync(defaultFile)) {
        try {
            defaults = JSON.parse(fs.readFileSync(defaultFile, 'utf-8'))
        } catch (e) {
            console.error('failed to parse default tools', e.message)
        }
    }

    // merge like server.getTools
    const dbMap = new Map(rows.map((r) => [r.id, r]))
    const merged = defaults.map((d) =>
        dbMap.has(d.id) ? { ...d, ...dbMap.get(d.id) } : d
    )
    for (const r of rows) {
        if (!defaults.find((d) => d.id === r.id)) merged.push(r)
    }

    console.log('DB rows:')
    console.log(JSON.stringify(rows, null, 2))
    console.log('\nDefault tools:')
    console.log(JSON.stringify(defaults, null, 2))
    console.log('\nMerged tools:')
    console.log(JSON.stringify(merged, null, 2))
}

main().catch((err) => {
    console.error(err)
    process.exit(2)
})
