import { chromium } from 'playwright'
import fs from 'fs'

async function main() {
    const browser = await chromium.launch({ headless: false })
    const context = await browser.newContext()
    const page = await context.newPage()

    console.log('Navigating to Bing search...')
    await page.goto('https://www.bing.com/search?q=OpenAI')

    console.log('Waiting for results...')
    // The main results container is usually #b_results, or we just wait for load
    try {
        await page.waitForSelector('#b_results', { timeout: 10000 })
    } catch (e) {
        console.log('Timeout waiting for #b_results, proceeding anyway...')
        await page.waitForLoadState('networkidle')
    }

    console.log('Saving HTML...')
    const html = await page.content()
    fs.writeFileSync('bing_debug.html', html)
    console.log('Saved to bing_debug.html')

    console.log('\n--- Extracting Results ---')
    // Bing typically uses `.b_algo` for organic results. Inside that, an `h2 a` contains the title and link.
    const results = await page.$$eval('.b_algo', (elements) =>
        elements
            .map((el) => {
                const h2a = el.querySelector('h2 a') as HTMLAnchorElement
                if (h2a) {
                    return {
                        title: h2a.textContent?.trim() || '',
                        url: h2a.href || '',
                        tagHtml: h2a.outerHTML
                    }
                }
                return null
            })
            .filter((r) => r !== null)
    )

    console.log('Tags with title and URL:')
    console.dir(results, { depth: null })

    console.log('\n--- Class & Selector Structure ---')
    const containerInfo = await page.evaluate(() => {
        const resultsContainer = document.querySelector('#b_results')
        if (!resultsContainer) return null

        const organicResult = resultsContainer.querySelector('.b_algo')
        if (!organicResult)
            return { containerClasses: Array.from(resultsContainer.classList) }

        return {
            containerId: resultsContainer.id,
            containerClasses: Array.from(resultsContainer.classList),
            organicResultClasses: Array.from(organicResult.classList),
            organicResultHtml: organicResult.outerHTML.substring(0, 500) // snippet
        }
    })

    console.dir(containerInfo, { depth: null })

    await browser.close()
}

main().catch(console.error)
