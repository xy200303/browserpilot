import type { MessageShape } from '../shape'
import type { zhShell } from '../zh-CN/shell'

export const enShell: MessageShape<typeof zhShell> = {
  searchEngine: {
    bing: 'Bing',
    baidu: 'Baidu',
    sogou: 'Sogou',
    google: 'Google',
    duckduckgo: 'DuckDuckGo'
  },
  shell: {
    screen: {
      noMp4: 'Could not write an mp4 this time',
      notStarted: 'Recording did not start',
      badge: 'REC'
    },
    tabs: {
      scrollLeft: 'Scroll left',
      scrollRight: 'Scroll right',
      new: 'New tab',
      close: 'Close',
      mute: 'Mute',
      unmute: 'Unmute',
      untitled: 'New tab',
      untitledShort: 'N'
    },
    window: {
      minimize: 'Minimize',
      restore: 'Restore',
      maximize: 'Maximize',
      close: 'Close'
    },
    env: {
      editTitle: 'Edit environment name and note'
    },
    control: {
      agent: 'Agent is operating this tab',
      agentShort: 'Agent',
      handoff: 'Waiting for you',
      handoffShort: 'Handoff',
      handoffHint: 'Finish on the page to resume automatically'
    },
    find: {
      placeholder: 'Find in page',
      action: 'Find',
      close: 'Close find bar'
    },
    error: {
      offline: 'You are offline',
      notFound: 'This site can not be reached',
      refused: 'Connection refused',
      timeout: 'Connection timed out',
      cert: 'Certificate problem',
      generic: 'This page is not available',
      code: 'Error {{code}}',
      retry: 'Retry',
      back: 'Go back',
      hint: {
        offline: 'Check your network connection or proxy settings and try again',
        notFound: 'Check the URL spelling or confirm the domain still exists',
        refused: 'The target server refused the connection — check whether the service is running',
        timeout: 'The server took too long to respond — try again shortly',
        cert: 'The site certificate could not be verified. Do not enter passwords or payment details here.',
        changed: 'Your network connection changed — retrying usually resolves it',
        fallback: 'The page failed to load — try again or go back'
      }
    },
    workflow: {
      missing: 'Plugin not found'
    },
    common: {
      close: 'Close',
      cancel: 'Cancel',
      ok: 'OK'
    }
  },
  address: {
    kind: {
      market: 'Plugins',
      settings: 'Settings',
      downloads: 'Downloads',
      runs: 'Runs',
      history: 'History',
      bookmarks: 'Bookmarks'
    },
    placeholder: 'Search {{engine}} or enter an address',
    searchTitle: '{{query}} - {{engine}} search',
    nav: {
      back: 'Back',
      forward: 'Forward',
      stop: 'Stop loading',
      reload: 'Reload'
    },
    bookmark: {
      add: 'Bookmark this page',
      remove: 'Remove bookmark',
      menu: 'Bookmarks'
    },
    downloads: 'Downloads',
    market: 'Plugins',
    menu: 'Menu'
  },
  menu: {
    newEnv: 'New environment',
    copyAgentPrompt: 'Copy agent prompt',
    devtools: 'Developer tools',
    startScreen: 'Start recording',
    stopScreen: 'Stop recording',
    history: 'History',
    bookmarks: 'Bookmarks',
    searchTabs: 'Search tabs',
    reopenTab: 'Reopen closed tab',
    settings: 'Settings',
    copyTabPrompt: 'Copy tab prompt',
    newTabBelow: 'New tab below',
    addToGroup: 'Add tab to new group',
    removeFromGroup: 'Remove from group',
    reload: 'Reload',
    duplicateTab: 'Duplicate tab',
    pin: 'Pin tab',
    unpin: 'Unpin tab',
    muteTab: 'Mute tab',
    unmuteTab: 'Unmute tab',
    hibernateTab: 'Hibernate tab',
    hibernateOthers: 'Hibernate other tabs',
    closeTab: 'Close tab',
    closeOthers: 'Close other tabs',
    closeBelow: 'Close tabs below',
    verticalOn: 'Enable vertical tabs',
    verticalOff: 'Disable vertical tabs',
    group: {
      title: 'Add to group',
      detail: 'Enter a group name. An existing group with the same name is reused.',
      placeholder: 'Group name'
    }
  },
  rail: {
    newTab: 'New tab',
    closeOthers: 'Close other tabs',
    pin: 'Pin tab rail',
    unpin: 'Unpin tab rail',
    options: 'Tab options'
  }
}
