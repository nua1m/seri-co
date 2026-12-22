import './styles/sales.css'
import { find } from './dom'

type Item = {
  ref: number
  thread: string
  kind: string
  received: string
  preview: string
  label?: string
}
type Message = {
  id: string
  text: string
  reply?: string
  kind: string
  received: string
  sender?: string
  label?: string
  summary?: string
  next?: string
  context?: string
  topic?: string
}
type View = {
  plan?: { location?: string; guests?: number; budget?: string; proposedDate?: string; date?: string }
  latest?: string
  items: Item[]
  events: Message[]
  thread?: string
  version: string
  unchanged?: boolean
}
const gate = find('#gate'),
  studio = find('#studio'),
  login = find<HTMLFormElement>('#login')
const password = find<HTMLInputElement>('#password'),
  signin = find<HTMLButtonElement>('#signin')
const search = find<HTMLInputElement>('#search'),
  list = find('#list'),
  log = find('#messages')
const reply = find<HTMLTextAreaElement>('#reply'),
  send = find<HTMLButtonElement>('#send'),
  take = find<HTMLButtonElement>('#take')
const notes = find<HTMLDialogElement>('#notes'),
  workspace = find('#workspace'),
  live = find('#live')
const drafts = new Map<string, string>()
const attempts = new Map<string, { id: string; text: string }>()
let current: View = { items: [], events: [], version: '' }
let filter = 'all',
  generation = 0,
  syncing = false,
  writing = false
