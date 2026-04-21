import test from 'node:test'
import assert from 'node:assert/strict'
import { consumeSSEStream } from '../src/utils/sse.ts'

function buildStream(chunks: string[]): ReadableStream<Uint8Array> {
    const encoder = new TextEncoder()
    return new ReadableStream<Uint8Array>({
        start(controller) {
            for (const chunk of chunks) {
                controller.enqueue(encoder.encode(chunk))
            }
            controller.close()
        }
    })
}

test('consumeSSEStream should parse terminal event without trailing newline', async () => {
    const response = new Response(
        buildStream([
            'data: {"type":"progress","message":"step1"}\n\n',
            'data: {"type":"done","ok":true}'
        ])
    )

    const events: Array<{ type: string; [k: string]: unknown }> = []
    await consumeSSEStream(response, (payload) => {
        events.push(JSON.parse(payload))
    })

    assert.equal(events.length, 2)
    assert.equal(events[0].type, 'progress')
    assert.equal(events[1].type, 'done')
})

test('consumeSSEStream should handle chunk-split event lines', async () => {
    const response = new Response(
        buildStream(['data: {"type":"pro', 'gress","message":"x"}\n\n'])
    )

    const events: Array<{ type: string }> = []
    await consumeSSEStream(response, (payload) => {
        events.push(JSON.parse(payload))
    })

    assert.equal(events.length, 1)
    assert.equal(events[0].type, 'progress')
})
