<script setup lang="ts">
import { computed, ref } from 'vue'
import { withBase } from 'vitepress'

export type WorkbenchTab = {
  id: string
  label: string
  badge: string
  install: string
  file: string
  lang: string
  code: string
  summary: string
  points: string[]
  docLink: string
  docText: string
}

const props = defineProps<{
  tabs: WorkbenchTab[]
  copyLabel: string
  copiedLabel: string
  installLabel: string
}>()

const activeId = ref(props.tabs[0]?.id ?? 'mcp')
const copiedKey = ref<string | null>(null)
let copyTimer = 0

const current = computed(() => props.tabs.find((item) => item.id === activeId.value) ?? props.tabs[0])
const codeLines = computed(() => (current.value?.code ?? '').split('\n'))

async function copyText(text: string, key: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    copiedKey.value = key
    window.clearTimeout(copyTimer)
    copyTimer = window.setTimeout(() => {
      copiedKey.value = null
    }, 1800)
  } catch {
    copiedKey.value = null
  }
}
</script>

<template>
  <div v-if="current" class="wb">
    <div class="wb-head">
      <div class="wb-tabs" role="tablist" aria-label="Integration methods">
        <button
          v-for="tab in tabs"
          :key="tab.id"
          type="button"
          role="tab"
          :aria-selected="tab.id === current.id"
          :class="['wb-tab', tab.id === current.id && 'is-active']"
          @click="activeId = tab.id"
        >
          <span class="wb-tab-label">{{ tab.label }}</span>
          <span class="wb-tab-badge">{{ tab.badge }}</span>
        </button>
      </div>
    </div>

    <div class="wb-body">
      <div class="wb-code-pane">
        <div class="wb-install">
          <span class="wb-install-tag">{{ installLabel }}</span>
          <code class="wb-install-cmd">{{ current.install }}</code>
          <button
            type="button"
            class="wb-copy-btn"
            :aria-label="copyLabel"
            @click="copyText(current.install, 'install-' + current.id)"
          >
            <svg v-if="copiedKey === 'install-' + current.id" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M20 6 9 17l-5-5" />
            </svg>
            <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="9" y="9" width="13" height="13" rx="2" />
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
            </svg>
            <span>{{ copiedKey === 'install-' + current.id ? copiedLabel : copyLabel }}</span>
          </button>
        </div>

        <div class="wb-editor">
          <div class="wb-editor-bar">
            <div class="wb-dots" aria-hidden="true"><i /><i /><i /></div>
            <span class="wb-file">{{ current.file }}</span>
            <button
              type="button"
              class="wb-copy-btn dark"
              :aria-label="copyLabel"
              @click="copyText(current.code, 'code-' + current.id)"
            >
              <svg v-if="copiedKey === 'code-' + current.id" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M20 6 9 17l-5-5" />
              </svg>
              <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="9" y="9" width="13" height="13" rx="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
              <span aria-live="polite">{{ copiedKey === 'code-' + current.id ? copiedLabel : copyLabel }}</span>
            </button>
          </div>
          <pre class="wb-pre"><code><span v-for="(line, idx) in codeLines" :key="idx" class="wb-line"><span class="wb-ln">{{ idx + 1 }}</span><span class="wb-lt">{{ line || ' ' }}</span></span></code></pre>
        </div>
      </div>

      <aside class="wb-info">
        <p class="wb-summary">{{ current.summary }}</p>
        <ul class="wb-points">
          <li v-for="(pt, idx) in current.points" :key="idx">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M20 6 9 17l-5-5" />
            </svg>
            <span>{{ pt }}</span>
          </li>
        </ul>
        <a class="wb-doc-link" :href="withBase(current.docLink)">
          <span>{{ current.docText }}</span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M5 12h14" />
            <path d="m13 6 6 6-6 6" />
          </svg>
        </a>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.wb {
  border-radius: var(--bp-radius-lg);
  border: 1px solid var(--bp-line);
  background: var(--bp-surface);
  box-shadow: var(--bp-shadow);
  overflow: hidden;
}

.wb-head {
  padding: 10px 14px;
  background: var(--bp-bg-alt);
  border-bottom: 1px solid var(--bp-line);
  overflow-x: auto;
}

.wb-tabs {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: max-content;
}

.wb-tab {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  padding: 7px 14px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--vp-c-text-2);
  font-family: var(--vp-font-family-base);
  font-size: 13.5px;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.18s, color 0.18s, border-color 0.18s, box-shadow 0.18s;
}

.wb-tab:hover {
  color: var(--vp-c-text-1);
  background: var(--bp-surface-hover);
}

.wb-tab.is-active {
  color: var(--vp-c-text-1);
  background: var(--bp-surface);
  border-color: var(--bp-line);
  box-shadow: var(--bp-shadow-sm);
  font-weight: 600;
}

