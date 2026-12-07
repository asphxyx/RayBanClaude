/**
 * User settings from `glasses.config.json` in the repository root (template:
 * `glasses.config.example.json`): which project folders voice-driven work may touch,
 * where "save that" stores things, and the live-watching values.
 *
 * A missing or broken file is never an error – the safe defaults apply:
 * only this repository is allowed.
 */

import { existsSync, readFileSync, realpathSync } from 'fs'
import { homedir } from 'os'
import { dirname, join, resolve, sep } from 'path'
import {
  WATCH_INTERVAL_SECONDS, WATCH_MAX_DIMENSION, WATCH_MIN_CHANGE_PERCENT, WATCH_TIMEOUT_MINUTES,
} from './constants.ts'
import { REPO_ROOT } from './paths.ts'
import { cleanPhoneActions } from './phone-actions.ts'
import type { PhoneActionName } from './phone-actions.ts'

export interface WatchConfig {
  /** Seconds between two frames the phone samples while watching */
  readonly intervalSeconds: number
  /** Watching switches itself off after this many minutes */
  readonly timeoutMinutes: number
  /** Longest side of a watch frame in pixels */
  readonly maxDimension: number
  /** A frame that differs less than this from the last one sent is skipped (0–100) */
  readonly minChangePercent: number
}

export interface GlassesConfig {
  /** Folders voice-driven work may edit and run commands in (always includes this repository) */
  readonly allowedFolders: readonly string[]
  /** Where "save that" writes the photo and note */
  readonly saveFolder: string
  readonly watch: WatchConfig
  /** phone_action kinds that are switched on; everything else is refused on the PC */
  readonly phoneActions: readonly PhoneActionName[]
}

interface Range { readonly fallback: number; readonly min: number; readonly max: number }

export const CONFIG_FILE = process.env.RAYBANCLAUDE_CONFIG || join(REPO_ROOT, 'glasses.config.json')
/** Voice-driven work is only ever allowed below this folder (plus this repository). */
export const PROJECTS_ROOT = join(homedir(), 'Projects')
const DEFAULT_SAVE_FOLDER = join(homedir(), 'Pictures', 'RayBanClaude')
const IS_WINDOWS = process.platform === 'win32'

function clamp(raw: unknown, range: Range): number {
  return typeof raw === 'number' && Number.isFinite(raw) ? Math.min(range.max, Math.max(range.min, raw)) : range.fallback
}

/** Real location of a path; for files that do not exist yet, the real location of the nearest existing folder. */
export function canonical(path: string): string {
  const absolute = resolve(path)
  if (existsSync(absolute)) return realpathSync.native(absolute)
  const parent = dirname(absolute)
  return parent === absolute ? absolute : join(canonical(parent), absolute.slice(parent.length))
}

function comparable(path: string): string {
  const real = canonical(path)
  return IS_WINDOWS ? real.toLowerCase() : real
}

/** true if `path` is `folder` itself or lies inside it (symlinks and junctions resolved). */
export function isInside(path: string, folder: string): boolean {
  const target = comparable(path)
  const base = comparable(folder)
  return target === base || target.startsWith(base.endsWith(sep) ? base : base + sep)
}

export function isAllowedPath(path: string, folders: readonly string[]): boolean {
  return folders.some(folder => isInside(path, folder))
}

function cleanFolders(raw: unknown, projectsRoot: string): string[] {
  const listed = Array.isArray(raw) ? raw.filter((f): f is string => typeof f === 'string' && !!f.trim()) : []
  const accepted = listed
    .map(folder => resolve(folder.trim()))
    // One entry per project: nothing outside the Projects folder, and not the Projects folder as a whole
    .filter(folder => existsSync(folder) && isInside(folder, projectsRoot) && !isInside(projectsRoot, folder))
  return [...new Set([REPO_ROOT, ...accepted])]
}

function parse(path: string): Record<string, unknown> {
  if (!existsSync(path)) return {}
  try {
    const data: unknown = JSON.parse(readFileSync(path, 'utf8'))
    return data && typeof data === 'object' && !Array.isArray(data) ? data as Record<string, unknown> : {} // checked: plain object
  } catch {
    return {}
  }
}

export function loadConfig(path: string = CONFIG_FILE, projectsRoot: string = PROJECTS_ROOT): GlassesConfig {
  const raw = parse(path)
  const watch = (raw.watch && typeof raw.watch === 'object' ? raw.watch : {}) as Record<string, unknown> // checked: object
  return {
    allowedFolders: cleanFolders(raw.allowedFolders, projectsRoot),
    saveFolder: typeof raw.saveFolder === 'string' && raw.saveFolder.trim() ? resolve(raw.saveFolder.trim()) : DEFAULT_SAVE_FOLDER,
    watch: {
      intervalSeconds: clamp(watch.intervalSeconds, WATCH_INTERVAL_SECONDS),
      timeoutMinutes: clamp(watch.timeoutMinutes, WATCH_TIMEOUT_MINUTES),
      maxDimension: Math.round(clamp(watch.maxDimension, WATCH_MAX_DIMENSION)),
      minChangePercent: clamp(watch.minChangePercent, WATCH_MIN_CHANGE_PERCENT),
    },
    phoneActions: cleanPhoneActions(raw.phoneActions),
  }
}
