import studio from './studio.json'
import { attachCalendar } from './calendar'

type Field = HTMLSelectElement | HTMLInputElement

function icon(name: string) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  const use = document.createElementNS(ns, 'use')
  svg.setAttribute('aria-hidden', 'true')
  svg.classList.add('icon')
  use.setAttribute('href', '#' + name)
  svg.append(use)
  return svg
}

function createPicker(field: Field) {
  const calendar = field.name === 'date'
  const trigger = document.createElement('button')
  const panel = document.createElement('div')
  const text = document.createElement('span')
  const label = field.parentElement!.querySelector('label')!
  trigger.id = field.name + '-trigger'
  label.id = field.name + '-label'
  text.id = field.name + '-value'
  trigger.type = 'button'
  trigger.className = 'picker-trigger'
  trigger.setAttribute('aria-labelledby', label.id + ' ' + text.id)
  panel.id = field.name + '-picker'
  panel.className = 'picker-panel ' + (calendar ? 'date-panel' : 'choice-panel')
  panel.popover = 'auto'
  trigger.popoverTargetElement = panel
  const role = calendar ? 'dialog' : 'listbox'
  panel.setAttribute('role', role)
  panel.setAttribute('aria-labelledby', label.id)
  trigger.setAttribute('aria-haspopup', role)
  trigger.setAttribute('aria-controls', panel.id)
  trigger.setAttribute('aria-expanded', 'false')
  trigger.append(text, icon('chevron'))
  field.hidden = true
  field.after(trigger, panel)

  function position() {
    if (!panel.matches(':popover-open')) return
    const bounds = trigger.getBoundingClientRect()
    const margin = 12
    if (!calendar) panel.style.width = bounds.width + 'px'
    const w = panel.offsetWidth,
      h = panel.offsetHeight
    const fit = (n: number, max: number) => Math.max(margin, Math.min(n, max - margin))
    const form = field.closest('.form-area')!.getBoundingClientRect()
    const x = calendar ? form.left + (form.width - w) / 2 : bounds.left
    const below = bounds.bottom + 7
    const above = bounds.top - 7 - h
    const y = calendar
      ? (innerHeight - h) / 2
      : below + h + margin <= innerHeight || above < margin
        ? below
        : above
    panel.style.left = fit(x, innerWidth - w) + 'px'
    panel.style.top = fit(y, innerHeight - h) + 'px'
  }
  const close = () => {
    if (panel.matches(':popover-open')) panel.hidePopover()
  }
  const dismiss = () => {
    close()
    trigger.focus({ preventScroll: true })
  }
  function select(value: string) {
    field.value = value
    field.dispatchEvent(new Event('input', { bubbles: true }))
    field.dispatchEvent(new Event('change', { bubbles: true }))
    dismiss()
  }
  const picker = { trigger, panel, text, icon, select, dismiss }
  const attach =
    field instanceof HTMLSelectElement ? attachChoices(field, picker) : attachCalendar(field, picker)
  panel.addEventListener('beforetoggle', (e) => {
    const open = e.newState === 'open'
    trigger.setAttribute('aria-expanded', String(open))
    if (open)
      requestAnimationFrame(() => {
        if (!panel.matches(':popover-open')) return
        attach.open()
        position()
      })
  })
  trigger.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!panel.matches(':popover-open')) trigger.click()
    }
  })
  panel.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      dismiss()
    }
  })
  document.addEventListener('focusin', (e) => {
    if (e.target !== trigger && !panel.contains(e.target as Node)) close()
  })
  window.addEventListener('resize', position)
  field.closest('dialog')!.addEventListener('scroll', position, { passive: true })
  return { trigger, refresh: attach.refresh, close }
}

export type Picker = {
  trigger: HTMLButtonElement
  panel: HTMLDivElement
  text: HTMLSpanElement
  icon: typeof icon
  select: (value: string) => void
  dismiss: () => void
}

function attachChoices(field: HTMLSelectElement, { panel, trigger, text, select }: Picker) {
  const eventIcons: Record<string, string> = {
    Wedding: 'rings',
    'Private celebration': 'sparkle',
    'Corporate event': 'office',
  }
  const options = Array.from(field.options)
  function badge(value: string) {
    const work = studio.collections.find((item) => item.id === value)
    if (!work) return icon(eventIcons[value] ?? 'flower')
    const image = new Image()
    image.alt = ''
    image.src = '/images/' + work.detail + '.webp'
    return image
  }
  const rows = options.map((option, index) => {
    const row = document.createElement('button')
    row.type = 'button'
    row.setAttribute('role', 'option')
    row.tabIndex = -1
    row.append(badge(option.value), option.text, icon('tick'))
    row.onclick = () => select(option.value)
    row.onkeydown = (e) => {
      let target: number | undefined
      if (e.key === 'ArrowDown') target = Math.min(index + 1, options.length - 1)
      else if (e.key === 'ArrowUp') target = Math.max(0, index - 1)
      else if (e.key === 'Home') target = 0
      else if (e.key === 'End') target = options.length - 1
      else if (e.key.length === 1 && e.key.trim() && !e.ctrlKey && !e.altKey && !e.metaKey) {
        target = options.findIndex((o) => o.text.toLowerCase().startsWith(e.key.toLowerCase()))
      }
      if (target !== undefined) {
        e.preventDefault()
        rows[target]?.focus()
      }
    }
    panel.append(row)
    return row
  })
  function refresh() {
    if (text.textContent === options[field.selectedIndex]?.text) return
    text.textContent = options[field.selectedIndex]?.text ?? ''
    trigger.replaceChildren(badge(field.value), text, icon('chevron'))
    rows.forEach((row, i) => row.setAttribute('aria-selected', String(i === field.selectedIndex)))
  }
  return {
    refresh,
    open() {
      refresh()
      rows[field.selectedIndex]?.focus({ preventScroll: true })
    },
  }
}

export function setupPickers(
  event: HTMLSelectElement,
  inspiration: HTMLSelectElement,
  date: HTMLInputElement,
) {
  if (!('showPopover' in HTMLElement.prototype)) {
    for (const field of [event, inspiration, date]) field.id = field.name + '-trigger'
    return { first: event, refresh() {}, close() {} }
  }
  const first = createPicker(event)
  const controls = [first, createPicker(inspiration), createPicker(date)]
  return {
    first: first.trigger,
    refresh: () => controls.forEach((p) => p.refresh()),
    close: () => controls.forEach((p) => p.close()),
  }
}
