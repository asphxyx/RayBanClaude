/**
 * Voice safety gate – the decision behind the PreToolUse hook (`guard.ts`).
 *
 * Active only when Claude Code was started by `start-glasses` (RAYBANCLAUDE_VOICE=1):
 *  - file edits outside the allowed project folders are refused,
 *  - shell commands started outside the allowed folders are refused,
 *  - shell commands that delete, discard work, push/publish, install or send are refused
 *    until the user has heard the action read back and said "confirm" (`confirm_action`
 *    tool → one-time grant for exactly that command, see grants.ts).
 *
 * The command patterns are best effort. They are a second line behind the instructions
 * Claude gets (server.ts) – not a sandbox.
 */

import { isAllowedPath } from './config.ts'
import { SHELL_DELETES, SHELL_DISCARDS, SHELL_INSTALLS, SHELL_PUBLISHES, SHELL_SENDS } from './patterns.ts'

export const VOICE_ENV = 'RAYBANCLAUDE_VOICE'
export const VOICE_ON = '1'

export interface HookInput {
  readonly tool_name?: unknown
  readonly tool_input?: unknown
  readonly cwd?: unknown
}

export interface Decision {
  readonly permissionDecision: 'deny' | 'allow'
  readonly permissionDecisionReason: string
}

/** Looks up and uses up the one-time grant for a command (grants.ts). */
export type ConsumeGrant = (command: string) => boolean

const FILE_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])
const SHELL_TOOLS = new Set(['Bash', 'PowerShell'])

const RISKS: readonly { readonly pattern: RegExp; readonly what: string }[] = [
  { pattern: SHELL_DELETES, what: 'deletes files or data' },
  { pattern: SHELL_DISCARDS, what: 'throws away work in git' },
  { pattern: SHELL_PUBLISHES, what: 'pushes or publishes' },
  { pattern: SHELL_INSTALLS, what: 'installs software' },
  { pattern: SHELL_SENDS, what: 'sends data to another machine' },
]

function text(raw: unknown): string {
  return typeof raw === 'string' ? raw : ''
}

function decideFile(input: Record<string, unknown>, folders: readonly string[]): Decision | null {
  const path = text(input.file_path) || text(input.notebook_path)
  if (path && isAllowedPath(path, folders)) return null
  return {
    permissionDecision: 'deny',
    permissionDecisionReason: `Voice mode: ${path || 'this file'} is outside the allowed project folders (glasses.config.json). Tell the user; do not try another way.`,
  }
}

function decideShell(input: Record<string, unknown>, cwd: string, folders: readonly string[], consume: ConsumeGrant): Decision | null {
  if (!cwd || !isAllowedPath(cwd, folders)) {
    return {
      permissionDecision: 'deny',
      permissionDecisionReason: `Voice mode: commands may only run inside the allowed project folders (glasses.config.json), not in ${cwd || 'an unknown folder'}.`,
    }
  }
  const command = text(input.command)
  const risk = RISKS.find(r => r.pattern.test(command))
  if (!risk) return null
  if (consume(command)) return { permissionDecision: 'allow', permissionDecisionReason: 'The user heard this action read back and said "confirm".' }
  return {
    permissionDecision: 'deny',
    permissionDecisionReason: `Voice safety gate: this command ${risk.what}. Read it back first: call confirm_action with a one-sentence description and "command" set to exactly this command. Only if the result is CONFIRMED, run the identical command again.`,
  }
}

/** null = no opinion (Claude Code's normal permission rules apply). */
export function decide(hook: HookInput, folders: readonly string[], voice: string | undefined, consume: ConsumeGrant): Decision | null {
  if (voice !== VOICE_ON) return null
  const tool = text(hook.tool_name)
  const input = (hook.tool_input && typeof hook.tool_input === 'object' ? hook.tool_input : {}) as Record<string, unknown> // checked: object
  if (FILE_TOOLS.has(tool)) return decideFile(input, folders)
  if (SHELL_TOOLS.has(tool)) return decideShell(input, text(hook.cwd), folders, consume)
  return null
}
