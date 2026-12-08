#!/usr/bin/env bun
/**
 * Run by `start-glasses.cmd` before Claude Code takes over the window, because the server's own
 * log is hidden behind Claude Code:
 *  - says loudly when Tailscale is not up,
 *  - self-check: opens the server's port on the Tailscale address for a moment (same program, same
 *    address, same port as the real server), connects to it and prints PASS or FAIL. A LISTENING
 *    socket is not proof – a firewall can still drop every connection.
 */

import { findTailscaleBindIp, NO_TAILSCALE_WARNING } from './lib/network.ts'
import { configuredPort } from './lib/port.ts'
import { runSelfCheck } from './lib/selfcheck.ts'

const RULE_WIDTH = 78
const RULE = '!'.repeat(RULE_WIDTH)

function shout(lines: readonly string[]): void {
  ['', RULE, ...lines.map(line => `  ${line}`), RULE, ''].forEach(line => console.log(line))
}

/** Stand-in for the real server. If the port is taken, a session is already running – it is checked instead. */
function standIn(hostname: string, port: number): { stop: () => void } {
  try {
    const server = Bun.serve({ hostname, port, fetch: () => Response.json({ status: 'ok' }) })
    return { stop: () => void server.stop(true) }
  } catch {
    return { stop: () => undefined }
  }
}

const ip = findTailscaleBindIp()
if (!ip) {
  shout([`WARNING: ${NO_TAILSCALE_WARNING}`, 'The dashboard shows a red banner until then.', 'SELF-CHECK SKIPPED: no Tailscale address to connect to.'])
} else {
  const port = configuredPort()
  const server = standIn(ip, port)
  const check = await runSelfCheck(ip, port)
  server.stop()
  if (check.ok) console.log(`  ${check.line}\n`)
  else shout([check.line, 'The dashboard shows this in a red banner until it passes.'])
}
