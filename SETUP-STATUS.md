# Setup status

Last updated 2026-12-07. Nothing here has been tried on real glasses or a real iPhone; that part is
yours (MY-STEPS.md).

## The four abilities

| # | Ability | Status |
|---|---|---|
| 1 | See on request | **Built, untested on hardware.** PC side tested: an image plus a question reaches Claude's side and a reply comes back. The under-5-seconds target is unmeasured |
| 2 | Voice conversation | **Built, untested on hardware.** Speech-to-text, text-to-speech, barge-in and "stop" run on the phone and only compile-checked |
| 3 | Live watching | **Built, untested on hardware.** PC side tested (start, frame, silent pass, stop, auto-off timer). Phone-side sampling, downscaling, change detection and tones only compile-checked |
| 4 | Run my PC projects | **Built, PC side tested.** Folder limit and "confirm" gate tested, including once in a real Claude Code run. Untested end to end by voice |

## Proven on this PC

- **Audit of the fork: clean.** Nothing malicious found. No prebuilt binary or installer from it was
  downloaded or run; the installer and its release workflow were removed.
- **iOS build: green on the first attempt** after the changes (run 47756284291, commit 488b812),
  artifact `RayBanClaude-ipa`. All third-party Actions are pinned to commit SHAs.
- **Server tests: 71 pass**, typecheck clean, on Windows, macOS and Linux in CI.
- **Fake phone against the server** (`bun test/stand-in.ts` in `channel/`): test image + text
  utterance got replies, watching started and stopped, the read-back answered "no" gave
  NOT CONFIRMED and "confirm" gave CONFIRMED. In this run a script plays Claude's part.
- **Safety hook in a real Claude Code run:** with the voice gate on, `git push --dry-run` was
  refused with the instruction to read it back first. Writing outside the allowed folders is
  refused in the hook's own tests.
- **Server binds only to 127.0.0.1 and the Tailscale address** (100.98.236.21), seen in its log.
- Tailscale is installed and signed in on the PC (`desktop-sfotl62.tail06c4af.ts.net`).
- `never-sleep.cmd on / off / status` round trip works. The PC was already set to never sleep on AC.

## Not tested

- `start-glasses.cmd` itself, end to end. It needs you at the keyboard once (Claude Code asks
  whether to load the development channel), so the real Claude answering the fake phone is step 9
  of MY-STEPS.md. Its parts were tested separately.
- `firewall.cmd`: needs an administrator window, which this session did not have.
- Everything on the phone beyond "it compiles": glasses session, audio routing, announcements
  such as "PC unreachable", reconnect after a network change, Sideloadly install.
- Token rotation while a real phone is connected (covered by the automated tests only).

## Things you should know

1. **An `ANTHROPIC_API_KEY` is saved in your Windows user environment.** With it set, Claude Code
   bills that key instead of your Max plan. `start-glasses.cmd` now clears it for its own window, so
   glasses sessions use the subscription. My one real-Claude hook test ran before I noticed and
   was probably billed to that key (one short request, likely a cent or less). That is the only
   possible spend in this project. Consider removing the variable.
2. **"No cloud uploads" has one unavoidable exception:** Claude itself. Frames and text go to
   Anthropic through Claude Code for the answer, and Claude Code keeps its usual session transcript
   on this PC. The server deletes each frame file after the reply; nothing else leaves the PC.
3. **Meta rule change on 2026-12-09:** Developer Mode then needs a verified developer account and
   a designated test account. Do the Meta steps promptly or expect the verification step first.
4. **The "confirm" gate is two layers, not a sandbox.** The hook recognises risky shell commands by
   pattern, so an unusual command could slip past it; Claude's own rule to call `confirm_action`
   is the other layer. The no-real-money rule is an instruction Claude follows, not a mechanical block.
5. **Reading is not folder-limited.** The hook limits edits and shell commands to the allowed
   folders; Claude can still read files elsewhere on the PC.
6. The Meta DAT docs tool for coding assistants was not installed as a plugin; the DAT questions
   were answered from Meta's current online docs instead.
7. Leftover, harmless: unused gateway types in `ios/RayBanClaude/Models/ChatModels.swift`.

## Changes of plan

None. The RayBanClaude fork was usable, so there was no switch to visionclaude.
