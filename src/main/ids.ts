import { randomBytes } from 'crypto'

const persisted = new Set<string>()
const recent = new Set<string>()
const MAX_RECENT = 512

export function createId(prefix: string): string {
  let id = ''
  do {
    id = `${prefix}-${randomBytes(6).toString('hex')}`
  } while (persisted.has(id) || recent.has(id))
  recent.add(id)
  if (recent.size > MAX_RECENT) {
    const oldest = recent.values().next().value
    if (oldest) recent.delete(oldest)
  }
  return id
}

export function rememberId(id: string): void {
  persisted.add(id)
}
