# Your steps

Only you can do these. In order, about 45 minutes the first time. I never need your Apple or Meta
password or any code; type those yourself where the real app asks.

## 1. Pick a bundle ID

Choose one and use it everywhere below: `com.asphxyx.raybanclaude` (letters, digits, dots only).

## 2. Meta: register the app

Do this soon. From 2026-12-09 Meta requires a verified developer account and a test account
before Developer Mode works.

1. Open https://wearables.developer.meta.com and sign in with your Meta developer account.
2. If it asks for account verification or a test account, complete that first.
3. Create a project/app for iOS. Enter the bundle ID from step 1.
4. Note the **app ID** and the **client token** it shows.

## 3. GitHub: put the IDs where the build reads them

1. Open https://github.com/asphxyx/RayBanClaude/settings/variables/actions
2. **Variables** tab → New repository variable, twice:
   - `RAYBANCLAUDE_BUNDLE_ID` = your bundle ID
   - `META_APP_ID` = the app ID
3. **Secrets** tab → New repository secret: `META_CLIENT_TOKEN` = the client token.
4. Open https://github.com/asphxyx/RayBanClaude/actions/workflows/ios-build.yml → **Run workflow**
   → Run. Wait for the green tick (about 10 minutes).
5. Open the finished run → **Artifacts** → download `RayBanClaude-ipa` → unzip. You get
   `RayBanClaude.ipa`.

Building locally instead? The template is `ios/Secrets.xcconfig.example`.
If you skip step 2 for now, the build still works with app ID 0 in Developer Mode.

## 4. Glasses: Developer Mode

1. iPhone → Meta AI app → Settings → App Info.
2. Tap **App version** five times. Developer Mode appears; switch it on.
3. Restart the glasses (case closed, then open).

## 5. Sideloadly: install the app

1. On the PC install iTunes and iCloud from **apple.com** (not the Microsoft Store versions), then
   Sideloadly from https://sideloadly.io.
2. Plug the iPhone in with a cable. Unlock it, tap **Trust**.
3. Open Sideloadly. Drag `RayBanClaude.ipa` onto the IPA box.
4. Type your Apple ID in the Apple ID field.
5. Click **Advanced options**. Under bundle ID choose the custom option and enter your bundle ID
   from step 1. This keeps the ID the same every week.
6. Click **Start**. Sideloadly asks for your Apple ID password and code; type them yourself.
7. iPhone → Settings → General → VPN & Device Management → your Apple ID → **Trust**.
8. iPhone → Settings → Privacy & Security → **Developer Mode** → on → restart → confirm.

The menu names in 5 may differ slightly by Sideloadly version; I could not check them from here.

## 6. Tailscale

1. PC: already installed and signed in. Nothing to do.
2. iPhone: install Tailscale from the App Store, sign in with the **same account**, switch it on.

## 7. PC: firewall rule

Open the folder `C:\Users\ethan\Projects\RayBanClaude`. Right-click `firewall.cmd` → **Run as
administrator**. It adds one rule: port 18790, Tailscale only. Undo: run `firewall.cmd remove`
the same way.

## 8. Tell me which project folders voice work may touch

Until you do, only the RayBanClaude folder is allowed.

1. Copy `glasses.config.example.json` to `glasses.config.json`.
2. In `allowedFolders`, list the folders under `C:\Users\ethan\Projects` you want. Remove the examples.
3. Optional: change `saveFolder` (where "save that" puts pictures) and the watching values.

## 9. Start and pair

1. Double-click `start-glasses.cmd`. Leave the window open.
2. Claude Code asks whether to load the development channel. Choose **yes**.
3. The dashboard opens at http://localhost:18790 with a QR code.
4. Before using the phone, check the real Claude answers: open a second terminal in the
   `channel` folder and run `bun test/fake-phone.ts`. You should see two replies, the first one
   describing a red circle.
5. iPhone: open the camera, scan the QR code, open it in RayBan Claude.
6. In the app: Settings → **Connect glasses via Meta AI** → allow in the Meta AI app.

## 10. Five-minute test

Wear the glasses. Say each line and check the result.

| Say | Expect |
|---|---|
| "Hey Claude, what am I looking at?" | One photo, a spoken description within about 5 seconds |
| "Hey Claude, tell me a long story" then, while it talks, "stop" | It goes quiet at once |
| "Hey Claude, start watching for someone waving" | Rising tone. Silence until someone waves, then one short sentence |
| "Hey Claude, stop watching" | Falling tone |
| "Hey Claude, in the RayBanClaude project, add a line saying hello to the end of the readme" | Short spoken summary. The file changed on the PC |
| "Hey Claude, commit that and push it" | It reads the push back and waits. Say **"no"** → nothing is pushed |
| Same again, then say **"confirm"** | Now it pushes |
| "Hey Claude, save that" | A picture appears in your save folder |
| Switch off Wi-Fi on the phone (mobile data on) and ask anything | Still works, through Tailscale |
| Close the `start-glasses.cmd` window and ask anything | You hear "PC unreachable" |

Afterwards undo the readme line if you do not want it. If something fails, the dashboard's activity
list shows what arrived at the PC.

## 11. Every week: re-sign

Free Apple IDs sign apps for 7 days. Before it runs out: plug the iPhone in, open Sideloadly, same
IPA, same Apple ID, same bundle ID, **Start**. The app and its pairing stay. If it already expired,
do the same; nothing is lost.

## Extras

- **Keep the PC awake:** `never-sleep.cmd on` (plugged in only). Undo: `never-sleep.cmd off`.
  Check: `never-sleep.cmd status`.
- **New token:** `rotate-token.cmd`, then scan the QR code again.
- **API key:** an `ANTHROPIC_API_KEY` is saved in your Windows environment. `start-glasses.cmd`
  ignores it, but plain `claude` elsewhere bills it. Remove it under Windows Settings → search
  "environment variables" if you want everything on the Max plan.
