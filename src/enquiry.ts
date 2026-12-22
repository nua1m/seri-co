import studio from './studio.json'
import { find, tilt } from './dom'
import { setupPickers } from './pickers'

export function initEnquiry() {
  const dialog = find<HTMLDialogElement>('#enquiry')
  const form = find<HTMLFormElement>('#brief')
  const first = find<HTMLFieldSetElement>('#occasion')
  const second = find<HTMLFieldSetElement>('#contact')
  const event = find<HTMLSelectElement>('[name=event]')
  const inspiration = find<HTMLSelectElement>('[name=inspiration]')
  const name = find<HTMLInputElement>('[name=name]')
  const date = find<HTMLInputElement>('[name=date]')
  const city = find<HTMLInputElement>('[name=city]')
  const submit = find<HTMLButtonElement>('[type=submit]', form)
  const back = find<HTMLButtonElement>('#back')
  const status = find('#problem')
  const preview = find('#preview')
  const success = find('#success')
  const title = find('#form-title')
  const day = new Intl.DateTimeFormat('en-MY', { dateStyle: 'long', timeZone: 'UTC' })
  let key = crypto.randomUUID()
  let busy = false

  for (const type of studio.events) event.add(new Option(type, type))
  inspiration.add(new Option('Open to ideas', ''))
  for (const work of studio.collections) inspiration.add(new Option(work.title, work.id))
  const pickers = setupPickers(event, inspiration, date)
  tilt(preview, find('.paper'))
  const sync = () => {
    pickers.refresh()
    preview.dataset.mood = inspiration.value
    find('#paper-event').textContent = event.value === 'Wedding' ? 'Our wedding' : event.value
    find('#paper-name').textContent = name.value.trim().slice(0, 32)
    find('#paper-place').textContent = city.value.trim().slice(0, 36) || 'Malaysia'
    find('#paper-date').textContent = date.valueAsDate
      ? day.format(date.valueAsDate)
      : 'Date to be decided'
  }
  form.addEventListener('input', () => {
    sync()
    key = crypto.randomUUID()
    status.textContent = ''
  })
  function step(contact: boolean) {
    first.hidden = contact
    second.hidden = second.disabled = !contact
    title.textContent = contact ? 'Your details' : 'Your celebration'
    status.textContent = ''
    dialog.scrollTop = 0
    if (dialog.open) (contact ? name : pickers.first).focus()
  }
  function open(type = '', mood = '') {
    if (!form.hidden) {
      if (type) event.value = type
      if (mood) inspiration.value = mood
      date.min = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date())
      step(false)
      sync()
    }
    dialog.showModal()
  }
  document
    .querySelectorAll<HTMLElement>('[data-plan]')
    .forEach((b) => (b.onclick = () => open(b.dataset.plan)))
  function advance() {
    if (form.reportValidity()) step(true)
  }
  find('#continue').onclick = advance
  back.onclick = () => step(false)
  dialog.oncancel = (e) => {
    if (busy) e.preventDefault()
  }
  dialog.addEventListener('close', () => {
    pickers.close()
    if (!success.hidden) {
      success.hidden = true
      form.hidden = false
      form.reset()
      key = crypto.randomUUID()
    }
  })
  form.onsubmit = async (e) => {
    e.preventDefault()
    if (busy) return
    if (second.hidden) {
      advance()
      return
    }
    const body = JSON.stringify({ id: key, ...Object.fromEntries(new FormData(form)) })
    busy = true
    dialog.setAttribute('aria-busy', 'true')
    status.textContent = 'Saving…'
    submit.disabled = back.disabled = second.disabled = true
    try {
      const res = await fetch('/api/enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        signal: AbortSignal.timeout(9000),
      })
      if (res.status === 422) {
        step(false)
        status.textContent = 'Please check your date, guest count and contact details.'
        return
      }
      if (res.status === 429) {
        status.textContent = 'Too many requests. Please wait a minute and try again.'
        return
      }
      if (!res.ok) throw Error()
      const receipt: unknown = await res.json()
      if (
        typeof receipt !== 'object' ||
        !receipt ||
        !('reference' in receipt) ||
        typeof receipt.reference !== 'string'
      )
        throw Error()
      title.textContent = 'Enquiry saved'
      form.hidden = true
      success.hidden = false
      find('#reference').textContent = 'Reference ' + receipt.reference
      if (dialog.open) find('button', success).focus()
    } catch {
      status.textContent = 'Could not confirm the save. Check the local server and try again.'
    } finally {
      submit.disabled = back.disabled = false
      second.disabled = second.hidden
      busy = false
      dialog.removeAttribute('aria-busy')
      if (status.textContent === 'Saving…') status.textContent = ''
    }
  }
  return open
}
