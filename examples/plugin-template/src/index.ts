import { definePlugin } from 'browserpilot-sdk/plugin'

export default definePlugin({
  async onInstall({ storage, manifest, console }) {
    storage.set('installedVersion', manifest.version)
    storage.set('installedAt', new Date().toISOString())
    if (storage.get('runCount') === undefined) storage.set('runCount', 0)
    console.log(`Installed ${manifest.name} v${manifest.version}`)
  },

  async onUpgrade({ storage, previousVersion, manifest, console }) {
    storage.set('previousVersion', previousVersion)
    storage.set('installedVersion', manifest.version)
    console.log(`Upgraded ${manifest.name}: ${previousVersion} -> ${manifest.version}`)
  },

  async onUninstall({ storage, manifest, console }) {
    const totalRuns = storage.get<number>('runCount', 0) ?? 0
    console.log(`Uninstalling ${manifest.name} after ${totalRuns} runs`)
  },

  async beforeTask({ taskId, taskName, console }) {
    console.log(`Starting task [${taskId}] ${taskName}`)
  },

  async afterTask({ storage, taskId, error, console }) {
    if (!error) {
      const next = (storage.get<number>('runCount', 0) ?? 0) + 1
      storage.set('runCount', next)
      storage.set('lastTaskId', taskId)
    } else {
      console.warn(`Task [${taskId}] failed: ${error.message}`)
    }
  },

  tasks: {
    async metadata({ page, step, storage, console }) {
      const summary = await step('读取当前页面元信息', async () => {
        const title = await page.title()
        const url = await page.url()
        const meta = await page.evaluate(() => ({
          heading: document.querySelector('h1')?.textContent?.trim() || '',
          links: document.querySelectorAll('a[href]').length
        }))
        return {
          title,
          url,
          ...meta,
          historicalRuns: (storage.get<number>('runCount', 0) ?? 0) + 1
        }
      })
      console.log(`标题: ${summary.title}（${summary.links} 条链接）`)
      return summary
    },

    async 'extract-links'({ page, inputs, step, output, console }) {
      const keyword = String(inputs.keyword || '').trim().toLowerCase()
      const items = await step('提取页面超链接', async () => {
        const raw = await page.evaluate(() =>
          Array.from(document.querySelectorAll('a[href]'))
            .map((a) => ({
              text: (a.textContent || '').trim().slice(0, 80),
              href: (a as HTMLAnchorElement).href
            }))
            .filter((item) => /^https?:\/\//i.test(item.href))
        )
        return keyword
          ? raw.filter((r) => r.text.toLowerCase().includes(keyword) || r.href.toLowerCase().includes(keyword))
          : raw
      })
      if (items.length > 0) {
        await output.csv(
          'links.csv',
          ['文字', '链接地址'],
          items.slice(0, 200).map((r) => [r.text || '(无文字)', r.href])
        )
      }
      console.log(`共提取 ${items.length} 条链接`)
      return { total: items.length, links: items.slice(0, 50) }
    }
  }
})
