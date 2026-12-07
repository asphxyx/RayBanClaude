/**
 * Storage locations. The channel keeps only its token, an optional `.env` (port) and
 * short-lived frame files in the PC's user folder – no history, no recordings.
 */

import { homedir } from 'os'
import { join, resolve } from 'path'
import { SERVER_NAME } from './constants.ts'

export const STATE_DIR = join(homedir(), '.claude', 'channels', SERVER_NAME)
export const TOKEN_FILE = join(STATE_DIR, '.channel-token')
export const ENV_FILE = join(STATE_DIR, '.env')
/** Camera frames wait here for a few seconds until Claude has looked at them */
export const INBOX_DIR = join(STATE_DIR, 'inbox')
/** Attachments Claude sends to the app */
export const OUTBOX_DIR = join(STATE_DIR, 'outbox')
/** Root of this repository (two levels above `channel/lib`) */
export const REPO_ROOT = resolve(import.meta.dir, '..', '..')
