import test from 'node:test'
import assert from 'node:assert/strict'
import { runSearch, buildDeepQueries, type QueryItem } from '../server/searcher.js'

test('runSearch should use siteQuery results directly when available', async () => {
    const queries: QueryItem[] = [
        {
            category: '测试分类',
            siteQuery: 'site:tianyancha.com "测试公司"',
            query: '"测试公司" 全网'
        }
    ]

    const calledWith: string[] = []
    const mockSearchFn = async (q: string) => {
        calledWith.push(q)
        return [
            {
                title: '天眼查测试结果',
                url: 'https://tianyancha.com/company/123',
                snippet: '天眼查测试片段',
                source: 'baidu'
            }
        ]
    }

    const resp = await runSearch(queries, mockSearchFn)
    
    assert.deepEqual(calledWith, ['site:tianyancha.com "测试公司"'])
    assert.equal(resp.results.length, 1)
    assert.equal(resp.results[0].title, '天眼查测试结果')
    assert.equal(resp.results[0].category, '测试分类')
})

test('runSearch should fallback to general query when siteQuery returns no results', async () => {
    const queries: QueryItem[] = [
        {
            category: '测试分类',
            siteQuery: 'site:tianyancha.com "测试公司"',
            query: '"测试公司" 全网'
        }
    ]

    const calledWith: string[] = []
    const mockSearchFn = async (q: string) => {
        calledWith.push(q)
        if (q.includes('site:')) {
            return [] // site query returns no results
        }
        return [
            {
                title: '全网测试结果',
                url: 'https://example.com/company/123',
                snippet: '全网测试片段',
                source: 'baidu'
            }
        ]
    }

    const resp = await runSearch(queries, mockSearchFn)
    
    assert.deepEqual(calledWith, [
        'site:tianyancha.com "测试公司"',
        '"测试公司" 全网'
    ])
    assert.equal(resp.results.length, 1)
    assert.equal(resp.results[0].title, '全网测试结果')
    assert.equal(resp.results[0].category, '测试分类')
})

test('runSearch should fallback to general query when siteQuery fails/throws', async () => {
    const queries: QueryItem[] = [
        {
            category: '测试分类',
            siteQuery: 'site:tianyancha.com "测试公司"',
            query: '"测试公司" 全网'
        }
    ]

    const calledWith: string[] = []
    const mockSearchFn = async (q: string) => {
        calledWith.push(q)
        if (q.includes('site:')) {
            throw new Error('Blocked or timeout on site query')
        }
        return [
            {
                title: '全网测试结果',
                url: 'https://example.com/company/123',
                snippet: '全网测试片段',
                source: 'baidu'
            }
        ]
    }

    const resp = await runSearch(queries, mockSearchFn)
    
    assert.deepEqual(calledWith, [
        'site:tianyancha.com "测试公司"',
        '"测试公司" 全网'
    ])
    assert.equal(resp.results.length, 1)
    assert.equal(resp.results[0].title, '全网测试结果')
    assert.equal(resp.results[0].category, '测试分类')
})

test('buildDeepQueries should dynamically append legal representative and shareholder queries', () => {
    
    // 1. Test basic case (no legal representative, no shareholders)
    const baseQueries = buildDeepQueries('91310115301521782T', '测试公司')
    assert.equal(baseQueries.length, 15)
    
    // 2. Test with legal representative and shareholders
    const extendedQueries = buildDeepQueries(
        '91310115301521782T',
        '测试公司',
        '张三',
        '李四 (50%), 王五 (30%), 张三 (20%)'
    )
    
    // Expected additional categories:
    // - 法人司法风险
    // - 法人关联背景
    // - 股东司法风险 (for 李四)
    // - 股东关联背景 (for 李四)
    // - 股东司法风险 (for 王五)
    // - 股东关联背景 (for 王五)
    // (Note: 张三 is deduplicated because he is the legal representative)
    
    const categories = extendedQueries.map((q: any) => q.category)
    
    assert.ok(categories.includes('法人司法风险'))
    assert.ok(categories.includes('法人关联背景'))
    assert.ok(categories.includes('股东司法风险'))
    assert.ok(categories.includes('股东关联背景'))
    
    // Total should be 15 + 2 (legal person) + 4 (two shareholders) = 21 queries
    assert.equal(extendedQueries.length, 21)
    
    // Verify that clean shareholder names were extracted properly
    const lpQuery = extendedQueries.find((q: any) => q.category === '法人司法风险')
    assert.ok(lpQuery?.siteQuery?.includes('"张三"'))
    
    const shQuery = extendedQueries.filter((q: any) => q.category === '股东司法风险')
    assert.equal(shQuery.length, 2)
    assert.ok(shQuery.some((q: any) => q.siteQuery?.includes('"李四"')))
    assert.ok(shQuery.some((q: any) => q.siteQuery?.includes('"王五"')))
    assert.ok(!shQuery.some((q: any) => q.siteQuery?.includes('"张三"'))) // deduplicated
})


test('runSearch should dedupe duplicated links and drop junk verification pages', async () => {
    const queries: QueryItem[] = [{ category: '测试分类', query: 'q' }]
    const resp = await runSearch(queries, async () => [
        { title: '正常结果', url: 'https://example.com/a?b=1', snippet: 'ok', source: 'baidu' },
        { title: '正常结果', url: 'https://example.com/a?b=1#top', snippet: 'ok2', source: 'bing' },
        { title: '访问受限 - 验证码', url: 'https://example.com/captcha', snippet: '请完成人机验证', source: 'baidu' }
    ])

    assert.equal(resp.results.length, 1)
    assert.equal(resp.results[0].url, 'https://example.com/a?b=1')
})

test('runSearch should score and sort results by quality', async () => {
    const queries: QueryItem[] = [
        { category: '工商信息', query: '"测试公司" "91310115301521782T" 工商' }
    ]
    const resp = await runSearch(queries, async () => [
        {
            title: '普通站点结果',
            url: 'https://example.com/x',
            snippet: '测试公司 91310115301521782T',
            source: 'baidu'
        },
        {
            title: '政府站点结果',
            url: 'https://foo.gov.cn/x',
            snippet: '测试公司 91310115301521782T 工商信息',
            source: 'baidu'
        }
    ])

    assert.equal(resp.results.length, 2)
    assert.equal(resp.results[0].url, 'https://foo.gov.cn/x')
    assert.ok((resp.results[0].score ?? 0) >= (resp.results[1].score ?? 0))
})

test('runSearch should honor query budget from env SEARCH_MAX_QUERIES', async () => {
    const oldBudget = process.env.SEARCH_MAX_QUERIES
    process.env.SEARCH_MAX_QUERIES = '1'
    try {
        let calls = 0
        const queries: QueryItem[] = [
            { category: '工商信息', query: '"a"' },
            { category: '行政处罚', query: '"b"' }
        ]
        await runSearch(queries, async () => {
            calls++
            return [
                { title: 'ok', url: `https://example.com/${calls}`, snippet: 'ok' }
            ]
        })
        assert.equal(calls, 1)
    } finally {
        if (oldBudget === undefined) delete process.env.SEARCH_MAX_QUERIES
        else process.env.SEARCH_MAX_QUERIES = oldBudget
    }
})
