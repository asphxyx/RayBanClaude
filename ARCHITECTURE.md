# Architecture

Nothing runs on the glasses. The iPhone app uses Meta's Wearables Device Access Toolkit (DAT 1.x)
for the glasses' camera, microphone and speakers, and relays to a small server on the PC that
Claude Code is attached to. Claude runs on the Claude subscription login; there is no API key and
no paid service anywhere in the path.

```
Ray-Ban Meta Gen 2 ──Bluetooth──▶ iPhone app (ios/) ──WebSocket + token──▶ PC: channel server (channel/) ──stdio MCP──▶ Claude Code
 camera · mic · speakers           Meta DAT SDK                Tailscale         Bun, port 18790                         your subscription,
                                   Apple speech-to-text        (or localhost)    dashboard + pairing QR                  your project folders
                                   Apple text-to-speech
```

## Components

| Component | Where | What it does |
|---|---|---|
| iPhone app | `ios/` (SwiftUI, XcodeGen) | Glasses session (DAT), wake word, speech-to-text and text-to-speech (Apple frameworks, free), photo on request, live-watch frame sampling, barge-in and "stop", spoken "confirm" handling, reconnect, "PC unreachable" announcement |
| Channel server | `channel/server.ts` (Bun) | A Claude Code *channel* (an MCP server over stdio) that also serves HTTP + WebSocket for the phone. Checks the token, validates input, stores a frame briefly, hands it to Claude, sends Claude's reply back |
| Voice safety gate | `channel/guard.ts`, wired in `.claude/settings.json` | A Claude Code PreToolUse hook, active only when started by `start-glasses.cmd`. Blocks edits and shell commands outside the allowed folders, and blocks risky shell commands until `confirm_action` was confirmed by voice |
| Launcher | `start-glasses.cmd` | Starts Claude Code with the channel attached, the safety gate on, and the allowed folders added. Never uses `--dangerously-skip-permissions`; clears `ANTHROPIC_API_KEY` for its own window so the subscription is used |
| Dashboard | `channel/dashboard.*` | `http://localhost:18790`, reachable from the PC only: pairing QR code and activity log |
| Fake phone | `channel/test/fake-phone.ts`, `channel/test/stand-in.ts` | Test clients that behave like the app (see SETUP-STATUS.md) |
| iOS build | `.github/workflows/ios-build.yml` | Builds an unsigned IPA on a GitHub macOS runner; artifact `RayBanClaude-ipa` |

## Ports and network

- One port: **TCP 18790** (`RAYBANCLAUDE_PORT` overrides it). HTTP and WebSocket share it.
- The server binds to **127.0.0.1 and the PC's Tailscale address only** — not to the LAN, not to
  `0.0.0.0`. No port forwarding, no public tunnel.
  If Tailscale is not up at start, the server warns (window and dashboard), checks every 5 seconds
  and starts listening on the Tailscale address as soon as it appears.
- `firewall.cmd` adds the inbound rule: TCP 18790, interface "Tailscale", remote addresses
  100.64.0.0/10 (Tailscale's range) - once for the port and once for `bun.exe`.
- The app uses plain http/ws inside the Tailscale tunnel (WireGuard encrypts it). iOS allows that
  only through the App Transport Security exceptions in `Info.plist`: `ts.net` and `100.64.0.0/10`.
- The pairing QR carries the PC's Tailscale name (MagicDNS) and the token, so the same pairing works
  at home and away. The app retries forever with backoff, restarts the connection on a network
  change, and says "PC unreachable" once per outage.

## Where the auth token lives

- PC: `%USERPROFILE%\.claude\channels\raybanclaude\.channel-token` (48 hex characters, created on
  first start, readable by your Windows user).
- iPhone: in the Keychain, written when you scan the pairing QR.
- Every HTTP request and the WebSocket need `Authorization: Bearer <token>`; ten wrong attempts
  lock the address out for 15 minutes.
- `rotate-token.cmd` writes a new token. A running server picks it up, disconnects every phone
  (close code 4001), and the app asks you to pair again.

## How a question travels

1. The app hears the wake word, transcribes on the phone, and decides whether the question needs a
   picture (`VisionIntent`). If so it takes one fresh photo from the glasses.
2. It sends `{id, text, image?}` over the WebSocket. The server writes the image to
   `…\raybanclaude\inbox\` and sends Claude a channel notification with the text and the file path.
3. Claude reads the image and answers with the `reply` tool. The server forwards the text to the
   app and deletes the frame; a sweep deletes anything left over after a short time.
4. The app speaks the reply through the glasses. Speaking over it, or saying "stop", cuts it off.

Tools the server gives Claude: `reply`, `edit_message`, `request_photo`, `confirm_action`,
`save_that`, `set_watching`, `watch_pass`, `phone_action`, `remember`, `forget`.
`phone_action` only carries out the kinds listed under `phoneActions` in `glasses.config.json`
(default: timer, alarm, cancel_timer, save_photo). The server refuses the rest and sends the
phone a sentence saying so; the app checks the same list before asking iOS for any permission.

## The "confirm" gate

Two layers, both ending in the same spoken read-back on the phone:

- `confirm_action` (Claude calls it before anything that deletes, discards uncommitted work, pushes,
  publishes, sends, installs or touches money). The phone reads the sentence aloud and listens.
  Only an utterance that is exactly the word "confirm" counts; anything else, or silence, is a no.
  A yes creates a one-time grant for that exact command.
- The hook `channel/guard.ts` refuses risky shell commands that have no grant, and anything Claude
  Code would normally ask about at the keyboard is relayed to the phone the same way.

Real-money actions are refused by instruction (CLAUDE.md and the channel's instructions) even with
"confirm". That part is a rule Claude follows, not a mechanical block.

## Live watching

Off by default. "Start watching (for …)" turns it on with a rising tone; "stop watching", ten
minutes, or a lost connection turns it off with a falling tone. While on, the phone samples a frame
about every 5 s, downsizes it to 768 px, and drops it if it differs from the last sent frame by
less than `minChangePercent`. Claude answers each frame with `watch_pass` (silence) or a short
`reply`. Interval, timeout, size and threshold are in `glasses.config.json`.

## Which abilities the fork already had

| Ability | In the fork | Added here |
|---|---|---|
| 1. See on request | Yes (photo only when the question needs one, `request_photo`) | "looking at" phrasing, frame discard |
| 2. Voice conversation | Yes (Apple speech-to-text / text-to-speech, wake word, barge-in) | spoken "stop", short-reply rule, paid ElevenLabs voice removed |
| 3. Live watching | No | whole feature, phone and PC side |
| 4. Run PC projects | Partly (Claude Code session with phone approvals) | allowed-folder config, safety hook, `confirm_action`, spoken-"confirm"-only approvals |

Removed from the fork: the direct Anthropic-API mode, the gateway server, ElevenLabs, the Windows
installer and its release workflow, the Claude-desktop bridge and the conversation history file
(nothing is written to disk unless you say "save that").
