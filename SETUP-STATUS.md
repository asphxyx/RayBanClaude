# Setup status

Last updated 2026-12-07. Nothing here has been tried on real glasses. On the real iPhone, pairing
worked and connecting did not (see Portmaster below); the rest is yours (MY-STEPS.md).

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
- **iOS build: green** on the latest app code (run 47912961202, commit 572f487, build 13),
  artifact `RayBanClaude-ipa`. All third-party Actions are pinned to commit SHAs.
- **Server tests: 84 pass**, typecheck clean, on this PC (80 at the last CI run on Windows and Linux). The
  macOS job of that CI run (47912961470) was cancelled by GitHub after 15 minutes because no
  macOS runner picked it up, so the run shows red; no test failed.
- **Phone actions are off by default** except timer, alarm, cancel timer and save photo
  (`phoneActions` in `glasses.config.json`). Tested on the PC side: a switched-off action is
  refused, the explanation is sent to the phone to be spoken, and nothing else reaches the phone.
- **Fake phone against the server** (`bun test/stand-in.ts` in `channel/`): test image + text
  utterance got replies, watching started and stopped, the read-back answered "no" gave
  NOT CONFIRMED and "confirm" gave CONFIRMED. In this run a script plays Claude's part.
- **Safety hook in a real Claude Code run:** with the voice gate on, `git push --dry-run` was
  refused with the instruction to read it back first. Writing outside the allowed folders is
  refused in the hook's own tests.
- **Server binds only to 127.0.0.1 and the Tailscale address** (`100.x.y.z`), seen in its log.
- **Why the phone timed out although the server was listening: Portmaster.** Its setting "Force
  Block Incoming Connections" silently dropped every incoming connection to `bun.exe` on any
  address except 127.0.0.1 (its log: `dropped: inbound connections blocked`). Ruled out by test:
  Bun (a Node server failed the same way), the two listeners on one port (a single listener on
  another port failed too), the Tailscale adapter (the LAN addresses failed too) and Windows
  Firewall. No code can bind around it, so the fix is a Portmaster exception for `bun.exe` only
  (Portmaster → Apps → bun → Settings → "Force Block Incoming Connections" off). With that set,
  a real connection from this PC to its own Tailscale address returned 200 on `/health`.
- **Self-check: PASS on this PC** (2026-12-07, after the Portmaster exception). `start-glasses.cmd`
  now connects to the PC's own Tailscale address and prints `SELF-CHECK PASS` or a loud
  `SELF-CHECK FAIL` that names a running Portmaster; the server repeats the check and shows it on
  the dashboard (Safety settings, plus the red banner on FAIL). Before the exception the same
  connection timed out. Limit: a connection from the same PC goes through Portmaster's filter but
  may not exercise the Windows Firewall rule the way the phone's does; `firewall-status.cmd`
  covers that side.
- Tailscale is installed and signed in on the PC (`<your-pc>.<tailnet>.ts.net`).
- **`firewall.cmd status` works without administrator** (re-checked 2026-12-07 after a fix: it
  now reads the rules through the firewall's COM interface; the cmdlets it used before fail with
  "Access is denied" when not elevated, and that was reported as "No inbound firewall rule").
  It listed `RayBanClaude (Tailscale only)` and ended with `Verdict: OK`.
- **Tailscale warning on the PC side:** with Tailscale missing the server reports a warning in
  `/api/local` (dashboard banner) and checks again every 5 seconds; covered by the tests. Not
  tried by actually switching Tailscale off on this PC.
- `never-sleep.cmd on / off / status` round trip works. The PC was already set to never sleep on AC.

## Not tested

- `start-glasses.cmd` itself, end to end. It needs you at the keyboard once (Claude Code asks
  whether to load the development channel), so the real Claude answering the fake phone is step 9
  of MY-STEPS.md. Its parts were tested separately.
- `firewall.cmd` add and remove: need an administrator window, which this session did not have.
  Only `status`, a syntax check and the "needs administrator" refusal were run. "add" was
  rewritten on 2026-12-07 after it had deleted its own rule and then failed to create the new one
  ("The handle is invalid" with `-InterfaceAlias`), leaving no rule until a reboot. It now creates
  the new rules under a temporary name, checks them, and only then removes the old ones and
  renames; it limits by address instead of by adapter; on any failure it prints which rules exist
  and what to run. All of that is unproven until you run it, and so is whether the `bun.exe` rule
  keeps the "Windows Security" popup away. Five duplicate rules of ours exist right now (harmless);
  the next "add" replaces them with one set.
- The phone connecting now that Portmaster lets the connection through (only the phone can show it).
- The self-check dashboard row in a real session: the running session was started before the
  change. The check itself was run from `preflight.ts` against that session.
- **The connection fix on a real iPhone (build 13).** The first install paired but could not
  connect: App Transport Security blocked plain http/ws to the `…ts.net` name. The fix follows
  Apple's documentation (exceptions for `ts.net` and `100.64.0.0/10`) and compiles, but only the
  phone can show that it connects. Apple documents IP-range exceptions only with an IPv6
  example, so the `100.64.0.0/10` entry (the fallback address) is the least certain part.
- The app-side guard for switched-off phone actions (compile-checked only).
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
7. **Personal details in git history.** The Tailscale name and address and the Windows user name
   were removed from the files on 2026-12-07 but are still readable in older commits of this
   public repository. Removing them means rewriting history and force-pushing; not done.
8. Leftover, harmless: unused gateway types in `ios/RayBanClaude/Models/ChatModels.swift`.

## Changes of plan

None. The RayBanClaude fork was usable, so there was no switch to visionclaude.
