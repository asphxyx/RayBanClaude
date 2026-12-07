# Your steps

Only you can do these. In order, about 45 minutes the first time. I never need your Apple or Meta
password or any code; type those yourself where the real app asks.

## 1. Pick a bundle ID

Choose one and use it everywhere below: `com.asphxyx.raybanclaude` (letters, digits, dots only).

## 2. Meta: verify, connect your account, register the app

Written from Meta's docs (Device Access Toolkit 1.1: "Developer account verification",
"Onboarding and organization management", "Manage projects") as read on 2026-12-07. I could not
open the Developer Center itself, so where the docs give no label I say so.

**Deadline.** From **2026-12-09** the Meta AI app checks, before it lets you switch on Developer
Mode, that your Wearables Developer Center account is verified (identity or business) **and** that
the Meta account signed in to the Meta AI app is your designated test account. Until then Developer
Mode works without it. You must be 18 or older.

🌐 = browser only, can be done away from home. 🏠 = needs the glasses or the PC.

### 2a. Register 🌐

1. Open https://wearables.developer.meta.com and sign in. Signing up sends you to
   **work.meta.com** to set up a *Managed Meta Account*. This is a separate developer login, not
   your personal Meta account.
2. Accept the **Acceptable Use Policy** when asked.
3. You land in a personal team (your organization) that is created at first login. Keep it.

**If the signup verification code is rejected.** Meta's docs do not cover this, so these are
general suggestions, not Meta's instructions:

- Ask for a new code and use only the newest one. Older codes stop working.
- Type it within a few minutes, and check the spam folder for the latest mail.
- Try a private browser window or another browser, with ad blockers off.
- Switch off any VPN or Tailscale exit node while signing up.
- After several failures wait an hour before trying again; repeated tries can lock it for a while.
- Start again directly at https://work.meta.com instead of from the Developer Center link.
- Still stuck: use the help link on the work.meta.com sign-in page. I cannot do this part for you.

### 2b. Verify your identity 🌐

You are one person, so use **identity verification** (business verification is for registered
companies and needs company documents).

