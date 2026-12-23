import assert from 'node:assert/strict'
import { appendFileSync, chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { createFakeMainHost } from '@builddog/extension-sdk/testing'

import { countLines, lastWeek, noStats, type Stats } from '../extension/src/log'
import { activate, activateWith } from '../extension/src/main'
import { createSkipper, findAppleTvs, findPids, idOf } from '../extension/src/skipper'
import { manifest } from './manifest'

const line = (time: string, said: string, tv = 'home') => `2026-01-02 ${time},100 - iSponsorBlockTV-${tv} - INFO - ${said}\n`
const STARTED = 'Ad has started, muting'
const SKIP = 'Ad can be skipped, skipping'
const ENDED = 'Ad has ended, unmuting'

test('one ad counts once, however often the log repeats it', () => {
  let stats = countLines(noStats(), line('10:00:00', STARTED) + line('10:00:01', STARTED))
  assert.deepEqual(stats.days['2026-01-02'], { skipped: 0, muted: 1, sponsors: 0 })
  // It turns out that it can be skipped, in a later read of the log.
  stats = countLines(stats, line('10:00:05', SKIP) + line('10:00:06', SKIP) + line('10:00:07', ENDED))
  assert.deepEqual(stats.days['2026-01-02'], { skipped: 1, muted: 0, sponsors: 0 })
  // A second ad straight after a skipped one, then normal playing, which also says "ended".
  stats = countLines(stats, line('10:01:00', SKIP) + line('10:01:01', STARTED) + line('10:01:09', ENDED) + line('10:01:20', ENDED))
  assert.deepEqual(stats.days['2026-01-02'], { skipped: 2, muted: 1, sponsors: 0 })
  stats = countLines(stats, line('10:02:00', 'Skipping segment: seeking to 90'))
  assert.equal(stats.days['2026-01-02']?.sponsors, 1)
  assert.equal(stats.heard.home, new Date('2026-01-02T10:02:00').getTime())
  // The program often says that an ad ended and can be skipped again, a second apart, while it skips one ad.
  const twice = line('10:03:00', SKIP) + line('10:03:01', ENDED) + line('10:03:01', SKIP) + line('10:03:02', ENDED)
  stats = countLines(stats, twice + line('10:03:09', SKIP))
  assert.equal(stats.days['2026-01-02']?.skipped, 4, 'one ad that was said twice, then another')
})

test('the week ends today, and signing in is not hearing from the TV', () => {
  const stats = countLines(noStats(), line('10:00:00', STARTED) + line('10:00:01', 'Refreshed auth, lounge id token x', 'other'))
  const week = lastWeek(stats, new Date('2026-01-03T12:00:00').getTime())
  assert.equal(week.length, 7)
  assert.deepEqual(week.at(-2), { day: '2026-01-02', skipped: 0, muted: 1, sponsors: 0 })
  assert.equal(week.at(-1)?.muted, 0)
  assert.equal(stats.heard.other, undefined)
})

test('finds only the program itself, and only Apple TVs', () => {
  const ps = [
    '  11 /opt/Python.app/Contents/MacOS/Python ./venv/bin/iSponsorBlockTV --data /d/data start',
    '  12 /bin/zsh -c nohup ./venv/bin/iSponsorBlockTV --data /d/data start',
    '  13 /opt/Python /other/venv/bin/iSponsorBlockTV --data /other/data start',
  ].join('\n')
  assert.deepEqual(findPids(ps, '/d/data'), [11])
  const zone = [
    'Living\\032Room._airplay._tcp      TXT     "acl=0" "model=AppleTV14,1" "osvers=1"',
    'Dev\\032Mac._airplay._tcp          TXT     "acl=0" "model=Mac16,10"',
  ].join('\n')
  assert.deepEqual(findAppleTvs(zone), ['Living Room'])
})

test('turns TVs on and off, renames and removes them, and keeps the counts', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tv-'))
  mkdirSync(join(dir, 'data'))
  mkdirSync(join(dir, 'venv/bin'), { recursive: true })
  const program = join(dir, 'venv/bin/iSponsorBlockTV')
  // Stands in for the real program: it only waits to be told to quit.
  writeFileSync(program, '#!/usr/bin/python3\nimport signal, sys\nsignal.signal(signal.SIGINT, lambda *_: sys.exit())\nsignal.pause()\n')
  chmodSync(program, 0o755)
  const home = { screen_id: 'home', name: 'YouTube on TV', offset: 0 }
  const friend = { screen_id: 'friend', name: 'Friend', offset: 0 }
  const config = () => JSON.parse(readFileSync(join(dir, 'data/config.json'), 'utf8'))
  writeFileSync(join(dir, 'data/config.json'), JSON.stringify({ devices: [home], all_tvs: [home, friend], mute_ads: true }))
  let kept: Stats | undefined
  const skipper = createSkipper({ get: async () => kept, set: async (stats) => void (kept = stats) }, dir)
  const on = async () => (await skipper.state()).tvs.map((tv) => [tv.name, tv.on])
  try {
    assert.deepEqual(await on(), [['YouTube on TV', false], ['Friend', false]], 'not running, so all are off')
    await skipper.rename(idOf('home'), 'Living Room')
    await skipper.turn(idOf('home'), true)
    assert.deepEqual(await on(), [['Living Room', true], ['Friend', false]])
    appendFileSync(join(dir, 'run.log'), line('10:00:00', SKIP) + line('10:00:01', ENDED))
    // This empties the log, and the ad in it still counts.
    await skipper.turn(idOf('friend'), true)
    assert.deepEqual(await on(), [['Living Room', true], ['Friend', true]])
    assert.equal(kept?.days['2026-01-02']?.skipped, 1)
    await skipper.turn(idOf('home'), false)
    assert.deepEqual(config().devices, [friend])
    assert.equal(config().mute_ads, true)
    await skipper.remove(idOf('friend'))
    assert.deepEqual(await on(), [['Living Room', false]], 'the last one that was on is gone, so it stopped')
  } finally {
    for (const tv of (await skipper.state()).tvs) await skipper.turn(tv.id, false)
  }
})

test('the worker checks what the page sends, and declares all that it uses', async () => {
  const fake = createFakeMainHost({ manifest })
  activateWith(fake.host, createSkipper({ get: async () => undefined, set: async () => {} }, '/nowhere'))
  const bad = await fake.methods.operate('link', { code: '123', name: 'TV' })
  assert.equal(!bad.ok && bad.message, 'The TV code is 12 digits.')
  const unnamed = await fake.methods.operate('link', { code: '123456789012', name: ' ' })
  assert.equal(!unnamed.ok && unnamed.message, 'Give the TV a name.')
  const missing = await fake.methods.operate('link', { code: '123456789012', name: 'TV' })
  assert.match(missing.ok ? '' : missing.message, /not installed/)
  const gone = await fake.methods.operate('turn', { id: 'x', on: true })
  assert.equal(!gone.ok && gone.message, 'That TV is not linked any more.')
  const real = createFakeMainHost({ manifest })
  activate(real.host)
  assert.deepEqual([...fake.undeclared, ...real.undeclared], [])
})
