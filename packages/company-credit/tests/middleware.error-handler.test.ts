import test from 'node:test'
import assert from 'node:assert/strict'
import { createErrorHandler } from '../server/middleware.error-handler.ts'

test('error handler logs and returns 500 with requestId', () => {
    const logs: Array<{ msg: string; meta?: Record<string, unknown> }> = []
    const logger = {
        error: (msg: string, meta?: Record<string, unknown>) => logs.push({ msg, meta })
    }
    const handler = createErrorHandler(logger)

    const req = { method: 'GET', path: '/boom' } as any
    const res = {
        locals: { requestId: 'rid-1' },
        headersSent: false,
        statusCode: 200,
        payload: null as unknown,
        status(code: number) {
            this.statusCode = code
            return this
        },
        json(body: unknown) {
            this.payload = body
            return this
        }
    } as any

    handler(new Error('broken'), req, res, () => {})

    assert.equal(res.statusCode, 500)
    assert.deepEqual(res.payload, {
        error: 'Internal Server Error',
        requestId: 'rid-1'
    })
    assert.equal(logs.length, 1)
    assert.equal(logs[0].msg, 'unhandled_api_error')
    assert.equal(logs[0].meta?.requestId, 'rid-1')
})

test('error handler does not write response when headers already sent', () => {
    const logger = { error: () => {} }
    const handler = createErrorHandler(logger)

    let statusCalled = false
    const req = { method: 'GET', path: '/boom' } as any
    const res = {
        locals: { requestId: 'rid-2' },
        headersSent: true,
        status: () => {
            statusCalled = true
            return res
        },
        json: () => {
            statusCalled = true
            return res
        }
    } as any

    handler(new Error('broken'), req, res, () => {})

    assert.equal(statusCalled, false)
})
