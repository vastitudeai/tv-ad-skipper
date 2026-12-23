// Reads what iSponsorBlockTV wrote to its log, and keeps the counts by day.

export type Day = { skipped: number; muted: number; sponsors: number }
export type Stats = {
  /** How many bytes of the log are counted already. */
  offset: number
  days: Record<string, Day>
  /** When each TV was last heard from, by its screen id. */
  heard: Record<string, number>
  /** The ad that is on each TV now. The program logs one ad many times. */
  ad: Record<string, { kind: 'skipped' | 'muted'; day: string }>
  /** When each TV last had an ad skipped. Counts that were kept by an older version lack it. */
  skippedAt?: Record<string, number>
}

/** An ad plays for five seconds before it can be skipped, so a skip sooner than that is the same ad again. */
const SAME_AD_MS = 5000

export const noStats = (): Stats => ({ offset: 0, days: {}, heard: {}, ad: {} })

const LINE = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d),\d+ - iSponsorBlockTV-(\S+) - INFO - (.*)$/

export function countLines(stats: Stats, text: string): Stats {
  const next = structuredClone(stats)
  for (const line of text.split('\n')) {
    const found = LINE.exec(line)
    if (!found) continue
    const [, day, time, tv, said] = found as unknown as [string, string, string, string, string]
    // Signing in happens without the TV, so it does not count as hearing from it.
    const at = new Date(`${day}T${time}`).getTime()
    if (!said.startsWith('Refreshed auth')) next.heard[tv] = at
    const count = (key: keyof Day, by = 1, on = day) => {
      next.days[on] ??= { skipped: 0, muted: 0, sponsors: 0 }
      next.days[on][key] += by
    }
    const ad = next.ad[tv]
    if (said.startsWith('Ad has started')) {
      if (ad?.kind !== 'muted') {
        count('muted')
        next.ad[tv] = { kind: 'muted', day }
      }
    } else if (said.startsWith('Ad can be skipped')) {
      if (ad?.kind === 'muted') count('muted', -1, ad.day)
      const again = at - (next.skippedAt?.[tv] ?? -Infinity) < SAME_AD_MS
      if (ad?.kind !== 'skipped' && !again) count('skipped')
      next.skippedAt = { ...next.skippedAt, [tv]: at }
      next.ad[tv] = { kind: 'skipped', day }
    } else if (said.startsWith('Ad has ended')) delete next.ad[tv]
    else if (said.startsWith('Skipping segment')) count('sponsors')
  }
  return next
}

export function localDay(at: number): string {
  const date = new Date(at)
  const two = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
}

/** The last seven days, today last. */
export function lastWeek(stats: Stats, now = Date.now()): Array<Day & { day: string }> {
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(now)
    date.setDate(date.getDate() - (6 - index))
    const day = localDay(date.getTime())
    return { day, ...(stats.days[day] ?? { skipped: 0, muted: 0, sponsors: 0 }) }
  })
}
