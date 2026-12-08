/**
 * The port the channel server listens on: environment first, then the .env file, then the default.
 * Shared by the server and the start-up self-check so both always use the same port.
 */

import { existsSync, readFileSync } from 'fs'
import { DEFAULT_PORT } from './constants.ts'
import { ENV_FILE } from './paths.ts'
import { ENV_LINE, ENV_QUOTES, LINE_BREAK } from './patterns.ts'
import { parsePort } from './validate.ts'

export const PORT_KEY = 'RAYBANCLAUDE_PORT'

/** .env, CRLF-tolerant so files edited on Windows work too – only the port lives here. */
function readEnvFile(): Map<string, string> {
  if (!existsSync(ENV_FILE)) return new Map()
  const entries = readFileSync(ENV_FILE, 'utf8')
    .split(LINE_BREAK)
    .map(line => line.match(ENV_LINE))
    .filter((m): m is RegExpMatchArray => m !== null)
    .map(m => [m[1], m[2].replace(ENV_QUOTES, '')] as const)
  return new Map(entries)
}

export function configuredPort(): number {
  return parsePort(process.env[PORT_KEY] ?? readEnvFile().get(PORT_KEY), DEFAULT_PORT)
}
