import { Button } from '@/components/ui/button'
import i18n from '../i18n'

export function AboutCard({ version, close }: { version: string; close: () => void }) {
  return (
    <div className="relative grid h-full w-full place-items-center" onMouseDown={(event) => event.stopPropagation()}>
      <button type="button" aria-label={i18n.t('shell.common.close')} className="absolute inset-0 bg-black/25 dark:bg-black/50" onClick={close} />
      <div
        data-origin="center"
        className="bp-popup-shadow bp-pop-in relative grid w-84 gap-3.5 rounded-2xl border border-border bg-bp-elevated p-5 text-sm text-popover-foreground"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-3">
          <svg viewBox="0 0 64 64" className="size-11 shrink-0" aria-hidden="true">
            <defs>
              <linearGradient id="bp-about-bg" x1="4" y1="2" x2="60" y2="62" gradientUnits="userSpaceOnUse">
                <stop stopColor="#3170FF" />
                <stop offset="1" stopColor="#1846C6" />
              </linearGradient>
            </defs>
            <rect width="64" height="64" rx="15.5" fill="url(#bp-about-bg)" />
            <circle cx="32" cy="32" r="16" fill="none" stroke="#FFFFFF" strokeWidth="2.9" />
            <ellipse cx="32" cy="32" rx="7.2" ry="16" fill="none" stroke="#D4E6FF" strokeWidth="2.6" />
            <path d="M16 32h32" fill="none" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
          </svg>
          <div>
            <div className="text-base font-semibold text-foreground">BrowserPilot</div>
            <div className="mt-0.5 inline-flex rounded-md bg-secondary px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
              {i18n.t('about.version', { version })}
            </div>
          </div>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">{i18n.t('about.tagline')}</p>
        <div className="flex justify-end">
          <Button type="button" size="sm" onClick={close}>
            {i18n.t('shell.common.close')}
          </Button>
        </div>
      </div>
    </div>
  )
}
