import { statSync, unlinkSync, writeFileSync } from 'fs'
import { join } from 'path'
import type { TabRuntime } from '../../runtime'
import { downloadMedia } from '../../page'
import { runFfmpeg } from '../../services/ffmpeg'
import { wcOf } from '../common'
import type { MediaPlan, MediaProgress, MediaSaved } from '../types'
import { mt } from '../../i18n'

function safeUnlink(file: string): void {
  if (!file) return
  try {
    unlinkSync(file)
  } catch {
    /* 文件不存在或已清理 */
  }
}

function mergeTracks(videoPath: string, audioPath: string, outPath: string): Promise<void> {
  const args = ['-y', '-i', videoPath]
  if (audioPath) args.push('-i', audioPath)
  args.push('-c', 'copy', outPath)
  return runFfmpeg(args)
}

async function downloadDashPair(tab: TabRuntime, video: string, audio: string, dir: string, savePath: string | undefined, onProgress: MediaProgress): Promise<MediaSaved> {
  const stamp = Date.now()
  const referer = tab.url || undefined
  const videoPath = join(dir, `video-${stamp}-v.m4s`)
  let audioPath = ''
  try {
    await downloadMedia(tab, video, videoPath, referer, onProgress)
    if (audio) {
      audioPath = join(dir, `video-${stamp}-a.m4s`)
      await downloadMedia(tab, audio, audioPath, referer, onProgress)
    }
  } catch (error) {
    safeUnlink(videoPath)
    safeUnlink(audioPath)
    throw error
  }
  const outPath = savePath || join(dir, `video-${stamp}.mp4`)
  try {
    await mergeTracks(videoPath, audioPath, outPath)
    safeUnlink(videoPath)
    safeUnlink(audioPath)
    return { path: outPath, kind: 'video', bytes: statSync(outPath).size }
  } catch {
    throw new Error(mt('main.media.noFfmpegMerge', { video: videoPath, audio: audioPath ? `, ${audioPath}` : '' }))
  }
}

async function concatMp4Segments(tab: TabRuntime, urls: string[], dir: string, savePath: string | undefined, onProgress: MediaProgress): Promise<MediaSaved> {
  // 搜狐这类站把整片切成多段 mp4，逐段带登录态下载后按播放顺序合并
  const stamp = Date.now()
  const referer = tab.url || undefined
  const segs: string[] = []
  let received = 0
  try {
    for (let i = 0; i < urls.length; i += 1) {
      const segPath = join(dir, `segs-${stamp}-${i}.mp4`)
      await downloadMedia(tab, urls[i], segPath, referer, (n) => onProgress(received + n))
      received += statSync(segPath).size
      segs.push(segPath)
    }
  } catch (error) {
    for (const s of segs) safeUnlink(s)
    throw error
  }
  const outPath = savePath || join(dir, `video-${stamp}.mp4`)
  const listPath = join(dir, `segs-${stamp}.txt`)
  writeFileSync(listPath, segs.map((s) => `file '${s.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'))
  try {
    await runFfmpeg(['-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', outPath], 10 * 60_000)
    for (const s of segs) safeUnlink(s)
    safeUnlink(listPath)
    return { path: outPath, kind: 'video', bytes: statSync(outPath).size }
  } catch {
    safeUnlink(listPath)
    throw new Error(mt('main.media.segments', { count: segs.length, dir, stamp }))
  }
}

async function saveManifest(tab: TabRuntime, manifest: string, dir: string, savePath: string | undefined): Promise<MediaSaved> {
  const stamp = Date.now()
  const outPath = savePath || join(dir, `video-${stamp}.mp4`)
  const referer = tab.url || ''
  const args = ['-y']
  if (/^https?:/i.test(manifest)) {
    args.push('-protocol_whitelist', 'http,https,tcp,tls,crypto')
  }
  const ua = wcOf(tab).getUserAgent()
  if (ua) args.push('-user_agent', ua)
  if (referer) args.push('-headers', `Referer: ${referer}\r\n`)
  args.push('-i', manifest, '-c', 'copy', outPath)
  await runFfmpeg(args, 10 * 60_000)
  return { path: outPath, kind: 'video', bytes: statSync(outPath).size }
}

/** 执行下载计划。direct 不由这里处理，videoHandler 拿到 url 走普通下载流程。 */
export async function executeMediaPlan(
  tab: TabRuntime,
  plan: Exclude<MediaPlan, { kind: 'direct' }>,
  dir: string,
  savePath: string | undefined,
  onProgress: MediaProgress
): Promise<MediaSaved> {
  if (plan.kind === 'dash') return downloadDashPair(tab, plan.video, plan.audio, dir, savePath, onProgress)
  if (plan.kind === 'segments') return concatMp4Segments(tab, plan.urls, dir, savePath, onProgress)
  return saveManifest(tab, plan.url, dir, savePath)
}
