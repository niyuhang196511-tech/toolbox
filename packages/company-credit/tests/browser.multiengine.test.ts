import test from 'node:test'
import assert from 'node:assert/strict'
import { runMultiEngineSearch } from '../server/browser.ts'

test('runMultiEngineSearch should degrade to available engine when others fail', async () => {
    const results = await runMultiEngineSearch(
        '示例企业',
        {
            engines: ['baidu', 'duckduckgo', 'bing', 'google'],
            timeoutMs: 500,
            maxResultsPerEngine: 8
        },
        {
            baidu: async () => [
                {
                    title: '百度结果',
                    url: 'https://example.com/a',
                    snippet: '来自百度',
                    source: 'baidu'
                }
            ],
            duckduckgo: async () => {
                throw new Error('duckduckgo blocked')
            },
            bing: async () => {
                throw new Error('bing blocked')
            },
            google: async () => {
                throw new Error('google blocked')
            }
        }
    )

    assert.equal(results.length, 1)
    assert.equal(results[0].source, 'baidu')
    assert.equal(results[0].url, 'https://example.com/a')
})

test('runMultiEngineSearch should throw when all engines fail', async () => {
    await assert.rejects(
        runMultiEngineSearch(
            '示例企业',
            {
                engines: ['baidu', 'duckduckgo', 'bing', 'google'],
                timeoutMs: 300,
                maxResultsPerEngine: 8
            },
            {
                baidu: async () => {
                    throw new Error('baidu blocked')
                },
                duckduckgo: async () => {
                    throw new Error('duckduckgo blocked')
                },
                bing: async () => {
                    throw new Error('bing blocked')
                },
                google: async () => {
                    throw new Error('google blocked')
                }
            }
        ),
        (err: unknown) =>
            err instanceof Error &&
            err.message.includes('所有搜索引擎均未返回结果')
    )
})
