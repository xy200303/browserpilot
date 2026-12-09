import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import type {
  WorkflowApp,
  WorkflowParam,
  WorkflowScript,
  WorkflowTargetMode
} from '@shared/types'
import { createId } from '../ids'
import type { TabRuntime } from '../runtime'
import { mt } from '../i18n'
import { storage } from './store'
import {
  defaultWorkflowTemplate,
  normalizeWorkflowParams,
  patchWorkflowMetaInCode
} from './workflow-parser'
import {
  cancelWorkflowRun,
  executeWorkflowScript,
  listActiveWorkflowRuns
} from './workflow-runtime'
import {
  findWorkflow as findStoredWorkflow,
  listWorkflows,
  removeWorkflow,
  saveWorkflowCode,
  slugFromName,
  workflowsDir
} from './workflow-store'
import { isLegacyWorkflowJson, transpileLegacyWorkflowToJs } from './workflow-transpile'

export { cancelWorkflowRun, listActiveWorkflowRuns }

export function workflowParams(doc: WorkflowScript): WorkflowParam[] {
  return doc.meta.params
}

export function findWorkflow(nameOrId: string): WorkflowScript {
  const found = findStoredWorkflow(nameOrId)
  if (!found) throw new Error(mt('main.wf.noWorkflow', { id: nameOrId }))
  return found
}

export function deleteWorkflow(nameOrId: string): { id: string; slug: string; name: string } {
  const doc = removeWorkflow(nameOrId)
  return { id: doc.id, slug: doc.slug, name: doc.meta.name }
}

