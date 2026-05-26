import test from 'node:test'
import assert from 'node:assert/strict'
import { createErrorHandler } from '../server/middleware.error-handler.ts'

test('error handler returns 500 and requestId', () => {
    const logger = { error: () => {} }
    const handler = createErrorHandler(logger)
    const req = { method: 'GET', path: '/x' } as any
    const res = {
        locals: { requestId: 'fee-rid' },
        headersSent: false,
        statusCode: 200,
        payload: undefined as unknown,
        status(code: number) { this.statusCode = code; return this },
        json(body: unknown) { this.payload = body; return this }
    } as any

    handler(new Error('x'), req, res, () => {})

    assert.equal(res.statusCode, 500)
    assert.deepEqual(res.payload, { error: 'Internal Server Error', requestId: 'fee-rid' })
})
