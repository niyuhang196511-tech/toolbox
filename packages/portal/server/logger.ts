import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// If PORTAL_LOG_FILE is set, use it. Otherwise default to a local logs/ file
// when running in production so pnpm start without env vars still produces logs.
const LOG_FILE =
    process.env.PORTAL_LOG_FILE ||
    (process.env.NODE_ENV === 'production'
        ? path.resolve(__dirname, '../logs/portal.log')
        : '')

function time() {
    return new Date().toISOString()
}

function writeToFile(line: string) {
    if (!LOG_FILE) return
    try {
        const dir = path.dirname(LOG_FILE)
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
        fs.appendFileSync(LOG_FILE, line + '\n')
    } catch (e) {
        // ignore file logging errors
    }
}

export function info(msg: string, ...args: unknown[]) {
    const line = `[INFO] ${time()} ${msg}`
    console.log(line, ...args)
    writeToFile(line)
}

export function warn(msg: string, ...args: unknown[]) {
    const line = `[WARN] ${time()} ${msg}`
    console.warn(line, ...args)
    writeToFile(line)
}

export function error(msg: string, ...args: unknown[]) {
    const line = `[ERROR] ${time()} ${msg}`
    console.error(line, ...args)
    writeToFile(line)
}

export function debug(msg: string, ...args: unknown[]) {
    if (process.env.DEBUG || process.env.PORTAL_DEBUG) {
        const line = `[DEBUG] ${time()} ${msg}`
        console.debug(line, ...args)
        writeToFile(line)
    }
}

export default { info, warn, error, debug }
