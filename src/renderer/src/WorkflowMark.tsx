import { useState, type ReactNode } from 'react'
import { siteLogo } from '../../shared/icon'

export function WorkflowMark({
  icon,
  site,
  children,
  large
}: {
  icon?: string
  site?: string
  children: ReactNode
  large?: boolean
}) {
  const src = icon || siteLogo(site || '')
  const [broken, setBroken] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const box = large ? 'size-11 rounded-xl' : 'size-9 rounded-xl'
  return (
    <span className={`relative grid ${box} shrink-0 place-items-center overflow-hidden border border-border/70 bg-bp-canvas text-bp-agent`}>
      {(!src || broken || !loaded) && children}
      {src && !broken && (
        <img
          key={src}
          src={src}
          alt=""
          className={`size-5 rounded-[4px] object-contain ${loaded ? 'opacity-100' : 'pointer-events-none absolute opacity-0'}`}
          onLoad={() => setLoaded(true)}
          onError={() => setBroken(true)}
        />
      )}
    </span>
  )
}
