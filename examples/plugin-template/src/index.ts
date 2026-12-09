import type { PluginContext } from 'browserpilot'

export default async function run({ page, step, console }: PluginContext) {
  const summary = await step('Read current page metadata', async () => {
    const title = await page.title()
    const url = await page.url()
    const meta = await page.evaluate(() => ({
      heading: document.querySelector('h1')?.textContent?.trim() || '',
      links: document.querySelectorAll('a[href]').length
    }))
    return { title, url, ...meta }
  })
  console.log(`Title: ${summary.title} (${summary.links} links)`)
  return summary
}
