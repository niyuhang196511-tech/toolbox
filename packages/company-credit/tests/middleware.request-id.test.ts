import test from 'node:test'
import assert from 'node:assert/strict'
import { requestIdMiddleware } from '../server/middleware.request-id.ts'

test('requestIdMiddleware reuses incoming x-request-id and echoes response header', () => {
    const headers = new Map<string, string>()
    const req = {
        header: (name: string) =>
            name.toLowerCase() === 'x-request-id' ? 'incoming-123' : undefined
    } as any
    const res = {
        locals: {},
        setHeader: (key: string, value: string) => headers.set(key, value)
    } as any

    let nextCalled = false
    requestIdMiddleware(req, res, () => {
        nextCalled = true
    })

    assert.equal(nextCalled, true)
    assert.equal(res.locals.requestId, 'incoming-123')
    assert.equal(headers.get('x-request-id'), 'incoming-123')
})

test('requestIdMiddleware generates request id when header is missing', () => {
    const headers = new Map<string, string>()
    const req = { header: () => undefined } as any
    const res = {
        locals: {},
        setHeader: (key: string, value: string) => headers.set(key, value)
    } as any

    requestIdMiddleware(req, res, () => {})

    assert.equal(typeof res.locals.requestId, 'string')
    assert.ok(res.locals.requestId.length > 10)
    assert.equal(headers.get('x-request-id'), res.locals.requestId)
})
