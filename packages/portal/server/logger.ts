import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
    createLogger as createSharedLogger,
    type LogLevel
} from '../../shared-observability/src/logger.ts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const LOG_FILE =
    process.env.PORTAL_LOG_FILE ||
    (process.env.NODE_ENV === 'production'
        ? path.resolve(__dirname, '../logs/portal.log')
        : '')

export function createLogger(service: string) {
    return createSharedLogger(service, LOG_FILE)
}

const defaultLogger = createLogger('portal')

export const info = defaultLogger.info
export const warn = defaultLogger.warn
export const error = defaultLogger.error
export const debug = defaultLogger.debug

export type { LogLevel }
export default { info, warn, error, debug, createLogger }
