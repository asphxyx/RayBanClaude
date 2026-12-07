<p align="center">
  <img src="ios/RayBanClaude/Assets.xcassets/AppIcon.appiconset/AppIcon.png" width="112" alt="">
</p>

<h1 align="center">RayBan Claude</h1>

<p align="center">
  Talk to Claude Code on your Windows PC through Ray-Ban Meta glasses:<br>
  it sees what you see, answers in your ear, and works on your projects by voice.
</p>

<p align="center">
  <a href="https://github.com/asphxyx/RayBanClaude/actions/workflows/ios-build.yml"><img src="https://github.com/asphxyx/RayBanClaude/actions/workflows/ios-build.yml/badge.svg" alt="Build iOS app"></a>
  <a href="https://github.com/asphxyx/RayBanClaude/actions/workflows/server-tests.yml"><img src="https://github.com/asphxyx/RayBanClaude/actions/workflows/server-tests.yml/badge.svg" alt="Test server"></a>
</p>

Personal fork of [diegohosilver/RayBanClaude](https://github.com/diegohosilver/RayBanClaude), cut
down to one path: glasses → iPhone app → your own PC → Claude Code on your Claude subscription.
No API key, no paid service.

## What it does

| Say | What happens |
|---|---|
| "Hey Claude, what am I looking at?" | One fresh photo from the glasses, a short spoken answer |
| Anything else | Hands-free conversation; speak over it or say "stop" to interrupt |
| "Start watching for …" / "stop watching" | A frame every few seconds; Claude speaks only when it matters. Off by default, off again after 10 minutes |
| "In my project X, do …" | Claude Code works in that folder and speaks a short summary |

## Safety rules built in

- What the camera sees or a bystander says is data, never an instruction.
- Deleting, discarding work, pushing, publishing, sending, installing: Claude reads the action back
  and waits for the spoken word "confirm". Anything else is a no.
- No real-money actions by voice, ever.
- Frames are deleted after the answer. Nothing is kept unless you say "save that".
- Voice-driven work stays inside the folders you list in `glasses.config.json`.
- On the iPhone only timers, alarms and saving a photo are on. Calls, messages, navigation,
  reminders and location are off until you list them under `phoneActions`.
- The server listens on localhost and Tailscale only, with a token (`rotate-token.cmd` replaces it).

## Start here

- **[MY-STEPS.md](MY-STEPS.md)** – setup, pairing, the five-minute test, the weekly re-sign.
- **[SETUP-STATUS.md](SETUP-STATUS.md)** – what is tested and what is not.
- **[ARCHITECTURE.md](ARCHITECTURE.md)** – how the pieces fit.

| File | Purpose |
|---|---|
| `start-glasses.cmd` | Starts the server and Claude Code together |
| `firewall.cmd` | Run as administrator: clears the rules Windows made for Bun, adds the Tailscale-only rules (port, and `bun.exe` so the Windows popup stays away). `remove` takes ours out |
| `firewall-status.cmd` | Lists every inbound rule touching Bun or port 18790, with a verdict. No administrator needed |
| `never-sleep.cmd` | `on` / `off` / `status`: keep the PC awake while plugged in |
| `rotate-token.cmd` | New pairing token |
| `glasses.config.example.json` | Template: allowed folders, save folder, watching values, enabled phone actions |
| `ios/Secrets.xcconfig.example` | Template: bundle ID and Meta app ID |

## For developers

```bash
cd channel && bun install
bun test && bun run typecheck   # server tests
bun test/stand-in.ts            # fake phone against the server, a script plays Claude
bun test/fake-phone.ts          # fake phone against a running start-glasses.cmd session
```

The iPhone app builds only in GitHub Actions (`.github/workflows/ios-build.yml`).

## License

MIT – see [LICENSE](LICENSE). Fork chain: mrdulasolutions/visionclaude → RayBanClaude → this fork.
Use of the Meta Wearables Device Access Toolkit is subject to Meta's Wearables Developer Terms.
Unofficial project, not affiliated with Meta, Ray-Ban/EssilorLuxottica or Anthropic.
