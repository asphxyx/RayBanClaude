/**
 * End-to-end test of the channel server: simulates Claude Code (MCP over stdio)
 * and the iPhone app (HTTP + WebSocket). Runs with `bun test`.
 */

import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import type { Subprocess } from 'bun'

const TEST_PORT = 18797
const BASE = `http://127.0.0.1:${TEST_PORT}`
const WAIT_MS = 5000
const POLL_MS = 50
const AUTH_ATTEMPTS = 10
const HTTP_OK = 200
const HTTP_ACCEPTED = 202
const HTTP_BAD_REQUEST = 400
const HTTP_UNAUTHORIZED = 401
const HTTP_FORBIDDEN = 403
const HTTP_UNSUPPORTED_MEDIA = 415
const HTTP_TOO_MANY = 429
const JSONRPC = '2.0'
const PROTOCOL = '2025-06-18'
const PERMISSION_ID = 'tbxkq'
const DENIED_PERMISSION_ID = 'tbxkr'
const HTTP_SERVICE_UNAVAILABLE = 503
const WS_CLOSE_TOKEN_ROTATED = 4001
const NEW_TOKEN = 'ab'.repeat(24) // eslint-disable-line ts-patterns/no-magic-numbers
const TEN_MINUTES_SECONDS = 600
/** A word that occurs exactly once splits the text into two parts. */
const ONE_OCCURRENCE_PARTS = 2
const NOT_A_STRING = 42
/** Smallest dummy "JPEG": magic bytes plus padding bytes (the server only checks the header). */
const FAKE_JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(28).fill(0)]) // eslint-disable-line ts-patterns/no-magic-numbers

interface RpcMessage {
  readonly jsonrpc: string
  readonly id?: number
  readonly method?: string
  readonly params?: Record<string, unknown>
  readonly result?: Record<string, unknown>
}

const home = mkdtempSync(join(tmpdir(), 'raybanclaude-test-'))
const saveFolder = join(home, 'saved')
const configFile = join(home, 'glasses.config.json')
const stateDir = join(home, '.claude', 'channels', 'raybanclaude')
const baseConfig = { saveFolder, watch: { intervalSeconds: 5, timeoutMinutes: 10, maxDimension: 768 } }
/** Everything except navigation is switched on here; the defaults are covered in lib.test.ts */
const ENABLED_ACTIONS = ['timer', 'alarm', 'cancel_timer', 'call', 'message', 'reminder', 'save_photo', 'location']
writeFileSync(configFile, JSON.stringify({ ...baseConfig, phoneActions: ENABLED_ACTIONS }))
const testEnv = {
  ...process.env, HOME: home, USERPROFILE: home, RAYBANCLAUDE_PORT: String(TEST_PORT), RAYBANCLAUDE_NO_BROWSER: '1', RAYBANCLAUDE_CONFIG: configFile,
  // Loopback only: a listener on the Tailscale address at the test port would raise the Windows firewall popup
  RAYBANCLAUDE_LOOPBACK_ONLY: '1',
}
const received: RpcMessage[] = []
const state = { rpcId: 0, buffer: '', token: '' }
let proc: Subprocess<'pipe', 'pipe', 'pipe'>

async function waitFor<TValue>(probe: () => TValue | undefined, label: string): Promise<TValue> {
  const deadline = Date.now() + WAIT_MS
  while (Date.now() < deadline) { // eslint-disable-line ts-patterns/no-loop-statements
    const value = probe()
    if (value !== undefined) return value
    await Bun.sleep(POLL_MS)
  }
  throw new Error(`Timeout: ${label}`)
}

function send(message: Record<string, unknown>): void {
  proc.stdin.write(JSON.stringify({ jsonrpc: JSONRPC, ...message }) + '\n')
  proc.stdin.flush()
}

async function rpc(method: string, params: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  state.rpcId++
  const id = state.rpcId
  send({ id, method, params })
  const reply = await waitFor(() => received.find(m => m.id === id), method)
  return reply.result ?? {}
}

