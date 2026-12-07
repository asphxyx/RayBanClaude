#!/usr/bin/env bun
/**
 * Prints the `--add-dir` arguments for `start-glasses.cmd` on one line: one per allowed
 * project folder from `glasses.config.json` (this repository is the working folder already).
 */

import { loadConfig } from './lib/config.ts'
import { REPO_ROOT } from './lib/paths.ts'

const extra = loadConfig().allowedFolders.filter(folder => folder !== REPO_ROOT)
console.log(extra.map(folder => `--add-dir "${folder}"`).join(' '))
