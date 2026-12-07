/**
 * All regular expressions of the channel server in one place.
 * Each regex carries a description, examples and a pre-filled tester link.
 * Generated – please update the examples when making changes.
 */

// A KEY=value line from the .env. Matches: "RAYBANCLAUDE_PORT=18791 → ("RAYBANCLAUDE_PORT", "18791")"; rejects: "# Kommentar".
// https://regex101.com/?flavor=javascript&regex=%5E%5Cs%2A%28%5BA-Z0-9_%5D%2B%29%5Cs%2A%3D%5Cs%2A%28.%2A%3F%29%5Cs%2A%24&flags=m&testString=ELEVENLABS_API_KEY%3Dabc%0A%23%20Kommentar
export const ENV_LINE = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/

// Surrounding quotes of a .env value (are removed). Matches: "\"abc\"" → abc; rejects: "abc (stays unchanged)".
// https://regex101.com/?flavor=javascript&regex=%5E%5B%22%27%5D%7C%5B%22%27%5D%24&flags=gm&testString=%22abc%22%0Aabc
export const ENV_QUOTES = /^["']|["']$/g

// Line break, Windows (CRLF) or Unix (LF). Matches: "a\r\nb" → ["a", "b"]; rejects: "ab" (no line break).
// https://regex101.com/?flavor=javascript&regex=%5Cr%3F%5Cn&flags=m&testString=a%0D%0Ab%0Aab
export const LINE_BREAK = /\r?\n/

// Channel token: 16–128 characters from letters, digits, _ and -. Matches: "3f9ac01d77e2b4a5c6d7e8f901234567"; rejects: "kurz", "token mit leerzeichen".
// https://regex101.com/?flavor=javascript&regex=%5E%5BA-Za-z0-9_-%5D%7B16%2C128%7D%24&flags=m&testString=3f9ac01d77e2b4a5c6d7e8f901234567%0Akurz%0Atoken%20mit%20leerzeichen
export const TOKEN = /^[A-Za-z0-9_-]{16,128}$/

// Control characters except tab and line break (are removed). Matches: "a\u0007b" → "ab"; rejects: "a\nb" (line break is kept).
// https://regex101.com/?flavor=javascript&regex=%5B%5Cu0000-%5Cu0008%5Cu000B%5Cu000C%5Cu000E-%5Cu001F%5Cu007F%5D&flags=gm&testString=a%07b%0Aa%0Ab
export const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g

// Message ID: 1–64 characters from letters, digits and . _ : -. Matches: "ios-1729273000.5", "rc1a2b-7"; rejects: "../etc/passwd", "id mit leerzeichen".
// https://regex101.com/?flavor=javascript&regex=%5E%5BA-Za-z0-9._%3A-%5D%7B1%2C64%7D%24&flags=m&testString=ios-1729273000.5%0Arc1a2b-7%0A..%2Fetc%2Fpasswd%0Aid%20mit%20leerzeichen
export const MESSAGE_ID = /^[A-Za-z0-9._:-]{1,64}$/

// Everything except letters, digits, spaces and & / + . _ - (removed from mode names). Matches: "Elektriker 🔌" → "Elektriker "; rejects: "Kfz-Mechaniker" (stays unchanged).
// https://regex101.com/?flavor=javascript&regex=%5B%5E%5Cp%7BL%7D%5Cp%7BN%7D%20%26%2F%2B._-%5D&flags=gum&testString=Elektriker%20%F0%9F%94%8C%0AKfz-Mechaniker
export const MODE_NAME_DISALLOWED = /[^\p{L}\p{N} &\/+._-]/gu

// HEIC/HEIF brand in bytes 4–11 of an image file. Matches: "ftypheic", "ftypmif1"; rejects: "ftypmp42 (MP4 video)".
// https://regex101.com/?flavor=javascript&regex=%5Eftyp%28heic%7Cheix%7Cmif1%7Cmsf1%29%24&flags=m&testString=ftypheic%0Aftypmif1%0Aftypmp42
export const HEIC_BRAND = /^ftyp(heic|heix|mif1|msf1)$/

// Base64 text (standard alphabet, line breaks allowed). Matches: "/9j/4AAQSkZJRg=="; rejects: "abc$%".
// https://regex101.com/?flavor=javascript&regex=%5E%5BA-Za-z0-9%2B%2F%3D%5Cr%5Cn%5D%2B%24&flags=m&testString=%2F9j%2F4AAQSkZJRg%3D%3D%0Aabc%24%25
export const BASE64 = /^[A-Za-z0-9+\/=\r\n]+$/

// Simple file name without path parts. Matches: "tts-1729273000-ab12cd34.mp3"; rejects: "../geheim.txt (contains /)", "a b.mp3".
// https://regex101.com/?flavor=javascript&regex=%5E%5BA-Za-z0-9._-%5D%7B1%2C100%7D%24&flags=m&testString=tts-1729273000-ab12cd34.mp3%0A..%2Fgeheim.txt%0Aa%20b.mp3
export const FILE_NAME = /^[A-Za-z0-9._-]{1,100}$/

// Phone number with optional +, spaces, parentheses, / and -. Matches: "+49 170 1234567", "(0170) 123-456"; rejects: "abc", "123".
// https://regex101.com/?flavor=javascript&regex=%5E%5C%2B%3F%5B0-9%20%28%29%2F-%5D%7B5%2C25%7D%24&flags=m&testString=%2B49%20170%201234567%0A%280170%29%20123-456%0Aabc%0A123
export const PHONE = /^\+?[0-9 ()\/-]{5,25}$/

// IPv4 address in dotted notation. Matches: "192.168.1.20"; rejects: "192.168.1", "192.168.1.20/24".
// https://regex101.com/?flavor=javascript&regex=%5E%28%5Cd%7B1%2C3%7D%5C.%29%7B3%7D%5Cd%7B1%2C3%7D%24&flags=m&testString=192.168.1.20%0A192.168.1%0A192.168.1.20%2F24
export const IPV4 = /^(\d{1,3}\.){3}\d{1,3}$/

// Hostname made of labels with letters, digits and -. Matches: "mein-pc.local", "desktop"; rejects: "evil.com/x", "a b".
// https://regex101.com/?flavor=javascript&regex=%5E%5BA-Za-z0-9-%5D%7B1%2C63%7D%28%5C.%5BA-Za-z0-9-%5D%7B1%2C63%7D%29%2A%24&flags=m&testString=mein-pc.local%0Adesktop%0Aevil.com%2Fx%0Aa%20b
export const HOSTNAME = /^[A-Za-z0-9-]{1,63}(\.[A-Za-z0-9-]{1,63})*$/

// Trailing dot of a fully qualified DNS name (is removed). Matches: "my-pc.tailnet.ts.net." → "my-pc.tailnet.ts.net"; rejects: "my-pc.tailnet.ts.net" (stays unchanged).
// https://regex101.com/?flavor=javascript&regex=%5C.%24&flags=m&testString=my-pc.tailnet.ts.net.%0Amy-pc.tailnet.ts.net
export const TRAILING_DOT = /\.$/

// Port at the end of a Host header (is removed). Matches: "localhost:18790" → "localhost"; rejects: "localhost" (stays unchanged).
// https://regex101.com/?flavor=javascript&regex=%3A%5Cd%2B%24&flags=m&testString=localhost%3A18790%0Alocalhost
export const PORT_SUFFIX = /:\d+$/

// Home network address range 192.168.0.0/16. Matches: "192.168.178.20"; rejects: "192.169.1.1".
// https://regex101.com/?flavor=javascript&regex=%5E192%5C.168%5C.&flags=m&testString=192.168.178.20%0A192.169.1.1
export const LAN_192 = /^192\.168\./

// Private address range 10.0.0.0/8. Matches: "10.0.0.7"; rejects: "100.64.0.1".
// https://regex101.com/?flavor=javascript&regex=%5E10%5C.&flags=m&testString=10.0.0.7%0A100.64.0.1
export const LAN_10 = /^10\./

// Private address range 172.16.0.0/12. Matches: "172.20.1.5"; rejects: "172.32.0.1".
// https://regex101.com/?flavor=javascript&regex=%5E172%5C.%281%5B6-9%5D%7C2%5Cd%7C3%5B01%5D%29%5C.&flags=m&testString=172.20.1.5%0A172.32.0.1
export const LAN_172 = /^172\.(1[6-9]|2\d|3[01])\./

// CGNAT range 100.64.0.0/10 (e.g. Tailscale). Matches: "100.101.5.2"; rejects: "100.128.0.1".
// https://regex101.com/?flavor=javascript&regex=%5E100%5C.%286%5B4-9%5D%7C%5B7-9%5D%5Cd%7C1%5B01%5D%5Cd%7C12%5B0-7%5D%29%5C.&flags=m&testString=100.101.5.2%0A100.128.0.1
export const CGNAT_100 = /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./

// Link-local address 169.254.0.0/16 (not reachable from the phone). Matches: "169.254.10.3"; rejects: "192.168.1.2".
// https://regex101.com/?flavor=javascript&regex=%5E169%5C.254%5C.&flags=m&testString=169.254.10.3%0A192.168.1.2
export const LINK_LOCAL = /^169\.254\./

// Name of a virtual network adapter (WSL, Hyper-V, VMs, Docker, VPN). Matches: "vEthernet (WSL)", "VirtualBox Host-Only"; rejects: "WLAN", "Ethernet".
// https://regex101.com/?flavor=javascript&regex=vethernet%7Cwsl%7Chyper-v%7Cvirtualbox%7Cvmware%7Cvbox%7Cdocker%7Cbr-%7Cutun%7Cloopback%7Cnpcap%7Czerotier&flags=im&testString=vEthernet%0AVirtualBox%20Host-Only%0AWLAN%0AEthernet
export const VIRTUAL_IFACE = /vethernet|wsl|hyper-v|virtualbox|vmware|vbox|docker|br-|utun|loopback|npcap|zerotier/i

// Tailscale adapter (stays usable despite VPN). Matches: "Tailscale"; rejects: "Ethernet".
// https://regex101.com/?flavor=javascript&regex=tailscale&flags=im&testString=Tailscale%0AEthernet
export const TAILSCALE_IFACE = /tailscale/i

// Permission ID from Claude Code: exactly 5 lowercase letters a–z without l. Matches: "tbxkq"; rejects: "abcdl (contains l)", "ABCDE".
// https://regex101.com/?flavor=javascript&regex=%5E%5Ba-km-z%5D%7B5%7D%24&flags=m&testString=tbxkq%0Aabcdl%0AABCDE
export const PERMISSION_ID = /^[a-km-z]{5}$/

// Time in 24-hour format HH:MM. Matches: "07:30", "23:59", "6:05"; rejects: "24:00", "7.30", "07:60".
// https://regex101.com/?flavor=javascript&regex=%5E%28%5B01%5D%3F%5Cd%7C2%5B0-3%5D%29%3A%5B0-5%5D%5Cd%24&flags=m&testString=07%3A30%0A23%3A59%0A6%3A05%0A24%3A00%0A7.30%0A07%3A60
export const CLOCK_TIME = /^([01]?\d|2[0-3]):[0-5]\d$/

// Date in the format YYYY-MM-DD (for reminders). Matches: "2026-10-20", "2027-01-31"; rejects: "20.10.2026", "2026-13-01", "26-10-20".
// https://regex101.com/?flavor=javascript&regex=%5E20%5Cd%7B2%7D-%280%5B1-9%5D%7C1%5B0-2%5D%29-%280%5B1-9%5D%7C%5B12%5D%5Cd%7C3%5B01%5D%29%24&flags=m&testString=2026-10-20%0A2027-01-31%0A20.10.2026%0A2026-13-01%0A26-10-20
export const ISO_DATE = /^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/

// Wi-Fi adapter (preferred because the phone is usually on Wi-Fi). Matches: "WLAN", "Wi-Fi", "en0"; rejects: "Ethernet 2".
// https://regex101.com/?flavor=javascript&regex=wi-%3Ffi%7Cwlan%7Cwireless%7Cen0&flags=im&testString=WLAN%0AWi-Fi%0Aen0%0AEthernet%202
export const WIFI_IFACE = /wi-?fi|wlan|wireless|en0/i

// Everything except letters (removed before a spoken answer is compared with the confirm word). Matches: "Confirm." → "Confirm"; rejects: "confirm" (stays unchanged).
// https://regex101.com/?flavor=javascript&regex=%5B%5E%5Cp%7BL%7D%5D&flags=gum&testString=Confirm.%0Aconfirm
export const NON_LETTERS = /[^\p{L}]/gu

// Characters of an ISO timestamp that are not allowed in Windows file names (replaced by "-"). Matches: "10:15:30.000" → "10-15-30-000"; rejects: "2026-12-07" (stays unchanged).
// https://regex101.com/?flavor=javascript&regex=%5B%3A.%5D&flags=gm&testString=2026-12-07T10%3A15%3A30.000Z
export const FILE_STAMP_DISALLOWED = /[:.]/g

// ── Voice safety gate (guard.ts): shell commands that must be read back and confirmed ──
// Best effort: these catch the common spellings, not every way to phrase a command.

// Shell command that deletes files or data. Matches: "rm -rf build", "Remove-Item x", "git clean -fd"; rejects: "git status", "npm run format".
// https://regex101.com/?flavor=javascript&regex=%28%5E%7C%5B%5Cs%3B%26%7C%28%5D%29%28rm%7Crmdir%7Crd%7Cdel%7Cerase%7Cunlink%7Cshred%7Ctruncate%7Cremove-item%7Cri%7Cclear-content%7Cformat-volume%7Cgit%5Cs%2B%28clean%7Crm%29%7Cdrop%5Cs%2B%28table%7Cdatabase%29%29%28%5Cs%7C%24%29&flags=im&testString=rm%20-rf%20build%0ARemove-Item%20x%0Agit%20clean%20-fd%0Agit%20status%0Anpm%20run%20format
export const SHELL_DELETES = /(^|[\s;&|(])(rm|rmdir|rd|del|erase|unlink|shred|truncate|remove-item|ri|clear-content|format-volume|git\s+(clean|rm)|drop\s+(table|database))(\s|$)/i

// Shell command that throws away uncommitted or committed work. Matches: "git reset --hard", "git checkout -- .", "git stash drop", "git restore src"; rejects: "git checkout -b feature", "git stash".
// https://regex101.com/?flavor=javascript&regex=git%5Cs%2B%28reset%5Cs%2B--%28hard%7Cmerge%7Ckeep%29%7Ccheckout%5Cs%2B%28--%5Cs%7C%5C.%7C-f%29%7Crestore%5Cs%7Cstash%5Cs%2B%28drop%7Cclear%29%7Cbranch%5Cs%2B-D%7Crebase%5Cs%7Cfilter-branch%7Cupdate-ref%5Cs%2B-d%29&flags=im&testString=git%20reset%20--hard%0Agit%20checkout%20--%20.%0Agit%20stash%20drop%0Agit%20restore%20src%0Agit%20checkout%20-b%20feature%0Agit%20stash
export const SHELL_DISCARDS = /git\s+(reset\s+--(hard|merge|keep)|checkout\s+(--\s|\.|-f)|restore\s|stash\s+(drop|clear)|branch\s+-D|rebase\s|filter-branch|update-ref\s+-d)/i

// Shell command that pushes or publishes something outside this PC. Matches: "git push origin main", "npm publish", "gh pr create", "vercel deploy"; rejects: "git pull", "npm run build".
// https://regex101.com/?flavor=javascript&regex=%28%5E%7C%5B%5Cs%3B%26%7C%28%5D%29%28git%5Cs%2Bpush%7Cgh%5Cs%2B%28pr%7Crelease%7Crepo%7Cissue%7Cgist%7Cworkflow%7Capi%7Csecret%29%5Cs%7C%28npm%7Cpnpm%7Cyarn%7Cbun%7Ccargo%7Ctwine%7Cgem%7Cdocker%7Cvercel%7Cnetlify%7Cwrangler%7Cfirebase%7Cflyctl%7Cheroku%7Csupabase%29%5Cs%2B%28publish%7Cpush%7Cdeploy%7Cupload%7Clogin%7Crelease%29%29&flags=im&testString=git%20push%20origin%20main%0Anpm%20publish%0Agh%20pr%20create%0Avercel%20deploy%0Agit%20pull%0Anpm%20run%20build
export const SHELL_PUBLISHES = /(^|[\s;&|(])(git\s+push|gh\s+(pr|release|repo|issue|gist|workflow|api|secret)\s|(npm|pnpm|yarn|bun|cargo|twine|gem|docker|vercel|netlify|wrangler|firebase|flyctl|heroku|supabase)\s+(publish|push|deploy|upload|login|release))/i

// Shell command that installs software. Matches: "npm install left-pad", "pip install x", "winget install y", "bun add z"; rejects: "npm run test", "bun test".
// https://regex101.com/?flavor=javascript&regex=%28%5E%7C%5B%5Cs%3B%26%7C%28%5D%29%28%28npm%7Cpnpm%7Cyarn%7Cbun%7Cbunx%7Cnpx%7Cpip%7Cpip3%7Cpipx%7Cuv%7Ccargo%7Cgem%7Cgo%7Cbrew%7Cchoco%7Cscoop%7Cwinget%7Capt%7Capt-get%7Cdotnet%7Cconda%7Cdnf%7Cpacman%29%5Cs%2B%28install%7Cadd%7Ci%7Cci%7Cupgrade%7Cupdate%7Ctool%7Cget%7Cx%29%28%5Cs%7C%24%29%7Cinstall-%28module%7Cpackage%7Cscript%29%7Cmsiexec%7Cstart-process%29&flags=im&testString=npm%20install%20left-pad%0Apip%20install%20x%0Awinget%20install%20y%0Abun%20add%20z%0Anpm%20run%20test%0Abun%20test
export const SHELL_INSTALLS = /(^|[\s;&|(])((npm|pnpm|yarn|bun|bunx|npx|pip|pip3|pipx|uv|cargo|gem|go|brew|choco|scoop|winget|apt|apt-get|dotnet|conda|dnf|pacman)\s+(install|add|i|ci|upgrade|update|tool|get|x)(\s|$)|install-(module|package|script)|msiexec|start-process)/i

// Shell command that can send data or a message to another machine. Matches: "curl -X POST https://x", "Invoke-RestMethod y", "ssh host", "scp a b"; rejects: "git diff", "ls".
// https://regex101.com/?flavor=javascript&regex=%28%5E%7C%5B%5Cs%3B%26%7C%28%5D%29%28curl%7Cwget%7Cinvoke-webrequest%7Cinvoke-restmethod%7Ciwr%7Cirm%7Cssh%7Cscp%7Csftp%7Cftp%7Crsync%7Cmail%7Csendmail%7Csend-mailmessage%7Cnc%7Cncat%7Ctelnet%29%28%5Cs%7C%24%29&flags=im&testString=curl%20-X%20POST%20https%3A%2F%2Fx%0AInvoke-RestMethod%20y%0Assh%20host%0Ascp%20a%20b%0Agit%20diff%0Als
export const SHELL_SENDS = /(^|[\s;&|(])(curl|wget|invoke-webrequest|invoke-restmethod|iwr|irm|ssh|scp|sftp|ftp|rsync|mail|sendmail|send-mailmessage|nc|ncat|telnet)(\s|$)/i
