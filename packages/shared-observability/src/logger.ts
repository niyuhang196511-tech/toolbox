import fs from 'node:fs'
import path from 'node:path'

export type LogLevel = 'error' | 'warn' | 'info' | 'debug'

const levelOrder: Record<LogLevel, number> = {
    error: 0,
    warn: 1,
    info: 2,
    debug: 3
}

function resolveLevel(env = process.env.LOG_LEVEL): LogLevel {
    const value = (env ?? '').toLowerCase()
    if (value === 'error' || value === 'warn' || value === 'info' || value === 'debug') {
        return value
    }
    return 'info'
}

function shouldLog(target: LogLevel, current: LogLevel): boolean {
    return levelOrder[target] <= levelOrder[current]
}

export function createLogger(service: string, logFile = '') {
    const currentLevel = resolveLevel()

    function writeToFile(line: string) {
        if (!logFile) return
        try {
            const dir = path.dirname(logFile)
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
            fs.appendFileSync(logFile, line + '\n')
        } catch {
            // ignore file logging errors
        }
    }

    const write = (level: LogLevel, msg: string, meta?: Record<string, unknown>) => {
        if (!shouldLog(level, currentLevel)) return
        const ts = new Date().toISOString()
        const payload = { ts, level, service, msg, ...(meta ? { meta } : {}) }

        if (process.env.NODE_ENV === 'production') {
            const line = JSON.stringify(payload)
            console.log(line)
            writeToFile(line)
            return
        }

        const metaText = meta ? ` ${JSON.stringify(meta)}` : ''
        const line = `[${level.toUpperCase()}] ${ts} [${service}] ${msg}${metaText}`
        console.log(line)
        writeToFile(line)
    }

    return {
        error: (msg: string, meta?: Record<string, unknown>) => write('error', msg, meta),
        warn: (msg: string, meta?: Record<string, unknown>) => write('warn', msg, meta),
        info: (msg: string, meta?: Record<string, unknown>) => write('info', msg, meta),
        debug: (msg: string, meta?: Record<string, unknown>) => write('debug', msg, meta)
    }
}
