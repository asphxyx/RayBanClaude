/**
 * Central constants of the channel server (limits, times, HTTP status codes).
 */

export const VERSION = '2.1.0'
export const SERVER_NAME = 'raybanclaude'

// ── Units ──────────────────────────────────────────────────────────────
export const BYTES_PER_KB = 1024
export const BYTES_PER_MB = 1_048_576
export const MS_PER_SECOND = 1000
export const MS_PER_MINUTE = 60_000
export const MS_PER_HOUR = 3_600_000

// ── Network ───────────────────────────────────────────────────────────────
export const DEFAULT_PORT = 18790
export const MIN_PORT = 1024
export const MAX_PORT = 65535
export const HTTP_DEFAULT_PORT = 80
/** The server only ever binds to this PC and to the Tailscale interface – never to the LAN or 0.0.0.0. */
export const LOOPBACK_HOST = '127.0.0.1'
/** How often the server checks whether Tailscale came up, went away or changed its address */
export const TAILSCALE_POLL_MS = 5000
export const TAILSCALE_CLI_TIMEOUT_MS = 4000
export const TAILSCALE_NAME_TTL_MS = 60_000
/** A missing name is asked for again soon – Tailscale may just have come up */
export const TAILSCALE_NAME_MISS_TTL_MS = 5000
/** Self-check: one real connection to the own Tailscale address. A firewall drop shows as a timeout. */
export const SELF_CHECK_TIMEOUT_MS = 3000
/** A passing self-check is repeated this often; a failing one on every Tailscale poll. */
export const SELF_CHECK_RECHECK_MS = 60_000

// ── Limits ─────────────────────────────────────────────────────────────
export const MAX_TEXT_CHARS = 8000            // user message
export const MAX_REPLY_CHARS = 10_000         // reply from Claude
export const MAX_MODE_PROMPT_CHARS = 4000
export const MAX_MODE_NAME_CHARS = 60
export const MAX_REASON_CHARS = 120
export const MAX_TEST_MESSAGE_CHARS = 500
export const MAX_LOG_PREVIEW_CHARS = 80
export const MAX_ACTIVITY_TEXT_CHARS = 160
export const MAX_ACTIVITY_ENTRIES = 100
export const MAX_ATTACHMENTS = 5

export const MAX_IMAGE_MB = 12
export const MAX_IMAGE_BYTES = MAX_IMAGE_MB * BYTES_PER_MB
export const MAX_ATTACHMENT_MB = 25
export const MAX_ATTACHMENT_BYTES = MAX_ATTACHMENT_MB * BYTES_PER_MB
export const MAX_REQUEST_MB = 16
export const MAX_REQUEST_BYTES = MAX_REQUEST_MB * BYTES_PER_MB

/** Base64 inflates by 4/3 – upper bound for the length of a Base64 image. */
const BASE64_GROUP_BYTES = 3
const BASE64_GROUP_CHARS = 4
export const MAX_IMAGE_BASE64_CHARS = Math.ceil(MAX_IMAGE_BYTES / BASE64_GROUP_BYTES) * BASE64_GROUP_CHARS + BASE64_GROUP_CHARS

// ── Times ─────────────────────────────────────────────────────────────────
export const FILE_TTL_HOURS = 24             // attachments Claude sent to the app (outbox)
export const FILE_TTL_MS = FILE_TTL_HOURS * MS_PER_HOUR

// ── Camera frames: processed and discarded ─────────────────────────────────
/** Claude Code can only look at an image through a file, so a frame lives on disk for this long at most. */
export const FRAME_TTL_SECONDS = 120
export const FRAME_TTL_MS = FRAME_TTL_SECONDS * MS_PER_SECOND
export const FRAME_SWEEP_MS = 15_000
/** How long "save that" can still reach the last frame (kept in memory only). */
export const SAVE_WINDOW_MINUTES = 10
export const SAVE_WINDOW_MS = SAVE_WINDOW_MINUTES * MS_PER_MINUTE
export const MAX_NOTE_CHARS = 2000

// ── Live watching ──────────────────────────────────────────────────────────
export const MAX_WATCH_GOAL_CHARS = 300
/** If Claude neither replies nor passes on a watch frame within this time, the next frame is let through. */
export const WATCH_REPLY_TIMEOUT_MS = 45_000
export const WATCH_INTERVAL_SECONDS = { fallback: 5, min: 2, max: 60 } as const
export const WATCH_TIMEOUT_MINUTES = { fallback: 10, min: 1, max: 10 } as const
export const WATCH_MAX_DIMENSION = { fallback: 768, min: 256, max: 1568 } as const
export const WATCH_MIN_CHANGE_PERCENT = { fallback: 6, min: 0, max: 100 } as const

// ── Spoken confirmation ────────────────────────────────────────────────────
/** The only word that approves a risky action. Anything else is a no. */
export const CONFIRM_WORD = 'confirm'
export const CONFIRM_TIMEOUT_MS = 60_000
export const CONFIRM_ID_CHARS = 5
/** After "confirm", the confirmed shell command may run once within this time. */
export const GRANT_TTL_MS = 120_000
/** Token file is checked this often, so `rotate-token` takes effect without a restart. */
export const TOKEN_POLL_MS = 2000
/** WebSocket close code sent to paired apps when the token was rotated. */
export const WS_CLOSE_TOKEN_ROTATED = 4001
export const AUTH_MAX_FAILS = 10
export const AUTH_WINDOW_MINUTES = 15
export const AUTH_WINDOW_MS = AUTH_WINDOW_MINUTES * MS_PER_MINUTE
export const AUTH_LOCK_MS = AUTH_WINDOW_MS
export const CAPTURE_TTL_MINUTES = 5
export const CAPTURE_TTL_MS = CAPTURE_TTL_MINUTES * MS_PER_MINUTE
export const WS_IDLE_TIMEOUT_SECONDS = 120
export const PHONE_ACTION_TIMEOUT_MS = 25_000
export const MAX_ACTION_RESULT_CHARS = 300

// ── Memory ─────────────────────────────────────────────────────────────
export const MAX_MEMORY_ITEMS = 200
export const MAX_MEMORY_ITEM_CHARS = 300


// ── Token ──────────────────────────────────────────────────────────────────
export const TOKEN_BYTES = 24              // → 48 hex characters
export const TOKEN_PREVIEW_CHARS = 4
export const TOKEN_PREVIEW_TAIL = -2
export const RANDOM_SUFFIX_BYTES = 4
export const PRIVATE_FILE_MODE = 0o600

// ── Image formats (magic bytes) ──────────────────────────────────────────────
export const JPEG_MAGIC_HEX = 'ffd8ff'
export const PNG_MAGIC_HEX = '89504e47'
export const HEIC_BRAND_START = 4
export const HEIC_BRAND_END = 12
export const MIN_IMAGE_HEADER_BYTES = HEIC_BRAND_END

// ── HTTP status ────────────────────────────────────────────────────────────
export const HTTP_OK = 200
export const HTTP_ACCEPTED = 202
export const HTTP_BAD_REQUEST = 400
export const HTTP_UNAUTHORIZED = 401
export const HTTP_FORBIDDEN = 403
export const HTTP_NOT_FOUND = 404
export const HTTP_PAYLOAD_TOO_LARGE = 413
export const HTTP_UNSUPPORTED_MEDIA = 415
export const HTTP_TOO_MANY_REQUESTS = 429
export const HTTP_INTERNAL_ERROR = 500
export const HTTP_CONFLICT = 409
export const HTTP_SERVICE_UNAVAILABLE = 503

/** WebSocket readyState "open" (see WHATWG specification). */
export const WS_OPEN = 1