async function readStdout(): Promise<void> {
  const decoder = new TextDecoder()
  // Collect JSON-RPC messages line by line
  await proc.stdout.pipeTo(new WritableStream({
    write(chunk) {
      state.buffer += decoder.decode(chunk)
      const lines = state.buffer.split('\n')
      state.buffer = lines.pop() ?? ''
      lines.filter(Boolean).forEach(line => received.push(JSON.parse(line)))
    },
  }))
}

function notification(method: string, match: (p: Record<string, unknown>) => boolean): Promise<Record<string, unknown>> {
  return waitFor(() => received.find(m => m.method === method && match(m.params ?? {}))?.params, method)
}

function authed(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(BASE + path, { ...init, headers: { Authorization: `Bearer ${state.token}`, ...(init.headers ?? {}) } })
}

/** Latest /api/status, refreshed in the background by statusProbe() – lets waitFor() stay synchronous. */
const fetchStatus = { watching: undefined as boolean | undefined }
async function statusProbe(): Promise<void> {
  fetchStatus.watching = ((await (await authed('/api/status')).json()) as { watching: boolean }).watching
}

async function openSocket(): Promise<{ ws: WebSocket; inbox: Record<string, unknown>[] }> {
  const inbox: Record<string, unknown>[] = []
  const ws = new WebSocket(`ws://127.0.0.1:${TEST_PORT}/ws`, { headers: { Authorization: `Bearer ${state.token}` } })
  ws.onmessage = ev => inbox.push(JSON.parse(String(ev.data)))
  await waitFor(() => inbox.find(m => m.type === 'status'), 'WS-Status')
  return { ws, inbox }
}

beforeAll(async () => {
  proc = Bun.spawn([process.execPath, join(import.meta.dir, '..', 'server.ts')], {
    stdin: 'pipe',
    stdout: 'pipe',
    stderr: 'pipe',
    env: testEnv,
  })
  void readStdout()
  await rpc('initialize', { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'test', version: '1' } })
  send({ method: 'notifications/initialized' })
  await waitForHealth()
})

async function waitForHealth(): Promise<void> {
  const deadline = Date.now() + WAIT_MS
  while (Date.now() < deadline) { // eslint-disable-line ts-patterns/no-loop-statements
    const ok = await fetch(`${BASE}/health`).then(r => r.ok, () => false)
    if (ok) return
    await Bun.sleep(POLL_MS)
  }
  throw new Error('HTTP server does not start')
}

afterAll(() => {
  proc?.kill()
  rmSync(home, { recursive: true, force: true })
})

describe('MCP side', () => {
  test('reports channel and permission capabilities as well as ten tools', async () => {
    const init = received.find(m => m.id === 1)?.result ?? {}
    const caps = (init.capabilities ?? {}) as Record<string, Record<string, unknown>>
    expect(caps.experimental?.['claude/channel']).toEqual({})
    expect(caps.experimental?.['claude/channel/permission']).toEqual({})
    const tools = (await rpc('tools/list')).tools as { name: string }[]
    expect(tools.map(t => t.name).sort()).toEqual(['confirm_action', 'edit_message', 'forget', 'phone_action', 'remember', 'reply', 'request_photo', 'save_that', 'set_watching', 'watch_pass'])
  })
})

