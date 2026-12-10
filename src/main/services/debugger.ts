import type { Debugger, WebContents } from 'electron'

const IDLE_DETACH_MS = 20_000

type Lease = {
  count: number
  listening: boolean
  idleTimer?: ReturnType<typeof setTimeout>
}

const leases = new Map<number, Lease>()

function clearIdleTimer(lease: Lease): void {
  if (lease.idleTimer) {
    clearTimeout(lease.idleTimer)
    lease.idleTimer = undefined
  }
}

function leaseOf(wc: WebContents): Lease {
  let lease = leases.get(wc.id)
  if (!lease) {
    lease = { count: 0, listening: false }
    leases.set(wc.id, lease)
    wc.once('destroyed', () => {
      const cur = leases.get(wc.id)
      if (cur) clearIdleTimer(cur)
      leases.delete(wc.id)
    })
  }
  return lease
}

export function isDebuggerAttached(wc: WebContents): boolean {
  return !wc.isDestroyed() && wc.debugger.isAttached()
}

export async function acquireDebugger(wc: WebContents): Promise<Debugger> {
  const lease = leaseOf(wc)
  clearIdleTimer(lease)
  if (!wc.debugger.isAttached()) {
    wc.debugger.attach('1.3')
  }
  lease.count += 1
  return wc.debugger
}

export function detachDebuggerNow(wc: WebContents): void {
  const lease = leases.get(wc.id)
  if (lease) {
    clearIdleTimer(lease)
    if (lease.count > 0) return
    leases.delete(wc.id)
  }
  if (!wc.isDestroyed() && wc.debugger.isAttached()) {
    try {
      wc.debugger.detach()
    } catch {
      /* already detached */
    }
  }
}

export function releaseDebugger(wc: WebContents): void {
  const lease = leases.get(wc.id)
  if (!lease) return
  lease.count = Math.max(0, lease.count - 1)
  if (lease.count === 0) {
    clearIdleTimer(lease)
    lease.idleTimer = setTimeout(() => {
      const current = leases.get(wc.id)
      if (!current || current.count > 0) return
      leases.delete(wc.id)
      if (!wc.isDestroyed() && wc.debugger.isAttached()) {
        try {
          wc.debugger.detach()
        } catch {
          /* already detached */
        }
      }
    }, IDLE_DETACH_MS)
    lease.idleTimer.unref?.()
  }
}

export async function withDebugger<T>(wc: WebContents, fn: (dbg: Debugger) => Promise<T>): Promise<T> {
  const dbg = await acquireDebugger(wc)
  try {
    return await fn(dbg)
  } finally {
    releaseDebugger(wc)
  }
}

export function holdDebugger(wc: WebContents): Debugger {
  const lease = leaseOf(wc)
  clearIdleTimer(lease)
  if (!wc.debugger.isAttached()) wc.debugger.attach('1.3')
  lease.count += 1
  return wc.debugger
}

const listeners = new Map<number, Array<(method: string, params: unknown) => void>>()

export function onDebuggerMessage(
  wc: WebContents,
  listener: (method: string, params: unknown) => void
): () => void {
  let list = listeners.get(wc.id)
  if (!list) {
    list = []
    listeners.set(wc.id, list)
    wc.debugger.on('message', (_event, method, params) => {
      for (const fn of listeners.get(wc.id) ?? []) fn(method, params)
    })
    wc.once('destroyed', () => listeners.delete(wc.id))
  }
  list.push(listener)
  return () => {
    const current = listeners.get(wc.id)
    if (!current) return
    const at = current.indexOf(listener)
    if (at >= 0) current.splice(at, 1)
    if (!current.length) listeners.delete(wc.id)
  }
}