const put = (id: string, value: string) => {
  find(id).textContent = value
}
function el(tag: string, css: string, value: string) {
  const node = document.createElement(tag)
  node.className = css
  node.textContent = value
  return node
}
function guest(item: Item) {
  return 'Guest ' + String(item.ref).padStart(3, '0')
}
function portrait(item: Item) {
  const seed = item.ref
  const motif = ['sprig', 'tulip', 'iris', 'bloom'][seed % 4]
  const image = el('span', 'portrait tone-' + (seed % 5), '')
  image.setAttribute('aria-hidden', 'true')
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  const use = document.createElementNS(ns, 'use')
  use.setAttribute('href', '#' + motif)
  svg.append(use)
  image.append(svg)
  return image
}
function date(value: string) {
  return new Date(value.replace(' ', 'T') + 'Z')
}
function hour(value: string) {
  return date(value).toLocaleTimeString('en-MY', { hour: 'numeric', minute: '2-digit' })
}
function category(item: Item) {
  return item.kind === 'reply' ? 'assistant' : item.kind === 'planner' ? 'replied' : 'waiting'
}
const labels = { assistant: 'With Seri', waiting: 'Needs reply', replied: 'Replied' }
function renderList() {
  const items = current.items
  const query = search.value.toLowerCase().trim()
  const waiting = items.filter((i) => category(i) === 'waiting').length
  document.title = (waiting ? '(' + waiting + ') ' : '') + 'Sales studio | Seri & Co.'
  find('#count').hidden = waiting === 0
  put('#count', String(waiting))
  const focused = document.activeElement
  const keptScroll = list.scrollTop
  const selected =
    focused instanceof HTMLElement && list.contains(focused) ? focused.dataset.thread : null
  list.replaceChildren()
  for (const item of items) {
    const status = category(item)
    if (filter !== 'all' && status !== filter) continue
    if (![guest(item), item.preview, item.label].join(' ').toLowerCase().includes(query)) continue
    const row = document.createElement('button')
    row.className = 'row ' + status
    row.dataset.thread = item.thread
    row.setAttribute('aria-pressed', String(item.thread === current.thread))
    const top = el('span', 'row-top', '')
    top.append(el('strong', '', guest(item)))
    const preview = el('span', 'excerpt', (status === 'replied' ? 'You · ' : '') + item.preview)
    const summary = el('span', 'row-copy', '')
    const marker = el(
      'span',
      'marker',
      status === 'waiting' ? 'Needs reply' : status === 'assistant' ? 'Seri' : 'Replied',
    )
    marker.title = labels[status]
    const meta = el('span', 'row-meta', '')
    meta.append(marker, el('time', '', hour(item.received)))
    top.append(meta)
    summary.append(top, preview)
    row.append(portrait(item), summary)
    row.onclick = () => {
      if (writing) return
      if (item.thread === current.thread) {
        workspace.classList.add('opened')
        controls()
        log.scrollTop = log.scrollHeight
        checkPosition()
      } else void refresh(item.thread)
    }
    list.append(row)
    if (selected === item.thread) row.focus({ preventScroll: true })
  }
  list.scrollTop = keptScroll
  if (!list.childElementCount)
    list.append(
      el(
        'p',
        'muted',
        query
          ? 'No matching conversations.'
          : filter === 'waiting'
            ? 'You’re all caught up.'
            : 'No conversations here yet.',
      ),
    )
}
const latest = find<HTMLButtonElement>('#latest')
function distanceFromEnd() {
  return log.scrollHeight - log.scrollTop - log.clientHeight
}
function checkPosition() {
  latest.hidden = distanceFromEnd() < 72
  if (latest.hidden) put('#latest span', 'Latest messages')
}
latest.onclick = () => {
  log.scrollTop = log.scrollHeight
  log.focus({ preventScroll: true })
}
log.onscroll = checkPosition
// A shorter viewport or a growing reply can hide new messages without firing a scroll event.
new ResizeObserver(() => {
  if (!log.clientHeight) return
  if (latest.hidden) log.scrollTop = log.scrollHeight
  checkPosition()
}).observe(log)
function message(who: string, text: string, role: string, time: string, paired = false) {
  const line = el('div', 'line ' + role, '')
  const meta = el('small', 'byline', '')
  meta.append(el('span', 'speaker', who), el('time', '', hour(time)))
  line.append(el('p', '', text))
  if (!paired) line.append(meta)
  line.title = who + ' · ' + hour(time)
  log.append(line)
}
function render(next: View) {
  const prev = current
  current = next
  renderList()
  const id = next.thread
  find('#empty').hidden = !!id
  find('#thread').hidden = !id
  if (!id) {
    reply.value = ''
    log.replaceChildren()
    workspace.classList.remove('opened')
    notes.close()
    return
  }
  const switched = prev.thread !== id
  const last = next.events.at(-1)!
  if (!switched && prev.events.at(-1)?.id === last.id) return
  if (attempts.has(id) && next.events.some((m) => m.id === 'planner:' + attempts.get(id)?.id)) {
    put('#warning', 'Reply delivered.')
    if (reply.value.trim() === attempts.get(id)?.text) {
      reply.value = ''
      drafts.delete(id)
    }
    attempts.delete(id)
  }
  const handoff = next.events.find((m) => m.kind === 'handoff')
  if (switched) {
    reply.value = drafts.get(id) ?? ''
    put('#warning', '')
    notes.close()
    notes.scrollTop = 0
  }
  const item = next.items.find((i) => i.thread === id)!
  put('#guest', guest(item))
  put('#brief-guest', guest(item))
  find('#portrait').replaceChildren(portrait(item))
  put('#owner', handoff ? 'Seri paused' : 'With Seri')
  reply.placeholder = 'Reply to ' + guest(item) + '…'
  const follow = switched || last.sender === 'planner' || distanceFromEnd() < 72
  find('#join').hidden = !!handoff
  find('#compose').hidden = !handoff
  controls()
  const scroll = log.scrollTop
  log.replaceChildren()
  let day = ''
  for (const m of next.events) {
    const stamp = date(m.received).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
    if (day !== stamp) {
      day = stamp
      log.append(
        el(
          'div',
          'day',
          date(m.received).toDateString() === new Date().toDateString() ? 'Today' : stamp,
        ),
      )
    }
    if (m.text) message('Guest', m.text, 'guest', m.received, Boolean(m.reply))
    if (m.reply && m.sender !== 'system')
      message(
        m.sender === 'planner' ? 'You' : 'Seri',
        m.reply,
        m.sender === 'planner' ? 'you' : 'seri',
        m.received,
      )
    if (m.kind === 'handoff') log.append(el('div', 'transfer', m.label || 'Handed to planner'))
  }
  log.scrollTop = follow ? log.scrollHeight : scroll
  if (!follow) put('#latest span', 'New messages')
  checkPosition()
  put('#reason-label', handoff ? 'Handoff reason' : 'Current topic')
  put('#reason', handoff?.label || last.topic || 'Getting to know the guest')
  const plan = find('#plan')
  plan.replaceChildren()
  for (const [label, value] of [
    ['Location', next.plan?.location],
    ['Guest count', next.plan?.guests],
    ['Timing', next.plan?.date],
    ['Tentative date', next.plan?.proposedDate],
    ['Guest budget', next.plan?.budget],
  ] as const) {
    if (!value) continue
    const row = el('div', '', '')
    row.append(el('dt', '', label), el('dd', '', String(value)))
    plan.append(row)
  }
  plan.hidden = !plan.childElementCount
  const newer = handoff && next.events.slice(next.events.indexOf(handoff) + 1).some((m) => m.text)
  put(
    '#summary-label',
    newer ? 'Latest guest update' : handoff ? 'Handoff summary' : 'Latest guest message',
  )
  put('#summary', newer || !handoff ? next.latest || '' : handoff.summary || next.latest || '')
  put(
    '#next',
    last.kind === 'planner'
      ? 'Wait for the guest to respond. Seri will stay paused.'
      : last.kind === 'paused'
        ? 'Review the latest guest message and reply directly.'
        : handoff?.next ||
          'Seri is handling this conversation. Take over when the guest needs your help.',
  )
  put(
    '#started',
    date(next.events[0]!.received).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) +
      ' · ' +
      hour(next.events[0]!.received),
  )
  put('#turns', String(next.events.filter((m) => m.text).length))
}
function controls() {
  const pinned = distanceFromEnd() < 4
  reply.style.height = 'auto'
  reply.style.height = Math.min(148, Math.max(26, reply.scrollHeight)) + 'px'
  if (pinned) log.scrollTop = log.scrollHeight
  send.disabled = writing || !reply.value.trim()
  take.disabled = reply.disabled = writing
}
function lock(reason = '') {
  generation++
  syncing = false
  studio.hidden = true
  gate.hidden = login.hidden = false
  put('#error', reason)
  current = { items: [], events: [], version: '' }
  log.replaceChildren()
  list.replaceChildren()
  find('#plan').replaceChildren()
  for (const selector of ['#guest', '#summary', '#reason', '#next', '#started', '#turns'])
    put(selector, '')
  filter = 'all'
  for (const item of document.querySelectorAll('[data-filter]'))
    item.setAttribute('aria-pressed', String(item.getAttribute('data-filter') === 'all'))
  drafts.clear()
  attempts.clear()
  password.value = reply.value = search.value = ''
  password.type = 'password'
  workspace.classList.remove('opened')
  notes.close()
  document.title = 'Sales studio | Seri & Co.'
}
async function api(data: object) {
  const response = await fetch('/api/sales', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) throw response.status
  return response.json()
}
async function refresh(target?: string) {
  if (writing || (!target && syncing)) return
  const request = ++generation
  syncing = true
  try {
    const data: View = await api({
      action: 'list',
      thread: target ?? current.thread,
      version: target ? undefined : current.version,
    })
    if (request !== generation) return
    if (target && data.thread !== target) {
      workspace.classList.remove('opened')
      return
    }
    studio.hidden = false
    gate.hidden = true
    live.textContent = 'Live'
    live.classList.add('online')
    if (target) workspace.classList.add('opened')
    if (!data.unchanged) render(data)
  } catch (code) {
    if (request !== generation) return
    if (code === 401 || studio.hidden)
      lock(
        code === 401
          ? studio.hidden
            ? ''
            : 'Your session ended. Please sign in again.'
          : 'Couldn’t connect. Please try again.',
      )
    else {
      live.textContent = 'Reconnecting'
      live.classList.remove('online')
    }
  } finally {
    if (request === generation) syncing = false
  }
}
async function write(action: 'take' | 'reply') {
  const thread = current.thread
  if (writing || !thread) return
  const text = action === 'reply' ? reply.value.trim() : ''
  if (action === 'reply' && !text) return
  let attempt = attempts.get(thread)
  if (!attempt || attempt.text !== text) attempt = { id: crypto.randomUUID(), text }
  attempts.set(thread, attempt)
  writing = true
  syncing = false
  generation++
  controls()
  put('#warning', '')
  try {
    await api({ action, thread, ...attempt })
    attempts.delete(thread)
    drafts.delete(thread)
    reply.value = ''
  } catch (code) {
    if (code === 401) {
      lock('Session expired. Sign in again.')
      return
    }
    put(
      '#warning',
      code === 413
        ? 'This chat has reached the message limit.'
        : code === 404
          ? 'This conversation has expired.'
          : 'Delivery unconfirmed. Check the conversation and try again.',
    )
  } finally {
    writing = false
    controls()
  }
  await refresh()
  if (
    !studio.hidden &&
    !find('#compose').hidden &&
    (action === 'reply' || matchMedia('(pointer:fine)').matches)
  )
    reply.focus({ preventScroll: true })
}
reply.oninput = () => {
  put('#warning', '')
  if (current.thread) drafts.set(current.thread, reply.value)
  controls()
}
reply.onkeydown = (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault()
    void write('reply')
  }
}
find<HTMLFormElement>('#compose').onsubmit = (e) => {
  e.preventDefault()
  void write('reply')
}
take.onclick = () => void write('take')
search.oninput = () => {
  list.scrollTop = 0
  renderList()
}
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-filter]')) {
  button.onclick = () => {
    list.scrollTop = 0
    filter = button.dataset.filter!
    for (const item of document.querySelectorAll('[data-filter]'))
      item.setAttribute('aria-pressed', String(item === button))
    renderList()
  }
}
find('#back').onclick = () => {
  workspace.classList.remove('opened')
  list.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true })
}
find('#details').onclick = () => {
  notes.showModal()
  notes.scrollTop = 0
}
find('#dismiss').onclick = () => notes.close()
notes.onclick = (e) => {
  if (e.target === notes && e.clientX < notes.getBoundingClientRect().left) notes.close()
}
const reveal = find('#reveal')
reveal.onclick = () => {
  password.type = password.type === 'password' ? 'text' : 'password'
  reveal.setAttribute('aria-label', password.type === 'text' ? 'Hide password' : 'Show password')
}
login.onsubmit = async (e) => {
  e.preventDefault()
  signin.disabled = true
  put('#error', '')
  try {
    await api({ action: 'login', password: password.value })
    password.value = ''
    await refresh()
  } catch (code) {
    put(
      '#error',
      code === 401
        ? 'Incorrect password. Please try again.'
        : code === 429
          ? 'Too many attempts. Wait a minute and try again.'
          : code === 503
            ? 'Studio access hasn’t been set up yet.'
            : 'Couldn’t sign in. Please retry.',
    )
  } finally {
    signin.disabled = false
  }
}
find('#logout').onclick = async () => {
  try {
    await api({ action: 'logout' })
    location.replace('/sales')
  } catch (code) {
    if (code === 401) lock()
    else {
      live.textContent = 'Sign out failed. Retry'
      live.classList.remove('online')
    }
  }
}
function sync() {
  if (!document.hidden && !studio.hidden) void refresh()
}
setInterval(sync, 1500)
document.addEventListener('visibilitychange', sync)
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload()
})
api({ action: 'session' })
  .then((result) => {
    if (result.authorized) void refresh()
    else lock()
  })
  .catch(() => lock('Couldn’t reach the studio. Please retry.'))
