// RayBan Claude – dashboard (runs on http://localhost only, see server.ts)
'use strict'

const REFRESH_MS = 3000
const COPY_FEEDBACK_MS = 1800
const state = { token: '', port: 0, host: '', tailscale: '', pairingKey: null }

const $ = id => document.getElementById(id)

function setStatus(el, text, kind) {
  el.textContent = text
  el.className = 'hint' + (kind ? ' ' + kind : '')
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + state.token, ...(options.headers || {}) },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'Error ' + res.status)
  return data
}

async function copyText(text, button) {
  await navigator.clipboard.writeText(text)
  const original = button.textContent
  button.textContent = 'Copied ✓'
  setTimeout(() => { button.textContent = original }, COPY_FEEDBACK_MS)
}

/** The phone reaches this PC only through Tailscale – without it there is nothing to pair with. */
function renderPairing() {
  $('host').textContent = state.host || '(Tailscale is not running)'
  $('port').textContent = String(state.port)
  $('token').textContent = state.token
  const hint = $('remote-hint')
  if (!state.host) {
    $('qr').hidden = true
    setStatus($('qr-hint'), 'No QR code: Tailscale is not running on this PC.', 'bad')
    setStatus(hint, 'Start Tailscale and sign in. The QR code appears here by itself within seconds.', 'bad')
    return
  }
  const img = $('qr')
  img.src = '/api/pair.svg'
  img.onload = () => setStatus($('qr-hint'), 'Scan with the iPhone camera')
  img.onerror = () => setStatus($('qr-hint'), 'Could not generate QR code', 'bad')
  setStatus(hint, '🌍 Pairing via Tailscale (' + state.host + ') – works at home and away.', 'ok')
}

/** Redraws the pairing card only when the address or token changed, so the QR code appears as soon as Tailscale is up. */
function syncPairing() {
  const key = [state.host, state.port, state.token].join('|')
  if (key === state.pairingKey) return
  state.pairingKey = key
  renderPairing()
}

/** Loud banner while the phone cannot reach this PC (Tailscale down, port not opened, or the self-check failed). */
function renderWarning(local) {
  const banner = $('warning')
  banner.hidden = !local.warning
  banner.textContent = local.warning ? '⚠️ ' + local.warning : ''
}

function badge(id, kind, text) {
  const dot = document.createElement('span')
  dot.className = 'dot ' + kind
  $(id).replaceChildren(dot, document.createTextNode(text))
}

function renderBadges(status) {
  const clients = status.clients || 0
  badge('badge-clients', clients ? 'ok' : 'warn', clients === 1 ? '1 app connected' : clients + ' apps connected')
  badge('badge-watch', status.watching ? 'warn' : 'ok', status.watching ? 'Watching ON' : 'Watching off')
}

/** PASS or FAIL of the server's connection to its own Tailscale address – listening alone is not proof. */
function renderSelfCheck(check) {
  if (!check) return setStatus($('self-check'), 'Not run yet – no Tailscale listener to connect to.')
  setStatus($('self-check'), check.line, check.ok ? 'ok' : 'bad')
}

function renderSafety(local) {
  renderSelfCheck(local.selfCheck)
  $('listening').textContent = local.listening.join(', ') + ' (port ' + local.port + ')'
  $('folders').textContent = local.allowedFolders.join(' ; ')
  $('save-folder').textContent = local.saveFolder
  const w = local.watch
  $('watch-config').textContent = 'every ' + w.interval_seconds + ' s · ' + w.max_dimension + ' px · off after ' + w.timeout_minutes + ' min'
}

function renderActivity(entries) {
  const list = $('activity')
  list.replaceChildren()
  if (!entries.length) {
    const li = document.createElement('li')
    li.className = 'hint'
    li.textContent = 'No messages yet.'
    list.append(li)
    return
  }
  entries.forEach(e => {
    const li = document.createElement('li')
    const t = document.createElement('span')
    t.className = 't'
    t.textContent = new Date(e.ts).toLocaleTimeString('en-GB')
    const who = document.createElement('span')
    who.className = e.direction === 'in' ? 'in' : 'out'
    who.textContent = (e.direction === 'in' ? '← ' : '→ ') + e.source + (e.hasImage ? ' 📷' : '')
    const text = document.createElement('span')
    text.textContent = e.text // textContent: no HTML from messages (XSS protection)
    li.append(t, who, text)
    list.append(li)
  })
}

async function loadLocal() {
  const res = await fetch('/api/local')
  if (!res.ok) return null
  const local = await res.json()
  state.token = local.token // follows a rotated token without a reload
  state.port = local.port
  state.tailscale = local.tailscale || ''
  state.host = local.tailscaleName || state.tailscale
  return local
}

async function refresh() {
  try {
    const local = await loadLocal()
    if (local) {
      syncPairing()
      renderWarning(local)
      renderSafety(local)
    }
    renderBadges(await api('/api/status'))
    renderActivity((await api('/api/activity')).activity || [])
  } catch (e) {
    console.warn('Refresh failed', e)
  }
}

async function init() {
  const local = await loadLocal()
  if (!local) {
    document.body.textContent = 'The dashboard is only reachable directly on the PC at http://localhost.'
    return
  }
  $('version').textContent = 'v' + local.version
  syncPairing()
  renderWarning(local)
  renderSafety(local)

  $('btn-reveal').addEventListener('click', ev => {
    const shown = $('token').classList.toggle('shown')
    ev.target.textContent = shown ? 'Hide token' : 'Show token'
  })
  $('btn-copy').addEventListener('click', ev =>
    copyText('Host: ' + state.host + '\nPort: ' + state.port + '\nToken: ' + state.token, ev.target))

  $('btn-test').addEventListener('click', async () => {
    const status = $('test-status')
    try {
      const r = await api('/api/test-message', { method: 'POST', body: JSON.stringify({ text: $('test-text').value }) })
      setStatus(status, r.delivered_to ? 'Delivered to ' + r.delivered_to + ' app(s) ✓' : 'No app connected – pair first', r.delivered_to ? 'ok' : 'bad')
    } catch (e) { setStatus(status, e.message, 'bad') }
  })

  refresh()
  setInterval(refresh, REFRESH_MS)
}

init()