export function exportWorkflow(nameOrId: string, dest?: string): string {
  const doc = findWorkflow(nameOrId)
  const safe = doc.meta.name.replace(/[\\/:*?"<>|]/g, '_')
  const finalDest = dest || join(storage.dir('exports'), `${safe}.js`)
  mkdirSync(dirname(finalDest), { recursive: true })
  const srcPath = join(workflowsDir(), `${doc.slug}.js`)
  try {
    copyFileSync(srcPath, finalDest)
  } catch {
    writeFileSync(finalDest, doc.code, 'utf8')
  }
  return finalDest
}

export function workflowWriteCode(
  code: string,
  options: { slug?: string; fallbackName?: string; existingId?: string; onConflict?: 'error' | 'overwrite' } = {}
): WorkflowScript {
  return saveWorkflowCode(code, {
    slug: options.slug,
    fallbackName: options.fallbackName,
    existingId: options.existingId,
    onConflict: options.onConflict ?? 'overwrite'
  })
}

export function workflowCreateBlank(baseName?: string): WorkflowScript {
  const existingNames = new Set(listWorkflows().map((w) => w.meta.name))
  const root = (baseName?.trim() || mt('main.wf.newScriptName')).trim()
  let candidate = root
  let idx = 2
  while (existingNames.has(candidate)) {
    candidate = `${root} ${idx}`
    idx += 1
  }
  const id = createId('wf')
  const code = defaultWorkflowTemplate({
    id,
    name: candidate,
    matches: ['<all_urls>'],
    targetMode: 'active-page'
  })
  return saveWorkflowCode(code, {
    slug: slugFromName(candidate),
    existingId: id,
    onConflict: 'overwrite'
  })
}

export function workflowWrite(
  raw:
    | { code: string; slug?: string }
    | {
        name: string
        description?: string
        icon?: string
        matches?: string[]
        targetMode?: WorkflowTargetMode
        params?: unknown[]
        body?: string
        slug?: string
      }
    | {
        app: {
          name: string
          description?: string
          icon?: string
          matches?: string[]
          targetMode?: WorkflowTargetMode
        }
        workflow: WorkflowApp['workflow']
      },
  options: { slug?: string } = {}
): WorkflowScript {
  if ('code' in raw && typeof raw.code === 'string') {
    return workflowWriteCode(raw.code, { slug: options.slug ?? raw.slug })
  }
  if ('app' in raw && 'workflow' in raw) {
    const existing =
      (options.slug ? findStoredWorkflow(options.slug) : undefined) ??
      listWorkflows().find((item) => item.meta.name === raw.app.name.trim())
    const legacyDoc: WorkflowApp = {
      id: existing?.id ?? createId('wf'),
      kind: 'app',
      version: '0.3.0',
      slug: existing?.slug ?? options.slug,
      app: {
        name: raw.app.name.trim(),
        mode: 'workflow',
        description: raw.app.description?.trim() ?? '',
        ...(raw.app.icon ? { icon: raw.app.icon } : {}),
        ...(raw.app.matches ? { matches: raw.app.matches } : {}),
        ...(raw.app.targetMode ? { targetMode: raw.app.targetMode } : {})
      },
      workflow: raw.workflow
    }
    const transpiled = transpileLegacyWorkflowToJs(legacyDoc)
    return workflowWriteCode(transpiled.code, {
      slug: options.slug ?? existing?.slug,
      existingId: legacyDoc.id
    })
  }

  const structured = raw as {
    name: string
    description?: string
    icon?: string
    matches?: string[]
    targetMode?: WorkflowTargetMode
    params?: unknown[]
    body?: string
    slug?: string
  }
  const cleanName = String(structured.name || '').trim()
  if (!cleanName) throw new Error(mt('main.wf.nameRequired'))
  const existing = listWorkflows().find((item) => item.meta.name === cleanName)
  const code = defaultWorkflowTemplate({
    id: existing?.id ?? createId('wf'),
    name: cleanName,
    description: structured.description,
    matches: structured.matches,
    targetMode: structured.targetMode,
    params: normalizeWorkflowParams(structured.params),
    body: structured.body
  })
  return workflowWriteCode(code, {
    slug: options.slug ?? structured.slug ?? existing?.slug,
    existingId: existing?.id
  })
}

export function importWorkflowText(text: string, options: { slug?: string; fallbackName?: string } = {}): WorkflowScript {
  const cleaned = text.replace(/^\uFEFF/, '').trim()
  if (!cleaned) throw new Error(mt('main.wf.emptyFile'))

  if (isLegacyWorkflowJson(cleaned)) {
    const raw = JSON.parse(cleaned) as WorkflowApp
    const name = typeof raw.app?.name === 'string' ? raw.app.name.trim() : ''
    if (!name) throw new Error(mt('main.wf.notWorkflow'))
    const docSlug = typeof raw.slug === 'string' && raw.slug.trim() ? raw.slug.trim() : undefined
    const existing =
      (options.slug ? findStoredWorkflow(options.slug) : undefined) ??
      (docSlug ? findStoredWorkflow(docSlug) : undefined) ??
      listWorkflows().find((item) => item.meta.name === name)
    const transpiled = transpileLegacyWorkflowToJs({
      ...raw,
      id: existing?.id ?? raw.id ?? createId('wf')
    })
    return saveWorkflowCode(transpiled.code, {
      slug: options.slug ?? docSlug ?? existing?.slug,
      existingId: existing?.id ?? raw.id,
      onConflict: 'overwrite'
    })
  }

  // Native Workflow 2.0 JavaScript module
  const existing = options.slug ? findStoredWorkflow(options.slug) : undefined
  return saveWorkflowCode(cleaned, {
    slug: options.slug,
    fallbackName: options.fallbackName,
    existingId: existing?.id,
    onConflict: 'overwrite'
  })
}

export function importWorkflow(filePath: string): WorkflowScript {
  return importWorkflowText(readFileSync(filePath, 'utf8'))
}

export function workflowUpdate(
  nameOrId: string,
  patch: {
    code?: string
    description?: string
    rename?: string
    icon?: string
    matches?: string[]
    targetMode?: WorkflowTargetMode
    params?: WorkflowParam[]
  }
): WorkflowScript {
  const existing = findWorkflow(nameOrId)
  let nextCode = typeof patch.code === 'string' ? patch.code : existing.code
  let changed = typeof patch.code === 'string' && patch.code !== existing.code

  if (typeof patch.rename === 'string' && patch.rename.trim() && patch.rename.trim() !== existing.meta.name) {
    const wanted = patch.rename.trim()
    if (listWorkflows().some((item) => item.id !== existing.id && item.meta.name === wanted)) {
      throw new Error(mt('main.wf.nameTaken', { name: wanted }))
    }
    changed = true
  }
  if (
    patch.description !== undefined ||
    patch.icon !== undefined ||
    patch.matches !== undefined ||
    patch.targetMode !== undefined ||
    patch.params !== undefined
  ) {
    changed = true
  }

  if (!changed) throw new Error(mt('main.wf.nothingToUpdate'))

  const hasMetaFieldPatch =
    patch.rename !== undefined ||
    patch.description !== undefined ||
    patch.icon !== undefined ||
    patch.matches !== undefined ||
    patch.targetMode !== undefined ||
    patch.params !== undefined

  if (hasMetaFieldPatch) {
    nextCode = patchWorkflowMetaInCode(
      nextCode,
      {
        id: existing.id,
        name: patch.rename?.trim() || undefined,
        description: patch.description,
        icon: patch.icon,
        matches: patch.matches,
        targetMode: patch.targetMode,
        params: patch.params
      },
      existing.slug
    )
  }

  return saveWorkflowCode(nextCode, {
    slug: existing.slug,
    existingId: existing.id,
    onConflict: 'overwrite'
  })
}

export async function runWorkflow(
  tab: TabRuntime,
  doc: WorkflowScript,
  inputs: Record<string, unknown>,
  options: { pure?: boolean } = {}
): Promise<Record<string, unknown>> {
  return executeWorkflowScript(tab, doc, inputs, options)
}
