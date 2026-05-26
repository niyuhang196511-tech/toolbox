import test from 'node:test'
import assert from 'node:assert/strict'
import { requestIdMiddleware } from '../server/middleware.request-id.ts'

test('requestIdMiddleware sets request id header', () => {
    const headers = new Map<string, string>()
    const req = { header: () => undefined } as any
    const res = { locals: {}, setHeader: (key: string, value: string) => headers.set(key, value) } as any

    requestIdMiddleware(req, res, () => {})

    assert.equal(typeof res.locals.requestId, 'string')
    assert.equal(headers.get('x-request-id'), res.locals.requestId)
})
