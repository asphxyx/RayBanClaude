/**
 * Self-check: does this PC really answer on its own Tailscale address?
 *
 * A socket that shows as LISTENING is not proof. A firewall that sits between the network and the
 * program (Portmaster and the like) drops the connection without the server ever noticing – the
 * phone then just times out. So the check makes a real connection to the Tailscale address and
 * asks for /health.
 *
 * What a PASS does not prove: Windows may treat a connection from this PC to its own address as
 * local and skip the Windows Firewall rule. `firewall-status.cmd` checks that rule.
 */

import { platform } from 'os'
import { SELF_CHECK_TIMEOUT_MS, TAILSCALE_CLI_TIMEOUT_MS } from './constants.ts'

export interface SelfCheck {
  readonly ok: boolean
  /** One line for the console and the dashboard, starting with "SELF-CHECK PASS" or "SELF-CHECK FAIL" */
  readonly line: string
}

/** Firewalls known to drop inbound connections by default, and where their exception is set. */
interface KnownFirewall {
  readonly service: string
  readonly name: string
  readonly fix: string
}

const KNOWN_FIREWALLS: readonly KnownFirewall[] = [
  {
    service: 'PortmasterCore',
    name: 'Portmaster',
    fix: 'open Portmaster → Apps → bun → Settings and switch off "Force Block Incoming Connections" for bun only',
  },
]

const SERVICE_RUNNING = 'RUNNING'
const WINDOWS = 'win32'
const HEALTH_PATH = '/health'
const HEALTHY = 'ok'

function isServiceRunning(service: string): boolean {
  try {
    const run = Bun.spawnSync(['sc', 'query', service], { stdout: 'pipe', stderr: 'ignore', timeout: TAILSCALE_CLI_TIMEOUT_MS })
    return run.exitCode === 0 && run.stdout.toString().includes(SERVICE_RUNNING)
  } catch {
    return false
  }
}

/** Third-party firewalls running on this PC that block inbound connections unless told otherwise. */
export function findInboundBlockers(): readonly KnownFirewall[] {
  if (platform() !== WINDOWS) return []
  return KNOWN_FIREWALLS.filter(firewall => isServiceRunning(firewall.service))
}

/** One real HTTP request to /health on the given address. True only if the server answered "ok". */
export async function probeHealth(ip: string, port: number, timeoutMs: number = SELF_CHECK_TIMEOUT_MS): Promise<boolean> {
  try {
    const res = await fetch(`http://${ip}:${port}${HEALTH_PATH}`, { signal: AbortSignal.timeout(timeoutMs) })
    const body = (await res.json()) as { status?: unknown } // response shape of /health
    return res.ok && body.status === HEALTHY
  } catch {
    return false
  }
}

const GENERIC_FIX = 'run firewall-status.cmd; if our rule is missing, run firewall.cmd as administrator. '
  + 'Any other firewall or security program needs its own exception for incoming connections to bun.exe'

/** Turns the probe result into the PASS/FAIL line, naming the likely cause and what to do. */
export function selfCheckResult(ok: boolean, ip: string, port: number, blockers: readonly KnownFirewall[] = []): SelfCheck {
  if (ok) return { ok, line: `SELF-CHECK PASS: this PC answers on its own Tailscale address ${ip}:${port}.` }
  const cause = blockers.length
    ? blockers.map(firewall => `${firewall.name} is running and blocks incoming connections: ${firewall.fix}`).join('. ')
    : `Something drops the connection: ${GENERIC_FIX}`
  return {
    ok,
    line: `SELF-CHECK FAIL: this PC could not connect to its own Tailscale address ${ip}:${port}, so the phone cannot either. ${cause}. `
      + 'The check repeats by itself; no restart needed.',
  }
}

export async function runSelfCheck(ip: string, port: number): Promise<SelfCheck> {
  const ok = await probeHealth(ip, port)
  return selfCheckResult(ok, ip, port, ok ? [] : findInboundBlockers())
}
