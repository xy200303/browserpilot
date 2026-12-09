import type { InstalledPlugin, WorkflowParam } from '@shared/types'
import type { TabRuntime } from '../runtime'
import { mt } from '../i18n'
import {
  cancelPluginRun,
  executePlugin,
  listActivePluginRuns
} from './plugin-runtime'
import {
  exportPluginZip,
  findPlugin as findStoredPlugin,
  installPluginZipBuffer,
  installPluginZipFile,
  listPlugins,
  removePlugin
} from './plugin-store'

export {
  cancelPluginRun as cancelWorkflowRun,
  cancelPluginRun,
  installPluginZipBuffer,
  installPluginZipFile,
  listActivePluginRuns as listActiveWorkflowRuns,
  listActivePluginRuns,
  listPlugins
}

export function workflowParams(doc: InstalledPlugin): WorkflowParam[] {
  return doc.manifest.params
}

export function findWorkflow(nameOrId: string): InstalledPlugin {
  const found = findStoredPlugin(nameOrId)
  if (!found) throw new Error(mt('main.wf.noWorkflow', { id: nameOrId }))
  return found
}

export const findPlugin = findWorkflow

export function deleteWorkflow(nameOrId: string): { id: string; slug: string; name: string } {
  const doc = removePlugin(nameOrId)
  return { id: doc.id, slug: doc.slug, name: doc.manifest.name }
}

export const deletePlugin = deleteWorkflow

export function exportWorkflow(nameOrId: string, dest?: string): string {
  return exportPluginZip(nameOrId, dest).path
}

export const exportPlugin = exportWorkflow

export function importWorkflow(filePath: string, slug?: string): InstalledPlugin {
  return installPluginZipFile(filePath, { slug, onConflict: 'overwrite' })
}

export const installPluginFile = importWorkflow

export async function runWorkflow(
  tab: TabRuntime,
  doc: InstalledPlugin,
  inputs: Record<string, unknown>,
  options: { pure?: boolean } = {}
): Promise<Record<string, unknown>> {
  return executePlugin(tab, doc, inputs, options)
}

export const runPlugin = runWorkflow
