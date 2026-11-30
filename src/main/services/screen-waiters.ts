import { unlinkSync } from 'fs'

/** 录屏工具和 screen:* IPC 之间的等待表与分段状态，单独放一个模块，避免启动时加载整个工具目录。 */
export const screenWaiters = new Map<string, { resolve: (path: string) => void; reject: (error: Error) => void }>()
export const screenStartWaiters = new Map<string, { resolve: () => void; reject: (error: Error) => void }>()
export const screenParts = new Map<string, { path: string; bytes: number; writing: Promise<void> }>()
export const screenTimers = new Map<string, ReturnType<typeof setTimeout>>()

export function abortScreenRecording(envId: string, reason = 'Window closed'): void {
  const timer = screenTimers.get(envId)
  if (timer) clearTimeout(timer)
  screenTimers.delete(envId)

  const part = screenParts.get(envId)
  screenParts.delete(envId)
  if (part) {
    try {
      unlinkSync(part.path)
    } catch {
      /* 临时文件可能已清理 */
    }
  }

  const err = new Error(reason)
  screenStartWaiters.get(envId)?.reject(err)
  screenStartWaiters.delete(envId)
  screenWaiters.get(envId)?.reject(err)
  screenWaiters.delete(envId)
}