1. In the header, pick your team in the team selector.
2. Left menu → **Team** → **Verification** tab.
3. Click **Verify identity**. You need a government photo ID and a live selfie, so do this on a
   device with a camera (your phone's browser works).
4. Wait for the result. If it fails, the same place shows **Try again**.

The docs do not say how long the review takes. Start today.

### 2c. Connect the Meta account your glasses use (your test account) 🌐

With identity verification you get one test account: your own personal Meta account, the one the
Meta AI app on your iPhone is signed in with.

1. Left menu → **Team** → **Members**.
2. In your own row, under **Meta account**, click **Connect**. (If it says **Verify identity**
   instead, finish 2b first.)
3. Enter that account's email under **Meta account email** → **Get link**.
4. Click **Open link** while logged in to that personal Meta account in the same browser, and accept.
5. Back in the Developer Center the **Developer mode account** dialog shows **Active** and your row
   shows **Connected**. **Manage** changes it later.

### 2d. Register the iOS app 🌐

1. Click **New project**. Name: up to 50 characters (letters, digits, spaces, underscores), for
   example `RayBan Claude`. Add a description → **Create project**.
2. In the project's sidebar open **Configuration** and add the mobile app details for iOS.
   Enter the bundle ID `com.asphxyx.raybanclaude` where it asks for the iOS app. The docs name
   only one iOS field, **Universal link**, and do not show a bundle ID field; if there is none,
   skip it. Leave Universal link empty: this app uses a custom URL scheme, which is allowed in
   Developer Mode.
3. On the same page, the section **Application ID integration** shows the values to copy: the
   **Wearables Application ID** (this is `META_APP_ID`) and the **client token**
   (`META_CLIENT_TOKEN`). The docs say the client token is generated in the Developer Center but
   not exactly where on the page it sits; look in that section.
4. Keep the client token private. It goes into a GitHub secret in step 3, nowhere else.

In Developer Mode the app also runs with app ID `0` and no client token, so a late answer from
Meta on 2d does not block you. 2b and 2c do, from 2026-12-09.

### 2e. Developer Mode on the phone 🏠

This is step 4 below. It only succeeds after 2b and 2c once the deadline has passed.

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

**Installed an older build?** Builds before 13 pair but cannot connect ("... App Transport
Security policy requires the use of a secure connection"). Download the newest green run from
https://github.com/asphxyx/RayBanClaude/actions/workflows/ios-build.yml and install it over the old
one with Sideloadly exactly as in step 5 (same Apple ID, same bundle ID). Pairing and settings
stay. Check in the app: Settings → About shows **build 13** or higher.

Building locally instead? The template is `ios/Secrets.xcconfig.example`.
If you skip step 2 for now, the build still works with app ID 0 in Developer Mode.

## 4. Glasses: Developer Mode

1. iPhone → Meta AI app → **Settings** → **App Info**.
2. Tap **App version** five times. A **Developer Mode** switch appears; switch it on → **Enable**.
3. Restart the glasses (case closed, then open).

If it will not switch on (from 2026-12-09): the Meta AI app must be signed in with the account you
connected in 2c, the verification from 2b must be active, and the phone needs a network connection.
Only one developer app can be registered on the glasses at a time.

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

1. Open the folder `%USERPROFILE%\Projects\RayBanClaude`.
2. Double-click `firewall-status.cmd`. It lists every inbound rule that touches `bun.exe` or port
   18790 and ends with a one-line **Verdict**. No administrator needed. (An earlier version said
   "No inbound firewall rule" when run without administrator even though the rule existed; that
   is fixed.) A **Block** rule named `bun.exe` means Windows made it from its "Windows Security"
   popup. While it exists the phone cannot connect, because a Block rule beats an Allow rule.
3. Right-click `firewall.cmd` → **Run as administrator**. Run it once more now even if you ran
   it before, so the new `bun.exe` rule gets added. It:
   - removes every inbound rule Windows created for `bun.exe` (Block and Allow) and lists them,
   - adds our rule: TCP port 18790, Tailscale adapter only, from Tailscale addresses only,
   - adds the same rule again for `bun.exe` itself. Windows shows its popup only for a program it
     has no rule for, so this should keep the popup from ever appearing.
4. Run `firewall-status.cmd` again. You should see only rules whose names start with
   `RayBanClaude (Tailscale only)`, all `[Allow]`, and `Verdict: OK`.

If the "Windows Security" popup for Bun appears anyway: whichever button you click, Windows adds
its own `bun.exe` rules (**Cancel** adds Block rules, which cut the phone off). So afterwards
repeat 3; it clears them.

Undo: open an administrator terminal in that folder and run `firewall.cmd remove`. It removes only
our own rules and touches nothing else.

## 8. Tell me which project folders voice work may touch

Until you do, only the RayBanClaude folder is allowed.

1. Copy `glasses.config.example.json` to `glasses.config.json`.
2. In `allowedFolders`, list the folders under `%USERPROFILE%\Projects` you want. Remove the examples.
3. Optional: change `saveFolder` (where "save that" puts pictures) and the watching values.
4. Optional: `phoneActions` lists what Claude may do on the iPhone. The default is
   `timer`, `alarm`, `cancel_timer`, `save_photo`. Calls, messages, navigation, reminders and
   location are off: asking for one gets a spoken "switched off", and the app never asks for
   contacts, location or reminders permission. To allow one, add its name: `call`, `message`,
   `navigate`, `reminder`, `location`. No restart needed on the PC; reconnect the app once.

## 9. Start and pair

1. Double-click `start-glasses.cmd`. Leave the window open.
   If Tailscale is not up yet, the window prints a `WARNING` block and the dashboard shows a red
   banner. Start Tailscale and sign in; within about 5 seconds the banner goes away and the QR
   code appears. No restart needed.
2. Claude Code asks whether to load the development channel. Choose **yes**.
3. The dashboard opens at http://localhost:18790 with a QR code. Under **Safety settings**,
   "Listening on" must show two addresses: `127.0.0.1` and the Tailscale one (`100.x.y.z`).
4. Before using the phone, check the real Claude answers: open a second terminal in the
   `channel` folder and run `bun test/fake-phone.ts`. You should see two replies, the first one
   describing a red circle.
5. iPhone: open the camera, scan the QR code, open it in RayBan Claude.
6. In the app: Settings → **Test connection**. Expect "OK – <address> answered, token valid".
   The app tries the PC address (the `…ts.net` name) first and then the second address (the
   Tailscale IP). If something fails, the line names each address and the reason; send me that
   text.
7. In the app: Settings → **Connect glasses via Meta AI** → allow in the Meta AI app.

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
