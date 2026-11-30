<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { withBase } from 'vitepress'
import DotField from './components/DotField.vue'
import DemoPlayer from './components/DemoPlayer.vue'
import SignalStrip from './components/SignalStrip.vue'
import CodeWorkbench from './components/CodeWorkbench.vue'
import { setupLanding } from './motion/setupLanding'
import { useHomeCopy } from './i18n'
import { AGENT_PROMPT_EN, AGENT_PROMPT_ZH, WORKBENCH_EN, WORKBENCH_ZH } from './i18n/workbench'

const { t, tm, isZh } = useHomeCopy()

const stats = computed(() => tm('stats'))
const steps = computed(() => tm('steps'))
const compare = computed(() => tm('compare'))
const shots = computed(() => tm('gallery.shots'))
const specs = computed(() => tm('gallery.specs'))
const faqs = computed(() => tm('faqs'))
const heroLines = computed(() => tm('hero.title'))
const heroLinesMobile = computed(() => tm('hero.titleMobile'))

const workbenchTabs = computed(() => (isZh ? WORKBENCH_ZH : WORKBENCH_EN))
const agentPrompt = computed(() => (isZh ? AGENT_PROMPT_ZH : AGENT_PROMPT_EN))

const promptCopied = ref(false)
let promptTimer = 0

async function copyHeroPrompt(): Promise<void> {
  try {
    await navigator.clipboard.writeText(agentPrompt.value)
    promptCopied.value = true
    window.clearTimeout(promptTimer)
    promptTimer = window.setTimeout(() => {
      promptCopied.value = false
    }, 2000)
  } catch {
    promptCopied.value = false
  }
}

const heroEl = ref<HTMLElement | null>(null)
const demoFrame = ref<HTMLElement | null>(null)
const progressEl = ref<HTMLElement | null>(null)
const railEl = ref<HTMLElement | null>(null)
const finalEl = ref<HTMLElement | null>(null)
const spotEl = ref<HTMLElement | null>(null)
let stopLanding: (() => void) | null = null

onMounted(async () => {
  try {
    stopLanding = await setupLanding({
      heroEl,
      demoFrame,
      progressEl,
      railEl,
      finalEl,
      spotEl,
      faqs: faqs.value
    })
  } catch {
    stopLanding = null
  }
})

onUnmounted(() => {
  window.clearTimeout(promptTimer)
  stopLanding?.()
})
</script>