describe('HTTP security', () => {
  test('/health is public but reveals nothing', async () => {
    const res = await fetch(`${BASE}/health`)
    expect(res.status).toBe(HTTP_OK)
    expect(await res.json()).toEqual({ status: 'ok', mode: 'channel', auth: 'required' })
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('access-control-allow-origin')).toBeNull()
  })

  test('/api/local returns the token only to localhost with a matching Host header', async () => {
    const ok = await fetch(`${BASE}/api/local`)
    expect(ok.status).toBe(HTTP_OK)
    const local = (await ok.json()) as { token: string } // response shape of /api/local
    state.token = local.token
    // 48 hex characters (24 random bytes). Matches: "ab12…" (48 characters); rejects: "short".
    // https://regex101.com/?flavor=javascript&regex=%5E%5B0-9a-f%5D%7B48%7D%24&flags=m&testString=0123456789abcdef0123456789abcdef0123456789abcdef%0Ashort
    expect(state.token).toMatch(/^[0-9a-f]{48}$/)
    const rebinding = await fetch(`${BASE}/api/local`, { headers: { Host: 'evil.example' } })
    expect(rebinding.status).toBe(HTTP_FORBIDDEN)
    const foreignOrigin = await fetch(`${BASE}/api/local`, { headers: { Origin: 'http://evil.example' } })
    expect(foreignOrigin.status).toBe(HTTP_FORBIDDEN)
  })

  test('protected routes require the token', async () => {
    expect((await fetch(`${BASE}/api/status`)).status).toBe(HTTP_UNAUTHORIZED)
    expect((await authed('/api/status')).status).toBe(HTTP_OK)
  })

  test('token in the URL is not accepted (Authorization header only)', async () => {
    const res = await fetch(`${BASE}/ws?token=${state.token}`)
    expect(res.status).toBe(HTTP_UNAUTHORIZED)
  })

  test('path traversal on /files is rejected', async () => {
    const res = await authed('/files/..%2F.channel-token')
    expect(res.status).toBe(HTTP_BAD_REQUEST)
  })

  test('upload without a real image is rejected', async () => {
    const form = new FormData()
    form.set('text', 'Test')
    form.set('image', new Blob(['<?php echo 1; ?> no image here']), 'x.jpg')
    expect((await authed('/upload', { method: 'POST', body: form })).status).toBe(HTTP_UNSUPPORTED_MEDIA)
  })
})

describe('Message flow app ↔ Claude', () => {
  test('text + image via WebSocket arrive at Claude as a channel notification', async () => {
    const { ws, inbox } = await openSocket()
    ws.send(JSON.stringify({ id: 'ios-1', text: 'What do you see?', source: 'rayban', mode: 'General', mode_prompt: 'Be helpful.', image: Buffer.from(FAKE_JPEG).toString('base64') }))
    const params = await notification('notifications/claude/channel', p => (p.meta as Record<string, string>)?.message_id === 'ios-1')
    const meta = params.meta as Record<string, string>
    expect(meta.device).toBe('rayban')
    expect(meta.mode).toBe('General')
    expect(meta.file_path).toContain('rayban.jpg')
    expect(String(params.content)).toContain('[Mode “General”: Be helpful.]')
    await waitFor(() => inbox.find(m => m.type === 'ack' && m.id === 'ios-1'), 'ack')
    ws.close()
  })

  test('reply tool reaches the app', async () => {
    const { ws, inbox } = await openSocket()
    const result = await rpc('tools/call', { name: 'reply', arguments: { text: 'A red apple.', reply_to: 'ios-1' } })
    expect(result.isError).toBeFalsy()
    const reply = await waitFor(() => inbox.find(m => m.type === 'reply'), 'reply')
    expect(reply.text).toBe('A red apple.')
    expect(reply.reply_to).toBe('ios-1')
    ws.close()
  })

  test('request_photo → app uploads photo → Claude receives it with request_id', async () => {
    const { ws, inbox } = await openSocket()
    await rpc('tools/call', { name: 'request_photo', arguments: { reason: 'Reading text' } })
    const request = await waitFor(() => inbox.find(m => m.type === 'capture_request'), 'capture_request')
    const form = new FormData()
    form.set('source', 'rayban')
    form.set('in_reply_to', String(request.id))
    form.set('image', new Blob([FAKE_JPEG], { type: 'image/jpeg' }), 'photo.jpg')
    expect((await authed('/upload', { method: 'POST', body: form })).status).toBe(HTTP_ACCEPTED)
    const params = await notification('notifications/claude/channel', p => (p.meta as Record<string, string>)?.request_id === request.id)
    expect(params.content).toBe('(requested photo)')
    ws.close()
  })

  test('the camera frame is deleted as soon as Claude has answered it', async () => {
    const { ws } = await openSocket()
    ws.send(JSON.stringify({ id: 'ios-frame', text: 'What is this?', source: 'rayban', image: Buffer.from(FAKE_JPEG).toString('base64') }))
    const params = await notification('notifications/claude/channel', p => (p.meta as Record<string, string>)?.message_id === 'ios-frame')
    const path = (params.meta as Record<string, string>).file_path
    expect(existsSync(path)).toBe(true)
    await rpc('tools/call', { name: 'reply', arguments: { text: 'A mug.', reply_to: 'ios-frame' } })
    expect(existsSync(path)).toBe(false)
    ws.close()
  })

  test('permission relay: only the word "confirm" approves, anything else denies', async () => {
    const { ws, inbox } = await openSocket()
    send({ method: 'notifications/claude/channel/permission_request', params: { request_id: PERMISSION_ID, tool_name: 'Bash', description: 'List files', input_preview: 'ls' } })
    const ask = await waitFor(() => inbox.find(m => m.type === 'permission_request'), 'permission_request')
    expect(ask.tool_name).toBe('Bash')
    ws.send(JSON.stringify({ type: 'permission', request_id: PERMISSION_ID, behavior: 'allow', phrase: 'Confirm.' }))
    const verdict = await notification('notifications/claude/channel/permission', p => p.request_id === PERMISSION_ID)
    expect(verdict.behavior).toBe('allow')

    send({ method: 'notifications/claude/channel/permission_request', params: { request_id: DENIED_PERMISSION_ID, tool_name: 'Bash', description: 'Delete files', input_preview: 'rm -rf x' } })
    await waitFor(() => inbox.find(m => m.type === 'permission_request' && m.request_id === DENIED_PERMISSION_ID), 'second permission_request')
    // "allow" without the spoken word (e.g. a misheard "yes") is a no
    ws.send(JSON.stringify({ type: 'permission', request_id: DENIED_PERMISSION_ID, behavior: 'allow', phrase: 'yes do it' }))
    const denied = await notification('notifications/claude/channel/permission', p => p.request_id === DENIED_PERMISSION_ID)
    expect(denied.behavior).toBe('deny')
    ws.close()
  })
})

