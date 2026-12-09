import type { MessageShape } from '../shape'
import type { zhWorkflow } from '../zh-CN/workflow'

export const enWorkflow: MessageShape<typeof zhWorkflow> = {
  workflow: {
    run: {
      collapse: 'Hide runs',
      recent: 'Recent runs',
      none: 'No runs yet',
      ok: 'ok',
      failed: 'failed',
      cancelled: 'Stopped',
      stop: 'Stop',
      trialRun: 'Run Plugin',
      runningBadge: 'Running',
      progress: 'Step {{step}}/{{total}}: {{node}}',
      node: 'step {{name}}',
      screenshot: 'Screenshot: {{path}}'
    },
    target: {
      pureTitle: 'Background plugin · No webpage needed',
      newTabTitle: 'Built-in entry URL · Runs in a new tab',
      activePageTitle: 'Webpage plugin · Select a target page',
      allUrls: 'All webpages (<all_urls>)',
      pickOpenTab: 'Matching Tabs',
      enterUrl: 'Enter Target URL',
      noMatchTabHint: 'No open tab matches "{{pattern}}" — enter a target URL or open the page first',
      urlPlaceholder: 'https://example.com/...',
      currentTab: 'Current tab',
      stayInView: 'Run in background and stay here for results',
      badgePure: 'Pure',
      badgeNewTab: 'New Tab',
      badgeAllPages: 'All Pages',
      badgeActivePage: 'Active Page'
    },
    quick: {
      title: 'Page Plugins',
      siteMatch: 'This Site',
      matchedSection: 'Matched for this page ({{count}})',
      noneMatched: 'No plugins match this page',
      otherSection: 'Other plugins ({{count}})',
      openMarket: 'Plugin Center'
    },
    wb: {
      smartView: 'Results',
      logs: 'Console',
      allLogs: 'All Steps',
      onlyPrints: 'Prints Only',
      copy: 'Copy',
      copied: 'Copied',
      preview: 'Preview',
      openFile: 'Open',
      revealFolder: 'Show in Folder',
      csvRows: 'Showing first {{shown}} of {{total}} rows',
      failureShot: 'Failure Screenshot'
    }
  }
}
