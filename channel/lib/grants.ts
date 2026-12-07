/**
 * One-time grants for risky shell commands in voice sessions.
 *
 * When the user says "confirm" to a read-back (`confirm_action` tool with the exact
 * command), the server writes a grant for that command. The PreToolUse hook (guard.ts)
 * lets the command through once and removes the grant. A grant holds no command text –
 * only its SHA-256 as the file name and an expiry time.
 */

import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'fs'
import { createHash } from 'crypto'
import { join } from 'path'
import { GRANT_TTL_MS, PRIVATE_FILE_MODE } from './constants.ts'
import { STATE_DIR } from './paths.ts'

export const GRANTS_DIR = join(STATE_DIR, 'grants')

function grantPath(command: string, dir: string): string {
  return join(dir, createHash('sha256').update(command.trim()).digest('hex'))
}

export function writeGrant(command: string, dir: string = GRANTS_DIR, now: number = Date.now()): void {
  mkdirSync(dir, { recursive: true })
  writeFileSync(grantPath(command, dir), String(now + GRANT_TTL_MS), { mode: PRIVATE_FILE_MODE })
}

/** true exactly once per confirmed command, and only while the grant is fresh. */
export function consumeGrant(command: string, dir: string = GRANTS_DIR, now: number = Date.now()): boolean {
  const path = grantPath(command, dir)
  if (!existsSync(path)) return false
  const expires = Number(readFileSync(path, 'utf8'))
  unlinkSync(path)
  return Number.isFinite(expires) && expires > now
}