describe('Spoken confirmation (confirm_action)', () => {
  const grantsDir = join(stateDir, 'grants')
  const grantCount = (): number => (existsSync(grantsDir) ? readdirSync(grantsDir).length : 0)

  test('"confirm" → CONFIRMED and a one-time grant for exactly that command', async () => {
    const { ws, inbox } = await openSocket()
    const pending = rpc('tools/call', { name: 'confirm_action', arguments: { action: 'Push the branch main to GitHub.', command: 'git push origin main' } })
    const ask = await waitFor(() => inbox.find(m => m.type === 'permission_request' && m.tool_name === 'confirm'), 'read-back')
    expect(ask.description).toBe('Push the branch main to GitHub.')
    expect(ask.input_preview).toBe('git push origin main')
    ws.send(JSON.stringify({ type: 'permission', request_id: ask.request_id, behavior: 'allow', phrase: 'confirm' }))
    expect(JSON.stringify((await pending).content)).toContain('CONFIRMED –')
    expect(grantCount()).toBe(1)
    ws.close()
  })

  test('any other answer → NOT CONFIRMED and no grant', async () => {
    const { ws, inbox } = await openSocket()
    const before = grantCount()
    const pending = rpc('tools/call', { name: 'confirm_action', arguments: { action: 'Delete the build folder.', command: 'rm -rf build' } })
    const ask = await waitFor(() => inbox.find(m => m.type === 'permission_request' && m.description === 'Delete the build folder.'), 'read-back')
    ws.send(JSON.stringify({ type: 'permission', request_id: ask.request_id, behavior: 'allow', phrase: 'confirm it later maybe' }))
    expect(JSON.stringify((await pending).content)).toContain('NOT CONFIRMED')
    expect(grantCount()).toBe(before)
    ws.close()
  })

  test('without a connected phone nothing can be confirmed', async () => {
    const result = await rpc('tools/call', { name: 'confirm_action', arguments: { action: 'Push.' } })
    expect(result.isError).toBe(true)
  })

  test('a call is read back by the server itself and does not happen without "confirm"', async () => {
    const { ws, inbox } = await openSocket()
    const pending = rpc('tools/call', { name: 'phone_action', arguments: { action: 'call', contact: 'Mom' } })
    const ask = await waitFor(() => inbox.find(m => m.type === 'permission_request' && m.description === 'Call Mom.'), 'call read-back')
    ws.send(JSON.stringify({ type: 'permission', request_id: ask.request_id, behavior: 'deny' }))
    expect(JSON.stringify((await pending).content)).toContain('NOT CONFIRMED')
    expect(inbox.some(m => m.type === 'phone_action')).toBe(false)
    ws.close()
  })
})

