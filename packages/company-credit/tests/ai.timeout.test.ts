import test from 'node:test'
import assert from 'node:assert/strict'
import { withTimeout } from '../server/ai.ts'

test('withTimeout should reject hanging promise within timeout window', async () => {
    const started = Date.now()

    await assert.rejects(
        withTimeout(
            async () =>
                await new Promise<never>(() => {
                    // keep pending
                }),
            80,
            'unit-timeout'
        ),
        (err: unknown) =>
            err instanceof Error &&
            err.message.includes('unit-timeout') &&
            err.message.includes('超时')
    )

    const elapsed = Date.now() - started
    assert.ok(elapsed < 2_000, `timeout took too long: ${elapsed}ms`)
})