.wb-tab-badge {
  padding: 2px 6px;
  border-radius: 5px;
  font-family: var(--vp-font-family-mono);
  font-size: 10.5px;
  font-weight: 600;
  color: var(--bp-accent);
  background: var(--bp-accent-soft);
}

.wb-body {
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(260px, 0.85fr);
}

.wb-code-pane {
  padding: 18px;
  border-right: 1px solid var(--bp-line);
  min-width: 0;
}

.wb-install {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px 8px 12px;
  margin-bottom: 14px;
  border-radius: 9px;
  border: 1px solid var(--bp-line);
  background: var(--bp-bg-alt);
}

.wb-install-tag {
  flex: none;
  font-family: var(--vp-font-family-mono);
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--bp-accent);
}

.wb-install-cmd {
  flex: 1;
  min-width: 0;
  overflow-x: auto;
  white-space: nowrap;
  font-family: var(--vp-font-family-mono);
  font-size: 12.5px;
  color: var(--vp-c-text-1);
}

.wb-copy-btn {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 32px;
  padding: 0 10px;
  border-radius: 6px;
  border: 1px solid var(--bp-line);
  background: var(--bp-surface);
  color: var(--vp-c-text-2);
  font-family: var(--vp-font-family-base);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: color 0.16s, border-color 0.16s, background 0.16s;
}

.wb-copy-btn:hover {
  color: var(--vp-c-text-1);
  border-color: var(--bp-line-strong);
}

.wb-copy-btn svg {
  width: 13.5px;
  height: 13.5px;
}

.wb-copy-btn.dark {
  background: rgba(255, 255, 255, 0.06);
  border-color: rgba(255, 255, 255, 0.12);
  color: #cbd5e1;
}

.wb-copy-btn.dark:hover {
  background: rgba(255, 255, 255, 0.12);
  border-color: rgba(255, 255, 255, 0.24);
  color: #fff;
}

.wb-editor {
  border-radius: 10px;
  overflow: hidden;
  background: #0b0f17;
  border: 1px solid rgba(255, 255, 255, 0.08);
}

.wb-editor-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 12px;
  background: #111723;
  border-bottom: 1px solid rgba(255, 255, 255, 0.07);
}

.wb-dots {
  display: inline-flex;
  gap: 6px;
}

.wb-dots i {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.wb-dots i:nth-child(1) { background: #ff5f57; }
.wb-dots i:nth-child(2) { background: #febc2e; }
.wb-dots i:nth-child(3) { background: #28c840; }

.wb-file {
  flex: 1;
  font-family: var(--vp-font-family-mono);
  font-size: 11.5px;
  color: #94a3b8;
}

.wb-pre {
  margin: 0;
  padding: 14px 0;
  overflow-x: auto;
  font-family: var(--vp-font-family-mono);
  font-size: 12.5px;
  line-height: 1.72;
  color: #e2e8f0;
}

.wb-line {
  display: flex;
  padding: 0 16px 0 0;
}

.wb-ln {
  flex: none;
  width: 38px;
  padding-right: 12px;
  text-align: right;
  user-select: none;
  color: #475569;
  font-variant-numeric: tabular-nums;
}

.wb-lt {
  white-space: pre;
}

.wb-info {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 20px;
  padding: 24px 22px;
  background: var(--bp-surface);
}

.wb-summary {
  margin: 0;
  font-size: 14.5px;
  line-height: 1.75;
  color: var(--vp-c-text-1);
  font-weight: 500;
}

.wb-points {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 12px;
}

.wb-points li {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  font-size: 13.5px;
  line-height: 1.65;
  color: var(--vp-c-text-2);
}

.wb-points svg {
  flex: none;
  width: 16px;
  height: 16px;
  margin-top: 3px;
  color: var(--bp-accent);
}

.wb-doc-link {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 8px 14px;
  border-radius: 8px;
  border: 1px solid var(--bp-line);
  background: var(--bp-bg-alt);
  color: var(--bp-accent);
  font-size: 13.5px;
  font-weight: 600;
  text-decoration: none;
  transition: border-color 0.18s, transform 0.18s;
}

.wb-doc-link:hover {
  border-color: var(--bp-accent);
}

.wb-doc-link svg {
  width: 15px;
  height: 15px;
  transition: transform 0.18s;
}

.wb-doc-link:hover svg {
  transform: translateX(3px);
}

@media (max-width: 980px) {
  .wb-body {
    grid-template-columns: 1fr;
  }
  .wb-code-pane {
    border-right: none;
    border-bottom: 1px solid var(--bp-line);
  }
}

@media (max-width: 640px) {
  .wb-code-pane {
    padding: 12px;
  }
  .wb-info {
    padding: 18px 16px;
  }
}
</style>
