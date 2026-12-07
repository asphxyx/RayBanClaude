#!/usr/bin/env bun
/**
 * Replaces the channel token (run `rotate-token.cmd`). A running server picks the new
 * token up within seconds and disconnects every paired phone – pair again afterwards
 * with the QR code on http://localhost:18790.
 */

import { mkdirSync, writeFileSync } from 'fs'
import { randomBytes } from 'crypto'
import { PRIVATE_FILE_MODE, TOKEN_BYTES } from './lib/constants.ts'
import { STATE_DIR, TOKEN_FILE } from './lib/paths.ts'

mkdirSync(STATE_DIR, { recursive: true })
writeFileSync(TOKEN_FILE, randomBytes(TOKEN_BYTES).toString('hex'), { mode: PRIVATE_FILE_MODE })
console.log('Token rotated. The old token no longer works and paired phones are disconnected.')
console.log('Pair the iPhone again: open http://localhost:18790 on this PC and scan the QR code.')
