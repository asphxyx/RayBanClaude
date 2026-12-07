#!/usr/bin/env bun
/**
 * Run by `start-glasses.cmd` before Claude Code takes over the window: says loudly when
 * Tailscale is not up, because the server's own log is hidden behind Claude Code.
 */

import { findTailscaleBindIp, NO_TAILSCALE_WARNING } from './lib/network.ts'

const RULE_WIDTH = 78
const RULE = '!'.repeat(RULE_WIDTH)

if (!findTailscaleBindIp()) ['', RULE, `  WARNING: ${NO_TAILSCALE_WARNING}`, '  The dashboard shows a red banner until then.', RULE, ''].forEach(line => console.log(line))
