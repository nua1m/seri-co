import './styles/sales.css'
import { find } from './dom'

type Item = { thread: string; kind: string; received: string; preview: string; label?: string }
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
type View = { items: Item[]; events: Message[]; thread?: string; version: string; unchanged?: boolean }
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
const notes = find('#notes'),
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
function guest(id: string) {
  return 'Guest ' + id.slice(0, 5).toUpperCase()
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
  put('#total', String(items.length))
  put('#count', String(waiting))
  const focused = document.activeElement
  const selected =
    focused instanceof HTMLElement && list.contains(focused) ? focused.dataset.thread : null
  list.replaceChildren()
  for (const item of items) {
    const status = category(item)
    if (filter !== 'all' && status !== filter) continue
    if (![guest(item.thread), item.preview, item.label].join(' ').toLowerCase().includes(query)) continue
    const row = document.createElement('button')
    row.className = 'row ' + status
    row.dataset.thread = item.thread
    row.setAttribute('aria-pressed', String(item.thread === current.thread))
    const top = el('span', 'row-top', '')
    top.append(el('strong', '', guest(item.thread)), el('time', '', hour(item.received)))
    const bottom = el('span', 'row-bottom', '')
    bottom.append(el('span', 'badge', labels[status]))
    if (item.label) bottom.append(el('span', 'excerpt', item.label))
    row.append(top, el('span', 'excerpt', (status === 'replied' ? 'You · ' : '') + item.preview), bottom)
    row.onclick = () => {
      if (writing) return
      if (item.thread === current.thread) {
        workspace.classList.add('opened')
        log.scrollTop = log.scrollHeight
      } else void refresh(item.thread)
    }
    list.append(row)
    if (selected === item.thread) row.focus({ preventScroll: true })
  }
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
function message(who: string, text: string, role: string, time: string) {
  const line = el('div', 'line ' + role, '')
  line.append(el('small', '', who + '  ·  ' + hour(time)), el('p', '', text))
  log.append(line)
}
function render(next: View) {
  const prev = current
  current = next
  renderList()
  const id = next.thread
  find('#empty').hidden = !!id
  find('#thread').hidden = notes.hidden = !id
  if (!id) {
    reply.value = ''
    log.replaceChildren()
    workspace.classList.remove('opened', 'show-notes')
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
    workspace.classList.remove('show-notes')
    notes.scrollTop = 0
  }
  put('#guest', guest(id))
  put('#owner', handoff ? 'Planning team · Seri paused' : 'Seri · AI assistant')
  find('#join').hidden = !!handoff
  find('#compose').hidden = !handoff
  const follow = switched || log.scrollHeight - log.scrollTop - log.clientHeight < 80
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
      log.append(el('div', 'day', stamp))
    }
    if (m.text) message('Guest', m.text, 'guest', m.received)
    if (m.reply && m.sender !== 'system')
      message(
        m.sender === 'planner' ? 'You' : 'Seri · AI',
        m.reply,
        m.sender === 'planner' ? 'you' : 'seri',
        m.received,
      )
    if (m.kind === 'handoff') log.append(el('div', 'transfer', m.label + ' · Seri paused'))
  }
  log.scrollTop = follow ? log.scrollHeight : scroll
  put('#reason-label', handoff ? 'Handoff reason' : 'Current topic')
  put('#reason', handoff?.label || last.topic || 'Getting to know the guest')
  put('#summary', handoff?.summary || last.context || last.text)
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
  controls()
}
function controls() {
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
  for (const selector of ['#guest', '#summary', '#reason', '#next', '#started', '#turns'])
    put(selector, '')
  filter = 'all'
  for (const item of document.querySelectorAll('[data-filter]'))
    item.setAttribute('aria-pressed', String(item.getAttribute('data-filter') === 'all'))
  drafts.clear()
  attempts.clear()
  password.value = reply.value = search.value = ''
  password.type = 'password'
  workspace.classList.remove('opened', 'show-notes')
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
  if (!studio.hidden && !find('#compose').hidden) reply.focus()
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
search.oninput = renderList
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-filter]')) {
  button.onclick = () => {
    filter = button.dataset.filter!
    for (const item of document.querySelectorAll('[data-filter]'))
      item.setAttribute('aria-pressed', String(item === button))
    renderList()
  }
}
find('#back').onclick = () => workspace.classList.remove('opened', 'show-notes')
find('#details').onclick = () => {
  workspace.classList.add('show-notes')
  find('#dismiss').focus()
}
find('#dismiss').onclick = () => {
  workspace.classList.remove('show-notes')
  find('#details').focus()
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && workspace.classList.contains('show-notes')) find('#dismiss').click()
})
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
