#!/usr/bin/env bun
/**
 * Fake phone – a test client that behaves like the iPhone app, for checking the PC side
 * without glasses. It connects to the running channel server (start-glasses.cmd), sends
 * one test image with a question and one text utterance, and prints what comes back.
 *
 *   bun test/fake-phone.ts                 image + question, then a text utterance
 *   bun test/fake-phone.ts "your words"    a single text utterance of your own
 *   bun test/fake-phone.ts --watch         also exercises start/stop watching
 *
 * Read-backs are answered with "confirm" only when --confirm is given; otherwise with a no.
 * Exit code 0 = every utterance got a spoken reply.
 */

import { existsSync, readFileSync } from 'fs'
import { deflateSync } from 'zlib'
import { DEFAULT_PORT, LOOPBACK_HOST } from '../lib/constants.ts'
import { TOKEN_FILE } from '../lib/paths.ts'

const REPLY_TIMEOUT_MS = 120_000
const POLL_MS = 100
const WATCH_SETTLE_MS = 1500
const IMAGE_SIZE = 256
const BYTES_PER_PIXEL = 3
const EXIT_FAILED = 1
const FLAG_PREFIX = '--'

type Wire = Readonly<Record<string, unknown>>

const args = process.argv.slice(2)
const flags = new Set(args.filter(a => a.startsWith(FLAG_PREFIX)))
const ownWords = args.filter(a => !a.startsWith(FLAG_PREFIX)).join(' ')
const port = Number(process.env.RAYBANCLAUDE_PORT) || DEFAULT_PORT

// ── A real PNG, made here: a red circle on white (so Claude has something to describe) ──
const CRC_POLY = 0xedb88320
const CRC_BITS = 8
const CRC_INIT = 0xffffffff
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] // eslint-disable-line ts-patterns/no-magic-numbers
const PNG_HEADER_BYTES = 13
const PNG_BIT_DEPTH = 8
const PNG_COLOR_RGB = 2
const U32_BYTES = 4
const WHITE = [255, 255, 255] as const // eslint-disable-line ts-patterns/no-magic-numbers
const RED = [220, 30, 30] as const // eslint-disable-line ts-patterns/no-magic-numbers
const CIRCLE_RADIUS = 80

function crc32(data: Uint8Array): number {
  const step = (c: number): number => (c & 1 ? CRC_POLY ^ (c >>> 1) : c >>> 1)
  const byteCrc = (byte: number): number => Array.from({ length: CRC_BITS }).reduce<number>(c => step(c), byte)
  return (data.reduce((crc, byte) => byteCrc((crc ^ byte) & 0xff) ^ (crc >>> CRC_BITS), CRC_INIT) ^ CRC_INIT) >>> 0 // eslint-disable-line ts-patterns/no-magic-numbers
}

function u32(value: number): Buffer {
  const buf = Buffer.alloc(U32_BYTES)
  buf.writeUInt32BE(value)
  return buf
}

function chunk(type: string, data: Uint8Array): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  return Buffer.concat([u32(data.length), body, u32(crc32(body))])
}

function testImage(): Buffer {
  const center = IMAGE_SIZE / 2
  const rows = Array.from({ length: IMAGE_SIZE }, (_, y) => Buffer.from([
    0, // PNG filter type "none" for this row
    ...Array.from({ length: IMAGE_SIZE }, (_, x) => (Math.hypot(x - center, y - center) <= CIRCLE_RADIUS ? RED : WHITE)).flat(),
  ]))
  const header = Buffer.concat([u32(IMAGE_SIZE), u32(IMAGE_SIZE), Buffer.from([PNG_BIT_DEPTH, PNG_COLOR_RGB, 0, 0, 0])])
  if (header.length !== PNG_HEADER_BYTES || rows[0].length !== IMAGE_SIZE * BYTES_PER_PIXEL + 1) throw new Error('test image is malformed')
  return Buffer.concat([Buffer.from(PNG_SIGNATURE), chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))])
}

// ── Connection ───────────────────────────────────────────────────────────────
function fail(message: string): never {
  console.error(`✗ ${message}`)
  process.exit(EXIT_FAILED)
}

if (!existsSync(TOKEN_FILE)) fail('No token yet – start the server once with start-glasses.cmd.')
const token = readFileSync(TOKEN_FILE, 'utf8').trim()
const inbox: Wire[] = []
const ws = new WebSocket(`ws://${LOOPBACK_HOST}:${port}/ws`, { headers: { Authorization: `Bearer ${token}` } })

