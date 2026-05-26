import test from 'node:test'
import assert from 'node:assert/strict'
import { requestIdMiddleware } from '../server/middleware.request-id.ts'

test('requestIdMiddleware reuses x-request-id', () => {
    const headers = new Map<string, string>()
    const req = { header: (name: string) => (name.toLowerCase() === 'x-request-id' ? 'fee-1' : undefined) } as any
    const res = { locals: {}, setHeader: (key: string, value: string) => headers.set(key, value) } as any

    requestIdMiddleware(req, res, () => {})

    assert.equal(res.locals.requestId, 'fee-1')
    assert.equal(headers.get('x-request-id'), 'fee-1')
})