describe('Live watching', () => {
  const frame = (id: string): string => JSON.stringify({ id, watch: true, source: 'rayban', image: Buffer.from(FAKE_JPEG).toString('base64') })
  const channelMessage = (id: string): Promise<Record<string, unknown>> =>
    notification('notifications/claude/channel', p => (p.meta as Record<string, string>)?.message_id === id)
  const arrived = (id: string): boolean =>
    received.some(m => m.method === 'notifications/claude/channel' && (m.params?.meta as Record<string, string>)?.message_id === id)

  test('is off by default: the status says so and watch frames are dropped', async () => {
    const { ws, inbox } = await openSocket()
    const status = inbox.find(m => m.type === 'status') as { watch: Record<string, unknown>; confirm_word: string }
    expect(status.confirm_word).toBe('confirm')
    expect(status.watch).toMatchObject({ active: false, interval_seconds: 5, timeout_minutes: 10, max_dimension: 768 })
    ws.send(frame('w-off'))
    await waitFor(() => inbox.find(m => m.type === 'watch' && m.active === false), 'watch off notice')
    expect(arrived('w-off')).toBe(false)
    ws.close()
  })

  test('start → frames reach Claude with the goal, one at a time; stop and disconnect end it', async () => {
    const { ws, inbox } = await openSocket()
    ws.send(JSON.stringify({ type: 'watch_start', goal: 'the kettle boiling' }))
    const on = await waitFor(() => inbox.find(m => m.type === 'watch' && m.active === true), 'watch on')
    expect(on.goal).toBe('the kettle boiling')

    ws.send(frame('w-1'))
    const first = await channelMessage('w-1')
    expect((first.meta as Record<string, string>).watch).toBe('1')
    expect(String(first.content)).toContain('the kettle boiling')
    const path = (first.meta as Record<string, string>).file_path

    // Claude has not answered w-1 yet – the next frame is skipped, not queued
    ws.send(frame('w-2'))
    ws.send(JSON.stringify({ type: 'ping' }))
    await Bun.sleep(POLL_MS * 2)
    expect(arrived('w-2')).toBe(false)

    await rpc('tools/call', { name: 'watch_pass', arguments: {} })
    expect(existsSync(path)).toBe(false)
    ws.send(frame('w-3'))
    await channelMessage('w-3')
    await rpc('tools/call', { name: 'reply', arguments: { text: 'The kettle is boiling.', reply_to: 'w-3' } })
    const spoken = await waitFor(() => inbox.find(m => m.type === 'reply' && m.reply_to === 'w-3'), 'watch reply')
    expect(spoken.watch).toBe(true)

    ws.send(JSON.stringify({ type: 'watch_stop' }))
    const off = await waitFor(() => inbox.find(m => m.type === 'watch' && m.active === false), 'watch off')
    expect(off.reason).toBe('user')

    ws.send(JSON.stringify({ type: 'watch_start' }))
    await waitFor(() => inbox.filter(m => m.type === 'watch' && m.active === true)[1], 'watch on again')
    ws.close()
    await Bun.sleep(POLL_MS * 2)
    await statusProbe()
    expect(fetchStatus.watching).toBe(false)
  })

  test('set_watching lets Claude switch it on and off for the user', async () => {
    const { ws, inbox } = await openSocket()
    const on = await rpc('tools/call', { name: 'set_watching', arguments: { active: true, goal: 'my bus' } })
    expect(JSON.stringify(on.content)).toContain('my bus')
    await waitFor(() => inbox.find(m => m.type === 'watch' && m.active === true && m.goal === 'my bus'), 'watch on')
    await rpc('tools/call', { name: 'set_watching', arguments: { active: false } })
    const off = await waitFor(() => inbox.find(m => m.type === 'watch' && m.active === false), 'watch off')
    expect(off.reason).toBe('claude')
    ws.close()
  })
})

