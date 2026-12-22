import { find } from './dom'
import faq from './faq.json'

type RequestEvent = { thread: string; id: string; text: string }
type Entry = {
  id: string
  text: string
  reply?: string
  sender?: 'planner' | 'system'
  received: string
}
type Conversation = { owner: 'assistant' | 'sales'; events: Entry[] }

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text: string, style = '') {
  const node = document.createElement(tag)
  node.className = style
  node.textContent = text
  return node
}
function clock(value: string) {
  const date = new Date(value.replace(' ', 'T') + 'Z')
  return date.toLocaleTimeString('en-MY', { hour: 'numeric', minute: '2-digit' })
}
const questions = ['What does planning cost?', 'Are you open on Saturdays?', 'Can I speak to a planner?']
const localQuestions = ['Berapa harga pakej kahwin?', 'Sabtu buka tak?', 'Nak cakap dengan perancang']
const threadKey = 'seri-chat-v2'
const retryKey = 'seri-pending-v2'
export function initChat() {
  for (const item of faq) {
    const row = document.createElement('details')
    row.name = 'faq'
    row.append(element('summary', item.question), element('p', item.en))
    find('#studio-faq').append(row)
  }
  const dialog = find<HTMLDialogElement>('#concierge')
  const input = find<HTMLTextAreaElement>('#message')
  const log = find('#transcript')
  const suggestions = find('#suggestions')
  const notice = find('#chat-notice')
  const chatStatus = find('#chat-status')
  const assistantLabel = chatStatus.textContent
  const reset = find<HTMLButtonElement>('#new-thread')
  const send = find<HTMLButtonElement>('#chat-form button')
  let thread = sessionStorage.getItem(threadKey) || crypto.randomUUID()
  let pending: RequestEvent | undefined =
    JSON.parse(sessionStorage.getItem(retryKey) || 'null') ?? undefined
  let state: Conversation = { owner: 'assistant', events: [] }
  let busy = false
  let loaded = !sessionStorage.getItem(threadKey)
  let bm = false

  function controls() {
    input.disabled = busy || !!pending || !loaded
    send.disabled = input.disabled || !input.value.trim()
    reset.disabled = busy
    input.style.height = 'auto'
    input.style.height = Math.min(input.scrollHeight, 100) + 'px'
  }
  function render() {
    const owned = state.owner === 'sales'
    const messages = state.events
    chatStatus.textContent = owned ? 'With our planning team' : assistantLabel
    input.placeholder = owned ? 'Message the planning team…' : bm ? 'Tulis mesej…' : 'Message Seri…'
    log.replaceChildren()
    suggestions.replaceChildren()
    const welcome = element('div', '', 'welcome')
    const photo = new Image()
    photo.alt = ''
    photo.src = '/images/gardenDetail.webp'
    welcome.append(
      photo,
      element('p', bm ? 'Hai, saya Seri.' : 'Hello, I’m Seri.'),
      element(
        'span',
        bm
          ? 'Selamat datang ke Seri & Co. Ada apa yang boleh saya bantu untuk majlis anda?'
          : 'Welcome to our studio. What would you like to know about planning your celebration?',
      ),
    )
    if (location.protocol === 'https:') {
      welcome.append(
        element(
          'span',
          bm
            ? 'Demo AI. Guna maklumat rekaan sahaja. Mesej diproses oleh OpenAI.'
            : 'AI demo. Please use fictional details. OpenAI processes messages.',
        ),
      )
    }
    log.append(welcome)
    for (const e of messages) {
      if (e.text) log.append(element('p', e.text, 'bubble lead'))
      if (e.reply) log.append(element('p', e.reply, 'bubble bot'))
      log.append(
        element(
          'time',
          (e.sender === 'planner' ? 'Planning team · ' : '') + clock(e.received),
          e.reply ? '' : 'right',
        ),
      )
    }
    if (pending && !messages.some((e) => e.id === pending?.id))
      log.append(element('p', pending.text, 'bubble lead'))
    if (busy && pending && !owned) {
      const typing = element('div', '', 'bubble bot typing')
      typing.setAttribute('aria-label', 'Seri is typing')
      typing.append(element('i', ''), element('i', ''), element('i', ''))
      log.append(typing)
    }
    if (!pending && !messages.length && !busy && loaded) {
      for (const question of bm ? localQuestions : questions) {
        const chip = element('button', question)
        chip.onclick = () => submit(question)
        suggestions.append(chip)
      }
      const language = element('button', bm ? 'English' : 'Bahasa Melayu', 'switch-language')
      language.onclick = () => {
        bm = !bm
        render()
      }
      suggestions.append(language)
    }
    controls()
    log.scrollTop = log.scrollHeight
  }
  function offerRetry(message: string) {
    const again = element('button', 'Try again')
    again.onclick = () => void request(pending)
    notice.replaceChildren(message + ' ', again)
  }
  function expireChat() {
    state = { owner: 'assistant', events: [] }
    loaded = false
    pending = undefined
    sessionStorage.removeItem(retryKey)
    sessionStorage.removeItem(threadKey)
    notice.textContent = 'This conversation has expired. Use the pencil to start a new one.'
    render()
  }
  async function request(event?: RequestEvent) {
    if (busy) return
    const refocus = document.activeElement === input
    busy = true
    notice.replaceChildren()
    if (event) {
      pending = event
      sessionStorage.setItem(threadKey, thread)
      sessionStorage.setItem(retryKey, JSON.stringify(event))
      if (input.value.trim() === event.text) input.value = ''
    }
    render()
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(event ?? { thread, read: true }),
        signal: AbortSignal.timeout(50000),
      })
      if (response.status === 410) return expireChat()
      if (!response.ok) {
        if ([409, 413, 422].includes(response.status)) {
          notice.textContent = 'This message couldn’t be sent. Please start a new conversation.'
          pending = undefined
          sessionStorage.removeItem(retryKey)
          return
        }
        if (response.status === 429) {
          offerRetry('Please wait a minute before trying again.')
          return
        }
        throw Error()
      }
      state = await response.json()
      loaded = true
      if (event || state.events.some((e) => e.id === pending?.id)) {
        pending = undefined
        sessionStorage.removeItem(retryKey)
      }
      if (pending) offerRetry('We couldn’t confirm delivery.')
    } catch {
      offerRetry(event ? 'We couldn’t confirm delivery.' : 'We couldn’t load your conversation.')
    } finally {
      busy = false
      render()
      if (refocus && dialog.open && !input.disabled) input.focus({ preventScroll: true })
    }
  }
  // Never overwrite a draft or a newer submission with an earlier poll.
  let syncing = false
  async function sync() {
    const previous = state
    const last = previous.events.at(-1)
    if (!last || !dialog.open || document.hidden || !loaded || busy || pending || syncing) return
    syncing = true
    try {
      const result = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Last-Event': last.id },
        body: JSON.stringify({ thread, read: true }),
        signal: AbortSignal.timeout(8000),
      })
      if (result.status === 410 && state === previous && !busy && !pending) return expireChat()
      if (!result.ok) throw Error()
      const next = await result.json()
      if (state !== previous || busy || pending) return
      if (notice.textContent === 'Reconnecting…') notice.textContent = ''
      if (next.unchanged) return
      const scroll = log.scrollTop
      const nearEnd = log.scrollHeight - scroll - log.clientHeight < 64
      state = next
      render()
      if (!nearEnd) log.scrollTop = scroll
    } catch {
      if (state === previous && !busy && !pending && !notice.textContent)
        notice.textContent = 'Reconnecting…'
    } finally {
      syncing = false
    }
  }
  setInterval(sync, 1500)
  document.addEventListener('visibilitychange', sync)
  function submit(text: string) {
    if (!text.trim() || busy || pending || !loaded) return
    void request({ thread, id: crypto.randomUUID(), text: text.trim() })
  }
  input.oninput = controls
  input.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault()
      submit(input.value)
    }
  }
  find<HTMLFormElement>('#chat-form').onsubmit = (e) => {
    e.preventDefault()
    submit(input.value)
  }
  reset.onclick = () => {
    thread = crypto.randomUUID()
    sessionStorage.removeItem(retryKey)
    sessionStorage.removeItem(threadKey)
    state = { owner: 'assistant', events: [] }
    loaded = true
    pending = undefined
    notice.textContent = input.value = ''
    render()
    input.focus()
  }
  find('#ask-seri').onclick = () => {
    dialog.showModal()
    if (!loaded) void request()
    else {
      render()
      void sync()
    }
    if (matchMedia('(pointer: fine)').matches && !input.disabled) input.focus({ preventScroll: true })
  }
}