<template>
  <div class="landing">
    <div ref="progressEl" class="progress" aria-hidden="true" />

    <!-- Hero -->
    <section ref="heroEl" class="hero">
      <DotField class="hero-field" :gap="22" :radius="140" :push="32" />
      <div class="inner">
        <div style="text-align: center">
          <a class="notice" :href="withBase(isZh ? '/guide/sdk.html' : '/en/guide/sdk.html')">
            <span class="notice-tag">{{ t('hero.notice.tag') }}</span>
            <span class="notice-text">{{ t('hero.notice.text') }}</span>
            <span class="notice-arrow" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="M5 12h14" />
                <path d="m13 6 6 6-6 6" />
              </svg>
            </span>
          </a>
        </div>

        <div class="hero-inner">
          <span class="hero-kicker">{{ t('hero.kicker') }}</span>
          <h1 class="hero-title">
            <template v-if="isZh">
              <span class="line desktop-line">
                <span v-for="(c, i) in heroLines[0]" :key="'d' + i" class="ch" :style="{ '--ci': i }">{{ c }}</span>
              </span>
              <span class="line desktop-line">
                <span v-for="(c, i) in heroLines[1]" :key="'e' + i" class="ch" :style="{ '--ci': 10 + i }">{{ c }}</span>
              </span>
            </template>
            <template v-else>
              <span v-for="(line, li) in heroLines" :key="li" class="line desktop-line">{{ line }}</span>
            </template>
            <span v-for="(line, li) in heroLinesMobile" :key="'m' + li" class="line mobile-line">{{ line }}</span>
          </h1>

          <p class="hero-sub">{{ t('hero.sub') }}</p>

          <div class="hero-cta">
            <a v-press class="btn primary big" :href="withBase(isZh ? '/download.html' : '/en/download.html')">
              {{ t('hero.cta.download') }}
              <span class="arw" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M5 12h14" />
                  <path d="m13 6 6 6-6 6" />
                </svg>
              </span>
            </a>
            <a v-press class="btn ghost big" :href="withBase(isZh ? '/guide/quickstart.html' : '/en/guide/quickstart.html')">
              {{ t('hero.cta.docs') }}
            </a>
            <a v-press class="btn ghost big" :href="withBase(isZh ? '/guide/sdk.html' : '/en/guide/sdk.html')">
              {{ t('hero.cta.sdk') }}
            </a>
          </div>

          <div class="prompt-bar">
            <span class="prompt-badge">{{ t('hero.promptBadge') }}</span>
            <code class="prompt-preview">{{ agentPrompt }}</code>
            <button type="button" class="prompt-copy" @click="copyHeroPrompt">
              <svg v-if="promptCopied" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M20 6 9 17l-5-5" />
              </svg>
              <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="9" y="9" width="13" height="13" rx="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
              <span aria-live="polite">{{ promptCopied ? t('hero.promptCopied') : t('hero.promptCopy') }}</span>
            </button>
          </div>

          <div class="hero-meta">
            <span v-for="(item, i) in tm('hero.meta')" :key="i">{{ item }}</span>
          </div>
        </div>
      </div>
      <SignalStrip class="hero-signal" :height="56" :lines="3" />
    </section>

    <!-- Live Demo Stage + Metrics -->
    <section id="demo" class="demo">
      <div class="inner">
        <div class="demo-frame-wrap">
          <div ref="demoFrame" class="demo-frame">
            <div class="window">
              <div class="window-bar">
                <i /><i /><i />
                <span>{{ t('demo.bar') }}</span>
                <b class="window-pill">{{ t('demo.pill') }}</b>
              </div>
              <DemoPlayer />
            </div>
          </div>
        </div>
        <div class="demo-caption">
          <p>
            <strong>{{ t('demo.captionStrong') }}</strong>{{ t('demo.caption') }}
          </p>
          <span class="demo-time">{{ t('demo.time') }}</span>
        </div>

        <ul class="stats">
          <li v-for="(s, i) in stats" :key="s.label" class="stat reveal" :style="{ transitionDelay: i * 60 + 'ms' }">
            <strong>{{ s.value }}</strong>
            <span class="stat-label">{{ s.label }}</span>
            <span class="stat-note">{{ s.note }}</span>
          </li>
        </ul>
      </div>
    </section>

    <!-- 01 · Bento Architecture Grid -->
    <section class="section alt">
      <div class="inner">
        <div class="section-head">
          <span class="eyebrow reveal"><i>01</i>{{ t('bento.eyebrow') }}</span>
          <h2 class="display reveal" v-html="t('bento.title')" />
          <p class="lead reveal">{{ t('bento.lead') }}</p>
        </div>

        <div class="bento-grid">
          <!-- Card 1: Human-in-the-Loop -->
          <article class="bento-card bento-span-7 reveal" v-lift="2" v-spot>
            <div class="bento-head">
              <div class="bento-icon-row">
                <span class="bento-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                    <circle cx="9" cy="7" r="4" />
                    <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                  </svg>
                </span>
                <span class="bento-tag">{{ t('bento.c1.tag') }}</span>
              </div>
              <h3>{{ t('bento.c1.title') }}</h3>
              <p>{{ t('bento.c1.desc') }}</p>
            </div>
            <div class="bento-visual">
              <div class="state-flow">
                <div class="state-box active">
                  <code>agent</code>
                  <span>{{ t('bento.c1.s1') }}</span>
                </div>
                <div class="state-box">
                  <code>handoff</code>
                  <span>{{ t('bento.c1.s2') }}</span>
                </div>
                <div class="state-box">
                  <code>shared</code>
                  <span>{{ t('bento.c1.s3') }}</span>
                </div>
              </div>
            </div>
          </article>

          <!-- Card 2: Multi-Environment & Proxy -->
          <article class="bento-card bento-span-5 reveal" v-lift="2" v-spot>
            <div class="bento-head">
              <div class="bento-icon-row">
                <span class="bento-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="3" y="3" width="18" height="18" rx="2" />
                    <path d="M3 9h18" />
                    <path d="M9 21V9" />
                  </svg>
                </span>
                <span class="bento-tag">{{ t('bento.c2.tag') }}</span>
              </div>
              <h3>{{ t('bento.c2.title') }}</h3>
              <p>{{ t('bento.c2.desc') }}</p>
            </div>
            <div class="bento-visual">
              <div class="env-stack">
                <div class="env-row">
                  <strong>env-default</strong>
                  <span>{{ t('bento.c2.e1') }}</span>
                </div>
                <div class="env-row">
                  <strong>env-store-us</strong>
                  <span>{{ t('bento.c2.e2') }}</span>
                </div>
                <div class="env-row">
                  <strong>env-staging</strong>
                  <span>{{ t('bento.c2.e3') }}</span>
                </div>
              </div>
            </div>
          </article>

          <!-- Card 3: APCA Coordinate Grid -->
          <article class="bento-card bento-span-4 reveal" v-lift="2" v-spot>
            <div class="bento-head">
              <div class="bento-icon-row">
                <span class="bento-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="3" y="3" width="18" height="18" rx="2" />
                    <path d="M3 9h18M3 15h18M9 3v18M15 3v18" />
                  </svg>
                </span>
                <span class="bento-tag">{{ t('bento.c3.tag') }}</span>
              </div>
              <h3>{{ t('bento.c3.title') }}</h3>
              <p>{{ t('bento.c3.desc') }}</p>
            </div>
            <div class="grid-mock" aria-hidden="true">
              <span class="grid-origin">(420, 260)</span>
              <span class="grid-pin">x: 532, y: 318</span>
            </div>
          </article>

          <!-- Card 4: Workflow Engine -->
          <article class="bento-card bento-span-4 reveal" v-lift="2" v-spot>
            <div class="bento-head">
              <div class="bento-icon-row">
                <span class="bento-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="3" y="3" width="6" height="6" rx="1" />
                    <rect x="15" y="3" width="6" height="6" rx="1" />
                    <rect x="9" y="15" width="6" height="6" rx="1" />
                    <path d="M6 9v3a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3V9" />
                  </svg>
                </span>
                <span class="bento-tag">{{ t('bento.c4.tag') }}</span>
              </div>
              <h3>{{ t('bento.c4.title') }}</h3>
              <p>{{ t('bento.c4.desc') }}</p>
            </div>
            <div class="bento-visual">
              <div class="chip-cloud">
                <span v-for="(chip, idx) in tm('bento.c4.chips')" :key="idx" class="chip">
                  <i>·</i>{{ chip }}
                </span>
              </div>
            </div>
          </article>

          <!-- Card 5: Captcha & Streaming Media -->
          <article class="bento-card bento-span-4 reveal" v-lift="2" v-spot>
            <div class="bento-head">
              <div class="bento-icon-row">
                <span class="bento-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" />
                    <path d="m9 12 2 2 4-4" />
                  </svg>
                </span>
                <span class="bento-tag">{{ t('bento.c5.tag') }}</span>
              </div>
              <h3>{{ t('bento.c5.title') }}</h3>
              <p>{{ t('bento.c5.desc') }}</p>
            </div>
            <div class="bento-visual">
              <div class="chip-cloud">
                <span v-for="(chip, idx) in tm('bento.c5.chips')" :key="idx" class="chip">
                  <i>·</i>{{ chip }}
                </span>
              </div>
            </div>
          </article>

          <!-- Card 6: Wide Strip -->
          <article class="bento-card bento-span-12 reveal" v-lift="2" v-spot>
            <div class="bento-wide-row">
              <div class="bento-head">
                <div class="bento-icon-row">
                  <span class="bento-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                      <circle cx="11" cy="11" r="8" />
                      <path d="m21 21-4.3-4.3" />
                    </svg>
                  </span>
                  <span class="bento-tag">{{ t('bento.c6.tag') }}</span>
                </div>
                <h3>{{ t('bento.c6.title') }}</h3>
                <p>{{ t('bento.c6.desc') }}</p>
              </div>
              <div class="bento-visual">
                <div class="chip-cloud">
                  <span v-for="(chip, idx) in tm('bento.c6.chips')" :key="idx" class="chip">
                    <i>#</i>{{ chip }}
                  </span>
                </div>
              </div>
            </div>
          </article>
        </div>
      </div>
    </section>

    <!-- 02 · Interactive Developer Workbench -->
    <section class="section">
      <div class="inner">
        <div class="section-head">
          <span class="eyebrow reveal"><i>02</i>{{ t('workbench.eyebrow') }}</span>
          <h2 class="display reveal" v-html="t('workbench.title')" />
          <p class="lead reveal">{{ t('workbench.lead') }}</p>
        </div>

        <CodeWorkbench
          class="reveal"
          :tabs="workbenchTabs"
          :copy-label="t('workbench.copy')"
          :copied-label="t('workbench.copied')"
          :install-label="t('workbench.install')"
        />
      </div>
    </section>

    <!-- 03 · 3-Step Workflow -->
    <section class="section alt">
      <div class="inner">
        <div class="section-head">
          <span class="eyebrow reveal"><i>03</i>{{ t('how.eyebrow') }}</span>
          <h2 class="display reveal" v-html="t('how.title')" />
          <p class="lead reveal">{{ t('how.lead') }}</p>
        </div>

        <div ref="railEl" class="pipe-rail" aria-hidden="true">
          <span class="rail-line" />
          <span v-for="n in 3" :key="n" class="rail-dot" />
        </div>

        <div class="steps">
          <figure v-for="s in steps" :key="s.n" class="step reveal" v-lift="2" v-spot>
            <div class="window sm">
              <div class="window-bar"><i /><i /><i /><span>BrowserPilot</span></div>
              <img :src="withBase(s.src)" :alt="s.alt" loading="lazy" />
            </div>
            <figcaption>
              <h3><span class="num">{{ s.n }}</span>{{ s.title }}</h3>
              <p>{{ s.desc }}</p>
            </figcaption>
          </figure>
        </div>
      </div>
    </section>

    <!-- 04 · Comparison Matrix -->
    <section class="section">
      <div class="inner">
        <div class="section-head">
          <span class="eyebrow reveal"><i>04</i>{{ t('compareSection.eyebrow') }}</span>
          <h2 class="display reveal" v-html="t('compareSection.title')" />
          <p class="lead reveal">{{ t('compareSection.lead') }}</p>
        </div>

        <p class="table-hint">{{ t('compareSection.hint') }}</p>
        <div class="table-wrap reveal">
          <table class="compare">
            <thead>
              <tr>
                <th
                  v-for="(head, i) in tm('compareSection.head')"
                  :key="i"
                  :class="i === 4 && 'app-col'"
                >
                  {{ head }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in compare" :key="row.scene">
                <td class="scene">{{ row.scene }}</td>
                <td>{{ row.hand }}</td>
                <td>{{ row.ext }}</td>
                <td>{{ row.rpa }}</td>
                <td class="app">{{ row.bp }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <!-- 05 · Interface Gallery & Technical Specs -->
    <section class="section alt">
      <div class="inner">
        <div class="section-head">
          <span class="eyebrow reveal"><i>05</i>{{ t('gallery.eyebrow') }}</span>
          <h2 class="display reveal" v-html="t('gallery.title')" />
          <p class="lead reveal">{{ t('gallery.lead') }}</p>
        </div>

        <div class="shots">
          <figure v-for="(s, i) in shots" :key="s.title" class="shot reveal" v-spot :style="{ transitionDelay: i * 60 + 'ms' }">
            <div class="window sm">
              <div class="window-bar"><i /><i /><i /><span>BrowserPilot</span></div>
              <img :src="withBase(s.src)" :alt="s.title" loading="lazy" />
            </div>
            <figcaption>
              <h3>{{ s.title }}</h3>
              <p>{{ s.desc }}</p>
            </figcaption>
          </figure>
        </div>

        <dl class="specs-grid reveal">
          <div v-for="s in specs" :key="s.k" class="spec-item">
            <dt>{{ s.k }}</dt>
            <dd>{{ s.v }}</dd>
          </div>
        </dl>
      </div>
    </section>

    <!-- 06 · FAQ -->
    <section class="section">
      <div class="inner narrow">
        <div class="section-head">
          <span class="eyebrow reveal"><i>06</i>{{ t('faqSection.eyebrow') }}</span>
          <h2 class="display reveal" v-html="t('faqSection.title')" />
        </div>

        <div class="faq-list">
          <details
            v-for="(f, i) in faqs"
            :key="f.q"
            class="faq-item reveal"
            :open="i === 0"
          >
            <summary>{{ f.q }}</summary>
            <p>{{ f.a }}</p>
          </details>
        </div>
      </div>
    </section>

    <!-- Final CTA -->
    <section ref="finalEl" class="final">
      <div ref="spotEl" class="spot" aria-hidden="true" />
      <div class="final-inner reveal">
        <h2 class="display" v-html="t('final.title')" />
        <p class="final-sub">{{ t('final.sub') }}</p>
        <div class="hero-cta">
          <a
            v-press
            class="btn primary big"
            href="https://github.com/xy200303/browserpilot/releases/latest"
            target="_blank"
            rel="noreferrer"
          >
            {{ t('final.download') }}
            <span class="arw" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="M5 12h14" />
                <path d="m13 6 6 6-6 6" />
              </svg>
            </span>
          </a>
          <a v-press class="btn ghost big" :href="withBase(isZh ? '/guide/quickstart.html' : '/en/guide/quickstart.html')">
            {{ t('final.docs') }}
          </a>
          <a v-press class="btn ghost big" href="https://github.com/xy200303/browserpilot" target="_blank" rel="noreferrer">
            GitHub
          </a>
        </div>
        <p class="footnote">{{ t('final.footnote') }}</p>
      </div>
    </section>
  </div>
</template>
