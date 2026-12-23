// Controls the iSponsorBlockTV that is installed on this Mac. The program runs
// on its own, apart from BuildDog, so it is always found by asking macOS what
// is running and never by remembering a process id.
//
// Its config.json lists the TVs that it works on in `devices`. This adds
// `all_tvs`, every TV that was linked, so one that is off can be turned on
// again without a new code. The program ignores that key.

import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, closeSync, existsSync, openSync } from 'node:fs'
import { mkdir, open, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

import { countLines, lastWeek, noStats, type Day, type Stats } from './log'

const run = promisify(execFile)
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

type Device = { screen_id: string; name: string; offset: number }
type Config = { devices: Device[]; all_tvs: Device[]; [key: string]: unknown }

export type Tv = { id: string; name: string; on: boolean; heardAt: number | null }
export type State = { tvs: Tv[]; week: Array<Day & { day: string }> }
export type Store = { get(): Promise<Stats | undefined>; set(stats: Stats): Promise<void> }

/** Something that went wrong, in a sentence for the person. */
export class Problem extends Error {}

/** The page's name for a TV. The screen id works like a key to the TV, so it stays in the worker. */
export const idOf = (screen: string) => createHash('sha256').update(screen).digest('hex').slice(0, 12)

/** The process ids in the output of `ps -axo pid=,command=` that are the program, and not a shell that mentions it. */
export function findPids(ps: string, data: string): number[] {
  return ps.split('\n').flatMap((line) => {
    const [, pid, command] = /^\s*(\d+)\s+(.*?)\s*$/.exec(line) ?? []
    const ours = command?.endsWith(`venv/bin/iSponsorBlockTV --data ${data} start`) && /^\S*python\S*\s/i.test(command)
    return ours ? [Number(pid)] : []
  })
}

/** The names of the Apple TVs in what `dns-sd -Z _airplay._tcp` prints. */
export function findAppleTvs(zone: string): string[] {
  const names = new Set<string>()
  for (const line of zone.split('\n')) {
    const found = /^(\S+)\._airplay\._tcp\s+TXT\s.*"model=AppleTV/.exec(line)
    if (found) names.add(found[1]!.replace(/\\(\d{3})/g, (_, code) => String.fromCharCode(Number(code))).replace(/\\(.)/g, '$1'))
  }
  return [...names].sort()
}

export function createSkipper(store: Store, dir = join(homedir(), '.local/share/isponsorblocktv')) {
  const data = join(dir, 'data')
  const program = join(dir, 'venv/bin/iSponsorBlockTV')
  const configFile = join(data, 'config.json')
  const logFile = join(dir, 'run.log')

  // One thing at a time, so that two windows cannot start two copies or count an ad twice.
  let last: Promise<unknown> = Promise.resolve()
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const mine = last.then(work, work)
    last = mine.catch(() => {})
    return mine
  }

  const pids = async () =>
    findPids((await run('/bin/ps', ['-axww', '-o', 'pid=,command='], { maxBuffer: 16 * 1024 * 1024 })).stdout, data)

  async function readConfig(): Promise<Config> {
    let text: string
    try {
      text = await readFile(configFile, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      return { devices: [], all_tvs: [], skip_categories: ['sponsor'], mute_ads: true, skip_ads: true, skip_count_tracking: false }
    }
    const config = JSON.parse(text) as Config
    return { ...config, devices: config.devices ?? [], all_tvs: config.all_tvs ?? config.devices ?? [] }
  }

  async function writeConfig(config: Config): Promise<void> {
    await mkdir(data, { recursive: true })
    await writeFile(`${configFile}.new`, JSON.stringify(config, null, 4), { mode: 0o600 })
    await rename(`${configFile}.new`, configFile)
  }

  /** Counts what the log gained since last time. */
  async function count(): Promise<Stats> {
    const stats = (await store.get()) ?? noStats()
    const file = await open(logFile, 'r').catch(() => undefined)
    if (!file) return stats
    try {
      const { size } = await file.stat()
      const from = size < stats.offset ? 0 : stats.offset
      const { buffer, bytesRead } = await file.read(Buffer.alloc(size - from), 0, size - from, from)
      // The last line may be half written, so leave it for next time.
      const end = buffer.subarray(0, bytesRead).lastIndexOf(10) + 1
      if (end === 0) return stats
      const next = { ...countLines(stats, buffer.toString('utf8', 0, end)), offset: from + end }
      await store.set(next)
      return next
    } finally {
      await file.close()
    }
  }

  function mustBeInstalled(): void {
    if (!existsSync(program)) throw new Problem('iSponsorBlockTV is not installed on this Mac. The extension’s README says how to install it.')
  }

  async function start(): Promise<void> {
    mustBeInstalled()
    // The log starts afresh, so count what is in it first. An ad that was on is over.
    await store.set({ ...(await count()), offset: 0, ad: {} })
    // The log holds the TV's access token, so only this account may read it.
    const log = openSync(logFile, 'w', 0o600)
    chmodSync(logFile, 0o600)
    const child = spawn(program, ['--data', data, 'start'], { cwd: dir, detached: true, stdio: ['ignore', log, log] })
    child.on('error', () => {})
    child.unref()
    closeSync(log)
    await wait(1500)
    if ((await pids()).length === 0) throw new Problem('The ad skipper quit as soon as it started.')
  }

  async function stop(): Promise<void> {
    // It can ignore the first request to quit, so ask twice and then force it.
    for (const signal of ['SIGINT', 'SIGINT', 'SIGKILL'] as const) {
      for (const pid of await pids()) {
        try {
          process.kill(pid, signal)
        } catch {
          // It quit in the meantime.
        }
      }
      for (let tries = 0; tries < 10; tries += 1) {
        if ((await pids()).length === 0) return
        await wait(250)
      }
    }
    throw new Problem('The ad skipper would not stop.')
  }

  /** Makes `on` the TVs that it works on. The program reads its TVs only when it starts. */
  async function apply(config: Config, on: Device[]): Promise<void> {
    await stop()
    await writeConfig({ ...config, devices: on })
    if (on.length > 0) await start()
  }

  /** The TVs that it works on now: none while it is not running, as after the Mac restarts. */
  const working = async (config: Config) => ((await pids()).length > 0 ? config.devices : [])

  async function find(id: string) {
    const config = await readConfig()
    const tv = config.all_tvs.find((each) => idOf(each.screen_id) === id)
    if (!tv) throw new Problem('That TV is not linked any more.')
    return { config, tv, on: await working(config) }
  }

  return {
    state: () =>
      inTurn(async (): Promise<State> => {
        const config = await readConfig()
        const [on, stats] = await Promise.all([working(config), count()])
        return {
          tvs: config.all_tvs.map((tv) => ({
            id: idOf(tv.screen_id),
            name: tv.name,
            on: on.some((each) => each.screen_id === tv.screen_id),
            heardAt: stats.heard[tv.screen_id] ?? null,
          })),
          week: lastWeek(stats),
        }
      }),

    turn: (id: string, wanted: boolean) =>
      inTurn(async () => {
        const { config, tv, on } = await find(id)
        const others = on.filter((each) => each.screen_id !== tv.screen_id)
        await apply(config, wanted ? [...others, tv] : others)
      }),

    rename: (id: string, name: string) =>
      inTurn(async () => {
        const { config, tv } = await find(id)
        const named = (list: Device[]) => list.map((each) => (each.screen_id === tv.screen_id ? { ...each, name } : each))
        await writeConfig({ ...config, devices: named(config.devices), all_tvs: named(config.all_tvs) })
      }),

    remove: (id: string) =>
      inTurn(async () => {
        const { config, tv, on } = await find(id)
        const without = (list: Device[]) => list.filter((each) => each.screen_id !== tv.screen_id)
        const next = { ...config, all_tvs: without(config.all_tvs) }
        if (on.includes(tv) || on.some((each) => each.screen_id === tv.screen_id)) await apply(next, without(on))
        else await writeConfig({ ...next, devices: without(config.devices) })
      }),

    link: (code: string, name: string) =>
      inTurn(async () => {
        // Checked first, so that a TV code is not used up for nothing.
        mustBeInstalled()
        let answer: Response
        try {
          answer = await fetch('https://www.youtube.com/api/lounge/pairing/get_screen', {
            method: 'POST',
            body: new URLSearchParams({ pairing_code: code }),
            signal: AbortSignal.timeout(10_000),
          })
        } catch {
          throw new Problem('Could not reach YouTube to check the code. Try again.')
        }
        const said = (await answer.json().catch(() => ({}))) as { screen?: { screenId?: string } }
        const screen = said.screen?.screenId
        if (!screen) throw new Problem('That code did not work. Get a new one from the TV and try again.')
        const config = await readConfig()
        const others = (list: Device[]) => list.filter((each) => each.screen_id !== screen)
        const tv = { screen_id: screen, name, offset: 0 }
        const on = others(await working(config))
        await apply({ ...config, all_tvs: [...others(config.all_tvs), tv] }, [...on, tv])
      }),

    /** The names of the Apple TVs on this Wi-Fi. dns-sd never ends by itself, so it is stopped after two seconds. */
    nearby: async () => {
      const zone = await run('/usr/bin/dns-sd', ['-Z', '_airplay._tcp', 'local.'], { timeout: 2000 }).then(
        (done) => done.stdout,
        (error: { stdout?: string }) => error.stdout ?? '',
      )
      return findAppleTvs(zone)
    },
  }
}

export type Skipper = ReturnType<typeof createSkipper>
