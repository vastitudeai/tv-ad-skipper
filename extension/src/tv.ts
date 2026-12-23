// The page. It draws what the worker answers, and asks again every few seconds.

import type { ExtensionMount } from '@builddog/extension-sdk'

import type { Methods } from './main'
import type { State, Tv } from './skipper'
import { STYLES } from './styles'

// Drawn here, so it holds nothing that came from outside.
const ART = `<svg class="tv__art" viewBox="0 0 240 150" aria-hidden="true">
<rect class="tv__glow" x="30" y="4" width="180" height="106" rx="9" fill="var(--accent-primary)"/>
<rect class="tv__screen" x="30" y="4" width="180" height="106" rx="9" fill="none" stroke="currentColor" stroke-width="2"/>
<path class="tv__play" d="M110 42.500v29a2 2 0 0 0 3 1.700l24-14.500a2 2 0 0 0 0-3.400l-24-14.500a2 2 0 0 0-3 1.700z" fill="var(--accent-primary)"/>
<rect x="92" y="122" width="56" height="19" rx="6.500" fill="currentColor"/>
<circle class="tv__light" cx="139" cy="131.500" r="1.800" fill="#fff"/></svg>`

function ago(at: number): string {
  const seconds = Math.max(0, Math.round((Date.now() - at) / 1000))
  if (seconds < 10) return 'just now'
  if (seconds < 60) return `${Math.floor(seconds / 10) * 10} seconds ago`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return minutes === 1 ? 'a minute ago' : `${minutes} minutes ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return hours === 1 ? 'an hour ago' : `${hours} hours ago`
  return hours < 48 ? 'a day ago' : `${Math.floor(hours / 24)} days ago`
}

export function statusOf(tv: Tv): string {
  if (!tv.on) return 'Off'
  return tv.heardAt === null ? 'Waiting for YouTube to open' : `On, last heard from ${ago(tv.heardAt)}`
}

export const mount: ExtensionMount = async (root, studio) => {
  const page = root.ownerDocument
  const worker = studio.methods<Methods>()

  function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
    const made = page.createElement(tag)
    made.className = className
    if (text) made.textContent = text
    if (made instanceof HTMLButtonElement) made.type = 'button'
    return made
  }
  function field(label: string, value = ''): HTMLInputElement {
    const input = el('input', 'se-input')
    input.placeholder = label
    input.setAttribute('aria-label', label)
    input.value = value
    return input
  }

  const style = el('style', '', STYLES)
  page.head.append(style)
  const outer = el('div', 'tv')
  const inner = el('div', 'tv__page')
  const top = el('div', 'tv__top')
  const figures = el('div')
  const number = el('div', 'tv__number')
  const split = el('div', 'tv__split')
  figures.append(number, el('div', 'tv__what', 'ads skipped or muted in the last seven days'), split)
  const week = el('div', 'tv__week')
  week.setAttribute('role', 'img')
  top.append(figures, week)
  const grid = el('div', 'tv__grid')
  const problem = el('p', 'tv__error')
  problem.setAttribute('role', 'alert')
  const add = el('button', 'tv__add', 'Link a TV')
  const link = el('form', 'se-form tv__form tv__form--link')
  link.hidden = true
  inner.append(top, grid, problem, add, link)
  outer.append(inner)
  root.append(outer)

  type Card = { box: HTMLElement; name: HTMLElement; status: HTMLElement; toggle: HTMLButtonElement; tv: Tv }
  const cards = new Map<string, Card>()
  let closed = false
  let changing = 0
  let asked = 0

  /** Runs one change, says what went wrong, and draws the result. */
  async function change(work: () => Promise<{ ok: boolean; message?: string }>): Promise<boolean> {
    problem.textContent = ''
    changing += 1
    const answer = await work()
    changing -= 1
    if (!answer.ok) problem.textContent = answer.message ?? 'That did not work.'
    await refresh()
    return answer.ok
  }

  function makeCard(tv: Tv): Card {
    const box = el('div', 'tv__card')
    box.innerHTML = ART
    const foot = el('div', 'tv__foot')
    const words = el('div', 'tv__words')
    const name = el('button', 'tv__name')
    name.title = 'Rename or remove'
    const status = el('div', 'tv__status')
    words.append(name, status)
    const toggle = el('button', 'tv__switch')
    toggle.setAttribute('role', 'switch')
    foot.append(words, toggle)
    box.append(foot)
    const card: Card = { box, name, status, toggle, tv }

    toggle.addEventListener('click', async () => {
      const on = !card.tv.on
      toggle.disabled = true
      toggle.setAttribute('aria-checked', String(on))
      status.textContent = on ? 'Turning on' : 'Turning off'
      await change(() => worker.operate('turn', { id: tv.id, on }))
      toggle.disabled = false
    })

    name.addEventListener('click', () => {
      const form = el('form', 'tv__form')
      form.style.marginTop = '18px'
      const input = field('Name', card.tv.name)
      input.maxLength = 40
      const row = el('div', 'tv__row')
      const save = el('button', 'se-button se-button--primary', 'Save')
      save.type = 'submit'
      const cancel = el('button', 'tv__quiet', 'Cancel')
      const remove = el('button', 'tv__quiet tv__quiet--danger', 'Remove')
      row.append(save, cancel, remove)
      form.append(input, row)
      foot.hidden = true
      box.append(form)
      input.select()
      const close = () => {
        form.remove()
        foot.hidden = false
        name.focus()
      }
      cancel.addEventListener('click', close)
      form.addEventListener('keydown', (event) => event.key === 'Escape' && close())
      form.addEventListener('submit', async (event) => {
        event.preventDefault()
        if (await change(() => worker.operate('rename', { id: tv.id, name: input.value }))) close()
      })
      remove.addEventListener('click', async () => {
        if (remove.textContent === 'Remove') remove.textContent = 'You will need a new code. Remove?'
        else await change(() => worker.operate('remove', { id: tv.id }))
      })
    })
    return card
  }

  function draw({ tvs, week: days }: State): void {
    const sum = (key: 'skipped' | 'muted' | 'sponsors') => days.reduce((all, day) => all + day[key], 0)
    const [skipped, muted, sponsors] = [sum('skipped'), sum('muted'), sum('sponsors')]
    number.textContent = String(skipped + muted)
    split.textContent = `${skipped} skipped, ${muted} muted, and ${sponsors} sponsor ${sponsors === 1 ? 'segment' : 'segments'} jumped`
    const most = Math.max(1, ...days.map((day) => day.skipped + day.muted))
    const spoken: string[] = []
    if (week.childElementCount === 0) days.forEach(() => {
      const column = el('div', 'tv__day')
      column.append(el('div', 'tv__bar'), el('span'))
      week.append(column)
    })
    days.forEach((day, index) => {
      const column = week.children[index] as HTMLElement
      const [bar, letter] = column.children as unknown as [HTMLElement, HTMLElement]
      const ads = day.skipped + day.muted
      const date = new Date(`${day.day}T12:00:00`)
      bar.className = ads ? 'tv__bar tv__bar--some' : 'tv__bar'
      bar.style.height = `${Math.round((ads / most) * 88)}px`
      letter.textContent = date.toLocaleDateString(undefined, { weekday: 'narrow' })
      column.title = `${date.toLocaleDateString(undefined, { weekday: 'long' })}: ${ads}`
      spoken.push(column.title)
    })
    week.setAttribute('aria-label', `Ads by day. ${spoken.join(', ')}`)

    for (const [id, card] of cards) {
      if (tvs.some((tv) => tv.id === id)) continue
      card.box.remove()
      cards.delete(id)
    }
    for (const tv of tvs) {
      let card = cards.get(tv.id)
      if (!card) {
        card = makeCard(tv)
        cards.set(tv.id, card)
        grid.append(card.box)
      }
      card.tv = tv
      card.box.classList.toggle('tv__card--on', tv.on)
      card.name.textContent = tv.name
      card.status.textContent = statusOf(tv)
      card.toggle.setAttribute('aria-checked', String(tv.on))
      card.toggle.setAttribute('aria-label', `Skip ads on ${tv.name}`)
    }
  }

  async function refresh(): Promise<void> {
    const mine = (asked += 1)
    const answer = await worker.read('state', {})
    // A newer question, or a change that is still running, will draw instead.
    if (closed || changing > 0 || mine !== asked) return
    if (answer.ok) draw(answer.result)
    else problem.textContent = answer.message
  }

  add.addEventListener('click', async () => {
    problem.textContent = ''
    add.hidden = true
    link.hidden = false
    const name = field('Name, such as Living Room')
    name.maxLength = 40
    const code = field('12-digit TV code')
    code.inputMode = 'numeric'
    code.maxLength = 20
    const chips = el('div', 'tv__row')
    chips.hidden = true
    const fields = el('div', 'tv__row')
    fields.append(code, name)
    const row = el('div', 'tv__row')
    const submit = el('button', 'se-button se-button--primary', 'Link')
    submit.type = 'submit'
    const cancel = el('button', 'tv__quiet', 'Cancel')
    row.append(submit, cancel)
    link.replaceChildren(el('p', '', 'On the TV, open YouTube, then Settings, then Link with TV code.'), fields, chips, row)
    code.focus()
    const close = () => {
      link.hidden = true
      add.hidden = false
      add.focus()
    }
    cancel.addEventListener('click', close)
    link.onkeydown = (event) => void (event.key === 'Escape' && close())
    link.onsubmit = async (event) => {
      event.preventDefault()
      if (submit.disabled) return
      submit.disabled = true
      submit.textContent = 'Linking'
      const linked = await change(() => worker.operate('link', { code: code.value, name: name.value }))
      submit.disabled = false
      submit.textContent = 'Link'
      if (linked) close()
    }
    const near = await worker.read('nearby', {})
    if (!near.ok || near.result.length === 0) return
    chips.append(
      el('span', 'se-muted', 'On this Wi-Fi'),
      ...near.result.map((found) => {
        const chip = el('button', 'tv__chip', found)
        chip.addEventListener('click', () => void (name.value = found))
        return chip
      }),
    )
    chips.hidden = false
  })

  await refresh()
  studio.ready()
  const timer = setInterval(() => void refresh(), 3000)
  return () => {
    closed = true
    clearInterval(timer)
    outer.remove()
    style.remove()
  }
}