describe('Nothing is kept unless the user says "save that"', () => {
  test('save_that writes the last frame and the note to the save folder', async () => {
    expect(existsSync(saveFolder)).toBe(false)
    const { ws } = await openSocket()
    ws.send(JSON.stringify({ id: 'save-1', text: 'Save that', source: 'rayban', image: Buffer.from(FAKE_JPEG).toString('base64') }))
    await notification('notifications/claude/channel', p => (p.meta as Record<string, string>)?.message_id === 'save-1')
    const result = await rpc('tools/call', { name: 'save_that', arguments: { note: 'Parking level 3' } })
    expect(result.isError).toBeFalsy()
    const files = readdirSync(saveFolder).sort()
    expect(files.map(f => f.slice(f.lastIndexOf('.')))).toEqual(['.jpg', '.txt'])
    expect(readFileSync(join(saveFolder, files[1]), 'utf8')).toBe('Parking level 3\n')
    ws.close()
  })

  test('the inbox holds no frame once every message was answered', async () => {
    const { ws } = await openSocket()
    await rpc('tools/call', { name: 'reply', arguments: { text: 'Saved.', reply_to: 'save-1' } })
    // Only the requested photo nobody replied to may still be there (it is swept after two minutes)
    expect(readdirSync(join(stateDir, 'inbox')).length).toBeLessThanOrEqual(1)
    ws.close()
  })
})

describe('Pairing', () => {
  test('the pairing link points to the Tailscale name – or says clearly that Tailscale is missing', async () => {
    const local = (await (await fetch(`${BASE}/api/local`)).json()) as { tailscale: string | null; tailscaleName: string | null; listening: string[]; warning: string | null; selfCheck: unknown }
    const res = await fetch(`${BASE}/api/pair-link`)
    // The test server runs loopback-only and has to say so on the dashboard
    expect(local.listening).toEqual(['127.0.0.1'])
    // No Tailscale listener, so there is nothing to self-check – and no PASS may be claimed
    expect(local.selfCheck).toBeNull()
    expect(local.warning).toContain('the phone cannot connect')
    if (!local.tailscale) {
      expect(res.status).toBe(HTTP_SERVICE_UNAVAILABLE)
      return
    }
    const link = new URL(((await res.json()) as { link: string }).link)
    expect(link.protocol).toBe('raybanclaude:')
    expect(link.searchParams.get('host')).toBe(local.tailscaleName ?? local.tailscale)
    expect(link.searchParams.get('token')).toBe(state.token)
  })
})

