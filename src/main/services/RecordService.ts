import type { InstalledPlugin, WorkflowParam } from '@shared/types'
import type { TabRuntime } from '../runtime'
import { mt } from '../i18n'
import {
  cancelPluginRun,
  executePlugin,
  installPluginZipBufferWithLifecycle,
  installPluginZipFileWithLifecycle,
  listActivePluginRuns,
  uninstallPluginWithLifecycle,
  type PluginInstallReceipt
} from './plugin-runtime'
import {
  exportPluginZip,
  findPlugin as findStoredPlugin,
  installPluginZipBuffer,
  installPluginZipFile,
  listPlugins,
  resolvePluginTask,
  splitPluginTaskRef
} from './plugin-store'

export {
  cancelPluginRun as cancelWorkflowRun,
  cancelPluginRun,
  installPluginZipBuffer,
  installPluginZipBufferWithLifecycle,
  installPluginZipFile,
  installPluginZipFileWithLifecycle,
  listActivePluginRuns as listActiveWorkflowRuns,
  listActivePluginRuns,
  listPlugins,
  resolvePluginTask,
  splitPluginTaskRef,
  uninstallPluginWithLifecycle,
  type PluginInstallReceipt
}

export function workflowParams(doc: InstalledPlugin, taskId?: string): WorkflowParam[] {
  if (taskId) {
    const found = doc.manifest.tasks.find((t) => t.id === taskId || t.name === taskId)
    if (found) return found.params
  }
  if (doc.manifest.tasks.length === 1) return doc.manifest.tasks[0].params
  return doc.manifest.params
}

export function findWorkflow(nameOrId: string): InstalledPlugin {
  const found = findStoredPlugin(nameOrId)
  if (!found) throw new Error(mt('main.wf.noWorkflow', { id: nameOrId }))
  return found
}

export const findPlugin = findWorkflow

export async function deleteWorkflow(
  nameOrId: string,
  options: { keepData?: boolean } = {}
) {
  return uninstallPluginWithLifecycle(nameOrId, options)
}

export const deletePlugin = deleteWorkflow

export function exportWorkflow(nameOrId: string, dest?: string): string {
  return exportPluginZip(nameOrId, dest).path
}

export const exportPlugin = exportWorkflow

export async function importWorkflow(filePath: string, slug?: string): Promise<PluginInstallReceipt> {
  return installPluginZipFileWithLifecycle(filePath, { slug, onConflict: 'overwrite' })
}

export const installPluginFile = importWorkflow

export async function runWorkflow(
  tab: TabRuntime,
  doc: InstalledPlugin,
  inputs: Record<string, unknown>,
  options: { task?: string; pure?: boolean } = {}
): Promise<Record<string, unknown>> {
  return executePlugin(tab, doc, inputs, options)
}

export const runPlugin = runWorkflow
