'use client'

import { useEffect, useState } from 'react'
import { Check, Copy } from 'lucide-react'

export function PromptCommand({ prompt, en }: { prompt: string; en: boolean }) {
  const [status, setStatus] = useState<'ready' | 'copied'>('ready')
  const badge = en ? '1-Prompt Install' : 'Agent 一键安装'
  const label =
    status === 'copied'
      ? en
        ? 'Prompt Copied'
        : '已复制安装提示词'
      : en
        ? 'Copy Full Install Prompt'
        : '复制一键安装提示词'

  useEffect(() => {
    if (status === 'ready') return
    const timer = window.setTimeout(() => setStatus('ready'), 2400)
    return () => window.clearTimeout(timer)
  }, [status])

  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt)
      setStatus('copied')
    } catch {
      /* clipboard blocked */
    }
  }

  return (
    <div className="bp-prompt-bar">
      <span className="bp-prompt-badge">{badge}</span>
      <code title={prompt}>{prompt}</code>
      <button type="button" onClick={copy} title={label} aria-label={label}>
        {status === 'copied' ? <Check size={14} /> : <Copy size={14} />}
        <span>{label}</span>
      </button>
      <span role="status" className="sr-only">
        {status === 'ready' ? '' : label}
      </span>
    </div>
  )
}
