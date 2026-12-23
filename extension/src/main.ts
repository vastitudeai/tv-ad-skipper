// The worker: it answers what the page asks, and does the work on this Mac.

import { getModuleStorage, type MainHost, type ModuleMethodParsed } from '@builddog/extension-sdk'

import type { Stats } from './log'
import { createSkipper, Problem, type Skipper, type State } from './skipper'

type Done = { done: true }
export type Methods = {
  state: { access: 'read'; params: Record<string, never>; result: State }
  nearby: { access: 'read'; params: Record<string, never>; result: string[] }
  turn: { access: 'operate'; params: { id: string; on: boolean }; result: Done }
  rename: { access: 'operate'; params: { id: string; name: string }; result: Done }
  remove: { access: 'operate'; params: { id: string }; result: Done }
  link: { access: 'operate'; params: { code: string; name: string }; result: Done }
}

type Sent = { id: string; name: string; code: string; on: boolean }

/** Checks the named fields of what the page sent, and tidies them. */
function reads(...fields: Array<keyof Sent>): (value: unknown) => ModuleMethodParsed<Sent> {
  return (value) => {
    const sent = (value ?? {}) as Record<string, unknown>
    const params: Sent = {
      id: String(sent.id ?? ''),
      name: String(sent.name ?? '').trim().slice(0, 40),
      code: String(sent.code ?? '').replace(/[\s-]/g, ''),
      on: sent.on === true,
    }
    if (fields.includes('name') && !params.name) return { ok: false, message: 'Give the TV a name.' }
    if (fields.includes('code') && !/^\d{12}$/.test(params.code)) return { ok: false, message: 'The TV code is 12 digits.' }
    return { ok: true, params }
  }
}

const nothing = (): ModuleMethodParsed<Record<string, never>> => ({ ok: true, params: {} })

export function activateWith(studio: MainHost, skipper: Skipper): void {
  async function answer<T>(work: () => Promise<T>) {
    try {
      return { ok: true as const, result: await work() }
    } catch (error) {
      if (error instanceof Problem) return { ok: false as const, code: 'problem', message: error.message }
      console.error(error)
      return { ok: false as const, code: 'failed', message: 'Something went wrong. The details are in the extension’s log.' }
    }
  }
  const did = (work: () => Promise<void>) => answer(async () => (await work(), { done: true as const }))

  studio.registerMethods<Methods>({
    state: { access: 'read', params: nothing, handler: () => answer(() => skipper.state()) },
    nearby: { access: 'read', params: nothing, handler: () => answer(() => skipper.nearby()) },
    turn: { access: 'operate', params: reads('id'), handler: ({ id, on }) => did(() => skipper.turn(id, on)) },
    rename: { access: 'operate', params: reads('name'), handler: ({ id, name }) => did(() => skipper.rename(id, name)) },
    remove: { access: 'operate', params: reads('id'), handler: ({ id }) => did(() => skipper.remove(id)) },
    link: { access: 'operate', params: reads('name', 'code'), handler: ({ code, name }) => did(() => skipper.link(code, name)) },
  })
}

export function activate(studio: MainHost): void {
  const storage = getModuleStorage(studio)
  activateWith(
    studio,
    createSkipper({
      async get() {
        const kept = await storage.get({ key: 'stats' })
        if (!kept.ok) throw new Error(kept.message)
        return kept.found ? (kept.value as Stats) : undefined
      },
      async set(stats) {
        const kept = await storage.set({ key: 'stats', value: stats })
        if (!kept.ok) throw new Error(kept.message)
      },
    }),
  )
}
