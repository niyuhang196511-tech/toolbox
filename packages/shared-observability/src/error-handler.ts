import type { NextFunction, Request, Response } from 'express'

export function createErrorHandler(
    logger: { error: (msg: string, meta?: Record<string, unknown>) => void }
) {
    return (err: unknown, req: Request, res: Response, _next: NextFunction) => {
        const e = err as Error
        logger.error('unhandled_api_error', {
            requestId: res.locals.requestId,
            method: req.method,
            path: req.path,
            message: e?.message ?? 'Unknown error'
        })

        if (res.headersSent) return
        res.status(500).json({
            error: 'Internal Server Error',
            requestId: res.locals.requestId
        })
    }
}
