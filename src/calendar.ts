import type { Picker } from './pickers'

// Use UTC for date-only arithmetic. The earliest selectable day is set in Kuala Lumpur time.
const makeDate = (year: number, month: number, day = 1) => new Date(Date.UTC(year, month, day))
const iso = (date: Date) => date.toISOString().slice(0, 10)
const format = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options }).format
const label = format({ day: 'numeric', month: 'short', year: 'numeric' })
const full = format({ dateStyle: 'full' })
const heading = format({ month: 'long', year: 'numeric' })
const monthName = format({ month: 'short' })

function button(title: string) {
  const b = document.createElement('button')
  b.type = 'button'
  b.textContent = title
  return b
}

export function attachCalendar(
  input: HTMLInputElement,
  { trigger, panel, text, select, icon, dismiss }: Picker,
) {
  trigger.prepend(icon('calendar-icon'))
  const head = document.createElement('div')
  head.className = 'calendar-heading'
  const prev = button(''),
    next = button(''),
    title = button('')
  prev.append(icon('chevron'))
  next.append(icon('chevron'))
  title.setAttribute('aria-live', 'polite')
  head.append(prev, title, next)
  const dates = document.createElement('div')
  const footer = document.createElement('div')
  footer.className = 'calendar-actions'
  const clear = button('Clear date'),
    today = button('Today'),
    cancel = button('Cancel')
  footer.append(clear, today, cancel)
  panel.append(head, dates, footer)
  let cursor: Date, minimum: Date
  let months = false
  const year = () => cursor.getUTCFullYear()
  const month = () => cursor.getUTCMonth()

  function move(target: Date, focus = true) {
    if (target.getUTCFullYear() > 9999) return
    cursor = target < minimum ? minimum : target
    render(focus)
  }
  function shift(n: number, focus = true) {
    const start = makeDate(year(), month() + n)
    const length = makeDate(year(), month() + n + 1, 0).getUTCDate()
    start.setUTCDate(Math.min(cursor.getUTCDate(), length))
    move(start, focus)
  }
  prev.onclick = () => shift(months ? -12 : -1, false)
  next.onclick = () => shift(months ? 12 : 1, false)
  title.onclick = () => {
    months = !months
    render(true)
  }
  clear.onclick = () => select('')
  today.onclick = () => select(input.min)
  cancel.onclick = dismiss

  function render(focus: boolean) {
    const start = makeDate(year(), month())
    title.replaceChildren(months ? String(year()) : heading(start), icon('chevron'))
    title.setAttribute(
      'aria-label',
      months ? 'Show days in ' + heading(start) : 'Choose month and year, ' + heading(start),
    )
    title.setAttribute('aria-expanded', String(months))
    prev.setAttribute('aria-label', months ? 'Previous year' : 'Previous month')
    next.setAttribute('aria-label', months ? 'Next year' : 'Next month')
    prev.disabled = months ? year() === minimum.getUTCFullYear() : makeDate(year(), month(), 0) < minimum
    next.disabled = year() === 9999 && (months || month() === 11)
    dates.className = months ? 'month-grid' : 'day-grid'
    dates.replaceChildren()
    if (!months) {
      for (const weekday of ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']) {
        const span = document.createElement('span')
        span.textContent = weekday
        span.setAttribute('aria-hidden', 'true')
        dates.append(span)
      }
    }
    const offset = (start.getUTCDay() + 6) % 7
    // Keep six complete weeks so changing months never moves the navigation.
    const count = months ? 12 : 42
    for (let i = 0; i < count; i++) {
      const date = months ? makeDate(year(), i) : makeDate(year(), month(), i + 1 - offset)
      const key = iso(date)
      const b = button(months ? monthName(date) : String(date.getUTCDate()))
      b.setAttribute('aria-label', months ? heading(date) : full(date))
      if (!months && date.getUTCMonth() !== month()) b.className = 'adjacent'
      b.disabled = months
        ? makeDate(year(), i + 1, 0) < minimum
        : date < minimum || date.getUTCFullYear() > 9999
      b.tabIndex = (months ? i === month() : key === iso(cursor)) ? 0 : -1
      b.setAttribute(
        'aria-pressed',
        String(months ? input.value.startsWith(key.slice(0, 7)) : input.value === key),
      )
      if (!months && key === input.min) b.setAttribute('aria-current', 'date')
      b.onclick = () => {
        if (!months) {
          select(key)
          return
        }
        months = false
        move(date)
      }
      dates.append(b)
    }
    if (
      focus ||
      (document.activeElement === prev && prev.disabled) ||
      (document.activeElement === next && next.disabled)
    ) {
      dates.querySelector<HTMLButtonElement>('[tabindex="0"]')?.focus({ preventScroll: true })
    }
  }
  dates.onkeydown = (e) => {
    const step = months ? 3 : 7
    const deltas: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowDown: step,
      ArrowUp: -step,
    }
    const delta = deltas[e.key]
    if (delta !== undefined) {
      e.preventDefault()
      if (months) shift(delta)
      else move(makeDate(year(), month(), cursor.getUTCDate() + delta))
    } else if (e.key === 'PageDown' || e.key === 'PageUp') {
      e.preventDefault()
      shift((e.key === 'PageDown' ? 1 : -1) * (months || e.shiftKey ? 12 : 1))
    }
  }
  return {
    open() {
      minimum = new Date(input.min + 'T00:00:00Z')
      months = false
      clear.disabled = !input.value
      move(input.valueAsDate ?? minimum)
    },
    refresh() {
      text.textContent = input.valueAsDate ? label(input.valueAsDate) : 'Select date'
      trigger.classList.toggle('empty', !input.value)
    },
  }
}