describe('Phone actions (phone_action)', () => {
  test('timer goes to the app, its result back to Claude', async () => {
    const { ws, inbox } = await openSocket()
    const pending = rpc('tools/call', { name: 'phone_action', arguments: { action: 'timer', duration_seconds: TEN_MINUTES_SECONDS, label: 'Pasta' } })
    const action = await waitFor(() => inbox.find(m => m.type === 'phone_action'), 'phone_action')
    expect(action.action).toBe('timer')
    expect(action.duration_seconds).toBe(TEN_MINUTES_SECONDS)
    expect(action.label).toBe('Pasta')
    ws.send(JSON.stringify({ type: 'action_result', id: action.id, ok: true, message: 'Timer “Pasta” running (10 min)' }))
    const result = await pending
    expect(JSON.stringify(result.content)).toContain('done')
    expect(result.isError).toBeFalsy()
    ws.close()
  })

  test('reminder, save photo and location go to the app', async () => {
    const { ws, inbox } = await openSocket()
    const answer = (action: Record<string, unknown>): void =>
      ws.send(JSON.stringify({ type: 'action_result', id: action.id, ok: true, message: `${String(action.action)} done` }))

    const reminder = rpc('tools/call', { name: 'phone_action', arguments: { action: 'reminder', text: 'Dentist', date: '2026-10-20', time: '09:00' } })
    const sentReminder = await waitFor(() => inbox.find(m => m.action === 'reminder'), 'reminder')
    expect(sentReminder.text).toBe('Dentist')
    expect(sentReminder.date).toBe('2026-10-20')
    answer(sentReminder)
    expect((await reminder).isError).toBeFalsy()

    const photo = rpc('tools/call', { name: 'phone_action', arguments: { action: 'save_photo' } })
    answer(await waitFor(() => inbox.find(m => m.action === 'save_photo'), 'save_photo'))
    expect((await photo).isError).toBeFalsy()

    const place = rpc('tools/call', { name: 'phone_action', arguments: { action: 'location', label: 'Car parked' } })
    const sentPlace = await waitFor(() => inbox.find(m => m.action === 'location'), 'location')
    expect(sentPlace.label).toBe('Car parked')
    answer(sentPlace)
    expect(JSON.stringify((await place).content)).toContain('done')
    ws.close()
  })

  test('invalid input is rejected before anything goes to the phone', async () => {
    const { ws, inbox } = await openSocket()
    const zero = await rpc('tools/call', { name: 'phone_action', arguments: { action: 'timer', duration_seconds: 0 } })
    expect(zero.isError).toBe(true)
    const badTime = await rpc('tools/call', { name: 'phone_action', arguments: { action: 'alarm', time: '25:00' } })
    expect(badTime.isError).toBe(true)
    const noTarget = await rpc('tools/call', { name: 'phone_action', arguments: { action: 'call' } })
    expect(noTarget.isError).toBe(true)
    const unknown = await rpc('tools/call', { name: 'phone_action', arguments: { action: 'format_disk' } })
    expect(unknown.isError).toBe(true)
    const badDate = await rpc('tools/call', { name: 'phone_action', arguments: { action: 'reminder', text: 'Dentist', date: '20.10.2026' } })
    expect(badDate.isError).toBe(true)
    const noText = await rpc('tools/call', { name: 'phone_action', arguments: { action: 'reminder', time: '09:00' } })
    expect(noText.isError).toBe(true)
    expect(inbox.some(m => m.type === 'phone_action')).toBe(false)
    ws.close()
  })

  test('the phone is told which actions are switched on', async () => {
    const { ws, inbox } = await openSocket()
    const status = await waitFor(() => inbox.find(m => m.type === 'status'), 'status')
    expect(status.phone_actions).toEqual(ENABLED_ACTIONS)
    ws.close()
  })

  test('a switched-off action is refused on the PC, explained out loud and never reaches the phone', async () => {
    const { ws, inbox } = await openSocket()
    const result = await rpc('tools/call', { name: 'phone_action', arguments: { action: 'navigate', destination: 'Main Street 1' } })
    expect(result.isError).toBe(true)
    expect(JSON.stringify(result.content)).toContain('REFUSED')
    const spoken = await waitFor(() => inbox.find(m => m.type === 'reply'), 'spoken explanation')
    expect(spoken.text).toBe('Navigation is switched off. To allow it, add "navigate" to phoneActions in glasses.config.json on the PC.')
    expect(inbox.some(m => m.type === 'phone_action' || m.type === 'permission_request')).toBe(false)
    ws.close()
  })

  test('the list is read fresh: switching an action off takes effect without a restart', async () => {
    const { ws, inbox } = await openSocket()
    writeFileSync(configFile, JSON.stringify({ ...baseConfig, phoneActions: ['timer'] }))
    const call = await rpc('tools/call', { name: 'phone_action', arguments: { action: 'call', contact: 'Mom' } })
    writeFileSync(configFile, JSON.stringify({ ...baseConfig, phoneActions: ENABLED_ACTIONS }))
    expect(call.isError).toBe(true)
    expect(JSON.stringify(call.content)).toContain('Phone calls are switched off')
    expect(inbox.some(m => m.type === 'phone_action' || m.type === 'permission_request')).toBe(false)
    ws.close()
  })
})

