#!/usr/bin/env bun
/**
 * PreToolUse hook for voice sessions (wired up in `.claude/settings.json`).
 * Reads the hook JSON from stdin and answers with a permission decision – see lib/guard.ts.
 * Outside voice sessions it prints nothing and changes nothing.
 */

import { loadConfig } from './lib/config.ts'
import { decide, VOICE_ENV, VOICE_ON } from './lib/guard.ts'
import type { HookInput } from './lib/guard.ts'
import { consumeGrant } from './lib/grants.ts'

const voice = process.env[VOICE_ENV]

async function readHook(): Promise<HookInput> {
  const parsed: unknown = JSON.parse(await Bun.stdin.text())
  if (!parsed || typeof parsed !== 'object') throw new Error('hook input is not an object')
  return parsed
}

function answer(permissionDecision: string, permissionDecisionReason: string): void {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision, permissionDecisionReason } }))
}

if (voice === VOICE_ON) {
  try {
    const decision = decide(await readHook(), loadConfig().allowedFolders, voice, command => consumeGrant(command))
    if (decision) answer(decision.permissionDecision, decision.permissionDecisionReason)
  } catch (e) {
    // Fail closed: if the gate cannot judge the call, the call does not happen
    answer('deny', `Voice safety gate failed (${e instanceof Error ? e.message : String(e)}) – nothing was run.`)
  }
}
