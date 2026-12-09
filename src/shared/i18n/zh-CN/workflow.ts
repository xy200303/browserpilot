export const zhWorkflow = {
  workflow: {
    run: {
      collapse: '收起运行记录',
      recent: '最近运行',
      none: '还没跑过',
      ok: '成功',
      failed: '失败',
      cancelled: '已停止',
      stop: '停止',
      trialRun: '执行插件',
      runningBadge: '执行中',
      progress: '第 {{step}}/{{total}} 步：{{node}}',
      node: '步骤 {{name}}',
      screenshot: '现场截图：{{path}}'
    },
    target: {
      pureTitle: '纯逻辑插件 · 无需网页标签',
      newTabTitle: '自带入口网址 · 新建独立标签运行',
      activePageTitle: '网页挂载插件 · 需指定目标网页',
      allUrls: '任意网页 (<all_urls>)',
      pickOpenTab: '已开匹配标签',
      enterUrl: '输入目标网址',
      noMatchTabHint: '当前没有匹配「{{pattern}}」的标签页，可切换到「输入目标网址」或先打开对应网页',
      urlPlaceholder: 'https://example.com/...',
      currentTab: '当前标签页',
      stayInView: '后台执行并留在当前页查看结果',
      badgePure: '纯逻辑',
      badgeNewTab: '新标签',
      badgeAllPages: '任意网页',
      badgeActivePage: '当前页'
    },
    quick: {
      title: '当前页插件',
      siteMatch: '当前站点',
      matchedSection: '匹配当前网页 ({{count}})',
      noneMatched: '当前网页暂无匹配的插件',
      otherSection: '其他插件 ({{count}})',
      openMarket: '打开插件中心'
    },
    wb: {
      smartView: '结果与产物',
      logs: '打印日志',
      allLogs: '全部轨迹',
      onlyPrints: '仅打印输出',
      copy: '复制',
      copied: '已复制',
      preview: '预览',
      openFile: '打开文件',
      revealFolder: '打开所在文件夹',
      csvRows: '预览前 {{shown}} 行（共 {{total}} 行）',
      failureShot: '失败现场截图'
    }
  }
} as const
