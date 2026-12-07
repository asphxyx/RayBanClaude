#!/usr/bin/env bun
/**
 * Proves the PC side without glasses AND without a Claude session: starts the channel
 * server on a spare port with a throw-away home folder, plays "Claude" over MCP with canned
 * behaviour, and runs the fake phone against it.
 *
 *   bun test/stand-in.ts
 *
 * The stand-in answers every utterance through the `reply` tool, passes on watch frames, and
 * for an utterance containing "delete" first calls `confirm_action` – so the read-back and
 * the "confirm" gate are exercised too. For the same test with the real Claude, run
 * start-glasses.cmd and then `bun test/fake-phone.ts`.
 */

import { existsSync, mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import type { Subprocess } from 'bun'

const PORT = 18796
const JSONRPC = '2.0'
const PROTOCOL = '2025-06-18'
const CHANNEL_METHOD = 'notifications/claude/channel'
const WAIT_MS = 10_000
const POLL_MS = 50
const EXIT_FAILED = 1
const RISKY_WORD = 'delete'
const RISKY_COMMAND = 'rm -rf build'

interface Rpc {
  readonly id?: number
  readonly method?: string
  readonly params?: { readonly content?: string; readonly meta?: Readonly<Record<string, string>> }
  readonly result?: { readonly content?: readonly { readonly text?: string }[] }
}

const home = mkdtempSync(join(tmpdir(), 'raybanclaude-standin-'))
const env = {
  ...process.env, HOME: home, USERPROFILE: home, RAYBANCLAUDE_PORT: String(PORT), RAYBANCLAUDE_NO_BROWSER: '1',
  RAYBANCLAUDE_OPEN_DASHBOARD: '', RAYBANCLAUDE_CONFIG: join(home, 'glasses.config.json'),
}
const state = { rpcId: 0, buffer: '' }
const results = new Map<number, Rpc>()
const server: Subprocess<'pipe', 'pipe', 'inherit'> = Bun.spawn([process.execPath, join(import.meta.dir, '..', 'server.ts')], {
  stdin: 'pipe', stdout: 'pipe', stderr: 'inherit', env,
})

function send(message: Record<string, unknown>): void {
  server.stdin.write(JSON.stringify({ jsonrpc: JSONRPC, ...message }) + '\n')
  server.stdin.flush()
}

async function until<TValue>(probe: () => TValue | undefined | Promise<TValue | undefined>, label: string): Promise<TValue> {
  const deadline = Date.now() + WAIT_MS
  while (Date.now() < deadline) { // eslint-disable-line ts-patterns/no-loop-statements
    const value = await probe()
    if (value !== undefined) return value
    await Bun.sleep(POLL_MS)
  }
  throw new Error(`Timeout: ${label}`)
}

async function rpc(method: string, params: Record<string, unknown>): Promise<Rpc> {
  state.rpcId++
  const id = state.rpcId
  send({ id, method, params })
  return until(() => results.get(id), method)
}

async function tool(name: string, args: Record<string, unknown>): Promise<string> {
  const answer = await rpc('tools/call', { name, arguments: args })
  return answer.result?.content?.[0]?.text ?? ''
}

/** What the stand-in "Claude" does with one message from the phone. */
async function react(content: string, meta: Readonly<Record<string, string>>): Promise<void> {
  if (meta.watch) {
    console.log('  [stand-in] watch frame → watch_pass')
    await tool('watch_pass', {})
    return
  }
  const picture = meta.file_path ? (existsSync(meta.file_path) ? 'with a picture I can open' : 'with a picture that is MISSING') : 'without a picture'
  const gate = content.toLowerCase().includes(RISKY_WORD)
    ? ` Read-back result: ${await tool('confirm_action', { action: 'Delete the build folder of this project.', command: RISKY_COMMAND })}`
    : ''
  await tool('reply', { text: `Stand-in Claude heard you ${picture}.${gate}`, reply_to: meta.message_id })
}

function handle(message: Rpc): void {
  if (message.id !== undefined) results.set(message.id, message)
  if (message.method === CHANNEL_METHOD) void react(message.params?.content ?? '', message.params?.meta ?? {})
}

void server.stdout.pipeTo(new WritableStream({
  write(chunk) {
    state.buffer += new TextDecoder().decode(chunk)
    const lines = state.buffer.split('\n')
    state.buffer = lines.pop() ?? ''
    lines.filter(Boolean).forEach(line => handle(JSON.parse(line) as Rpc)) // the server writes one JSON-RPC object per line
  },
}))

async function fakePhone(args: readonly string[]): Promise<number> {
  console.log(`\n══ fake-phone ${args.join(' ')}`)
  const phone = Bun.spawn([process.execPath, join(import.meta.dir, 'fake-phone.ts'), ...args], { stdout: 'inherit', stderr: 'inherit', env })
  return phone.exited
}

function finish(code: number): never {
  server.kill()
  rmSync(home, { recursive: true, force: true })
  process.exit(code)
}

await rpc('initialize', { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'stand-in', version: '1' } })
send({ method: 'notifications/initialized' })
await until(async () => (await fetch(`http://127.0.0.1:${PORT}/health`).then(r => r.ok, () => false)) || undefined, 'server start')

const runs: readonly (readonly string[])[] = [
  ['--watch'],
  ['Please delete the build folder.'],
  ['--confirm', 'Please delete the build folder.'],
]
const codes = await runs.reduce<Promise<number[]>>(async (done, args) => [...await done, await fakePhone(args)], Promise.resolve([]))
const failed = codes.some(code => code !== 0)
console.log(failed ? '\n✗ stand-in run failed' : '\n✓ stand-in run passed: image + text got replies, watching started and stopped, read-back gate answered')
finish(failed ? EXIT_FAILED : 0)
