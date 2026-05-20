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

