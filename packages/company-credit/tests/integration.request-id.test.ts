import test from 'node:test'
import assert from 'node:assert/strict'
import { requestIdMiddleware } from '../server/middleware.request-id.ts'

let expressMod: any
try {
    expressMod = await import('express')
} catch {
    expressMod = null
}

const maybeTest = expressMod ? test : test.skip

maybeTest('company-credit integration: request-id middleware propagates header through /api/health', async () => {
    const express = expressMod.default
    const app = express()
    app.use(requestIdMiddleware)
    app.get('/api/health', (_req: any, res: any) => {
        res.json({ status: 'ok' })
    })

    const server = app.listen(0)
    await new Promise<void>((resolve) => server.once('listening', () => resolve()))
    const addr = server.address()
    const port = typeof addr === 'object' && addr ? addr.port : 0

    const incomingId = 'credit-integration-id'
    const res = await fetch(`http://127.0.0.1:${port}/api/health`, {
        headers: { 'x-request-id': incomingId }
    })

    assert.equal(res.status, 200)
    assert.equal(res.headers.get('x-request-id'), incomingId)

    await new Promise<void>((resolve, reject) =>
        server.close((err: Error | undefined) => (err ? reject(err) : resolve()))
    )
})