describe('Memory', () => {
  const channelMessage = (id: string): Promise<Record<string, unknown>> =>
    notification('notifications/claude/channel', p => (p.meta as Record<string, string>)?.message_id === id)

  test('the app memory list reaches Claude with the first message – not again afterwards', async () => {
    const { ws } = await openSocket()
    ws.send(JSON.stringify({ type: 'memory_sync', items: ['Daughter is called Mia', 'daughter is called mia', NOT_A_STRING, 'Drinks espresso'] }))
    ws.send(JSON.stringify({ id: 'mem-1', text: 'Hello' }))
    const first = String((await channelMessage('mem-1')).content)
    expect(first).toContain('- Daughter is called Mia')
    expect(first).toContain('- Drinks espresso')
    expect(first.split('Mia').length).toBe(ONE_OCCURRENCE_PARTS) // duplicate entry was removed
    expect(first.endsWith('Hello')).toBe(true)
    ws.send(JSON.stringify({ id: 'mem-2', text: 'And now?' }))
    expect((await channelMessage('mem-2')).content).toBe('And now?')
    ws.close()
  })

  test('remember and forget change the list in the app', async () => {
    const { ws, inbox } = await openSocket()
    const saved = await rpc('tools/call', { name: 'remember', arguments: { fact: 'Drives a blue Golf' } })
    expect(saved.isError).toBeFalsy()
    const add = await waitFor(() => inbox.find(m => m.type === 'memory' && m.op === 'add'), 'memory add')
    expect(add.items).toEqual(['Drives a blue Golf'])
    const removed = await rpc('tools/call', { name: 'forget', arguments: { fact: 'espresso' } })
    expect(JSON.stringify(removed.content)).toContain('Drinks espresso')
    const remove = await waitFor(() => inbox.find(m => m.type === 'memory' && m.op === 'remove'), 'memory remove')
    expect(remove.items).toEqual(['Drinks espresso'])
    const nothing = await rpc('tools/call', { name: 'forget', arguments: { fact: 'Parachute' } })
    expect(JSON.stringify(nothing.content)).toContain('Nothing is stored')
    ws.close()
  })

  test('an emptied list is communicated to Claude', async () => {
    const { ws } = await openSocket()
    ws.send(JSON.stringify({ type: 'memory_sync', items: [] }))
    ws.send(JSON.stringify({ id: 'mem-3', text: 'What do you know about me?' }))
    expect(String((await channelMessage('mem-3')).content)).toContain('cleared their memory list')
    ws.close()
  })

  test('memory switched off: nothing is sent or remembered', async () => {
    const { ws, inbox } = await openSocket()
    ws.send(JSON.stringify({ type: 'memory_sync', items: ['Secret fact'], enabled: false }))
    ws.send(JSON.stringify({ id: 'mem-4', text: 'Hello' }))
    expect((await channelMessage('mem-4')).content).toBe('Hello')
    const refused = await rpc('tools/call', { name: 'remember', arguments: { fact: 'Likes tea' } })
    expect(refused.isError).toBe(true)
    expect(inbox.some(m => m.type === 'memory')).toBe(false)
    ws.close()
  })
})

describe('Token rotation', () => {
  test('a new token file takes effect without a restart and disconnects paired phones', async () => {
    const { ws } = await openSocket()
    const closed = new Promise<number>(resolve => { ws.onclose = ev => resolve(ev.code) })
    const oldToken = state.token
    mkdirSync(stateDir, { recursive: true })
    writeFileSync(join(stateDir, '.channel-token'), NEW_TOKEN)
    expect(await Promise.race([closed, Bun.sleep(WAIT_MS).then(() => 0)])).toBe(WS_CLOSE_TOKEN_ROTATED)
    state.token = NEW_TOKEN
    expect((await authed('/api/status')).status).toBe(HTTP_OK)
    expect((await fetch(`${BASE}/api/status`, { headers: { Authorization: `Bearer ${oldToken}` } })).status).toBe(HTTP_UNAUTHORIZED)
  })
})

describe('Brute-force protection', () => {
  test(`locked after ${AUTH_ATTEMPTS} wrong tokens`, async () => {
    const attempts = Array.from({ length: AUTH_ATTEMPTS }, () =>
      fetch(`${BASE}/api/status`, { headers: { Authorization: 'Bearer wrong' } }))
    await Promise.all(attempts)
    const locked = await fetch(`${BASE}/api/status`, { headers: { Authorization: `Bearer ${state.token}` } })
    expect(locked.status).toBe(HTTP_TOO_MANY)
  })
})

describe('Lifecycle', () => {
  test('process ends when Claude Code closes the connection (no orphaned port)', async () => {
    proc.stdin.end()
    const code = await Promise.race([proc.exited, Bun.sleep(WAIT_MS).then(() => 'timeout')])
    expect(code).toBe(0)
  })
})
