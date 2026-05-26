import test from 'node:test'
import assert from 'node:assert/strict'
import { createErrorHandler } from '../server/middleware.error-handler.ts'

test('error handler returns 500 payload with requestId', () => {
    const logger = { error: () => {} }
    const handler = createErrorHandler(logger)
    const req = { method: 'GET', path: '/x' } as any
    const res = {
        locals: { requestId: 'portal-rid' },
        headersSent: false,
        code: 200,
        body: undefined as unknown,
        status(code: number) { this.code = code; return this },
        json(body: unknown) { this.body = body; return this }
    } as any

    handler(new Error('boom'), req, res, () => {})

    assert.equal(res.code, 500)
    assert.deepEqual(res.body, { error: 'Internal Server Error', requestId: 'portal-rid' })
})