function say(wire: Wire): void {
  ws.send(JSON.stringify(wire))
}

/** Read-backs and permission prompts: answered like the phone would – "confirm" only with --confirm. */
function answerReadBack(m: Wire): void {
  const confirmed = flags.has('--confirm')
  console.log(`  🔐 read back: "${String(m.description)}" ${m.input_preview ? `[${String(m.input_preview)}] ` : ''}→ ${confirmed ? 'confirm' : 'no'}`)
  say({ type: 'permission', request_id: m.request_id, behavior: confirmed ? 'allow' : 'deny', phrase: confirmed ? 'confirm' : 'no' })
}

/** A photo Claude asked for: send the test image like the glasses would. */
function answerCapture(m: Wire): void {
  console.log('  📸 Claude asked for a photo – sending the test image')
  say({ id: `fake-photo-${Date.now()}`, source: 'rayban', in_reply_to: m.id, image: testImage().toString('base64') })
}

const REACTIONS: Readonly<Record<string, (m: Wire) => void>> = {
  permission_request: answerReadBack,
  capture_request: answerCapture,
  phone_action: m => say({ type: 'action_result', id: m.id, ok: false, message: 'This is the fake phone – nothing was done.' }),
  watch: m => console.log(`  👁 watching ${m.active ? `ON (${String(m.goal)})` : `off${m.reason ? ` (${String(m.reason)})` : ''}`}`),
  error: m => console.log(`  ⚠ server: ${String(m.message)}`),
}

ws.onmessage = ev => {
  const m = JSON.parse(String(ev.data)) as Wire // every server frame is a JSON object
  inbox.push(m)
  REACTIONS[String(m.type)]?.(m)
}
ws.onerror = () => fail(`Cannot reach the server on ${LOOPBACK_HOST}:${port} – is start-glasses.cmd running?`)

async function waitFor(match: (m: Wire) => boolean, label: string, timeoutMs: number = REPLY_TIMEOUT_MS): Promise<Wire> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) { // eslint-disable-line ts-patterns/no-loop-statements
    const hit = inbox.find(match)
    if (hit) return hit
    await Bun.sleep(POLL_MS)
  }
  return fail(`No ${label} within ${timeoutMs / 1000} s – is Claude Code attached (start-glasses.cmd) and idle?`) // eslint-disable-line ts-patterns/no-magic-numbers
}

async function utterance(id: string, text: string, image?: Buffer): Promise<void> {
  const started = Date.now()
  console.log(`\n→ ${image ? '[image] ' : ''}"${text}"`)
  say({ id, text, source: 'rayban', ...(image ? { image: image.toString('base64') } : {}) })
  await waitFor(m => m.type === 'ack' && m.id === id, 'ack from the server')
  const reply = await waitFor(m => m.type === 'reply' && m.reply_to === id, 'reply from Claude')
  console.log(`← "${String(reply.text)}"  (${((Date.now() - started) / 1000).toFixed(1)} s)`) // eslint-disable-line ts-patterns/no-magic-numbers
}

async function watchRound(): Promise<void> {
  console.log('\n→ start watching')
  say({ type: 'watch_start', goal: 'a red circle' })
  await waitFor(m => m.type === 'watch' && m.active === true, 'watch start')
  say({ id: `fake-watch-${Date.now()}`, watch: true, source: 'rayban', image: testImage().toString('base64') })
  await Bun.sleep(WATCH_SETTLE_MS)
  say({ type: 'watch_stop' })
  await waitFor(m => m.type === 'watch' && m.active === false && m.reason === 'user', 'watch stop')
}

const status = await waitFor(m => m.type === 'status', 'connection')
console.log(`✓ connected to RayBan Claude ${String(status.version)} – watching is ${(status.watch as Wire).active ? 'ON' : 'off'}`)

const stamp = Date.now()
if (ownWords) {
  await utterance(`fake-${stamp}`, ownWords)
} else {
  await utterance(`fake-see-${stamp}`, 'What am I looking at?', testImage())
  await utterance(`fake-say-${stamp}`, 'Say the word pineapple and nothing else.')
}
if (flags.has('--watch')) await watchRound()

console.log('\n✓ fake phone finished – every utterance got a reply')
ws.close()
process.exit(0)
