export function find<T extends Element = HTMLElement>(
  selector: string,
  parent: ParentNode = document,
): T {
  const element = parent.querySelector<T>(selector)
  if (!element) throw new Error('Missing element ' + selector)
  return element
}
export const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')

export function initNavigation() {
  const header = find('#header')
  const links = document.querySelectorAll<HTMLAnchorElement>('.primary a')
  const sections = Array.from(links, (link) => find(link.hash))
  const markPosition = () => {
    header.classList.toggle('scrolled', window.scrollY > 64)
    const active = sections.findLastIndex((section) => section.getBoundingClientRect().top < 160)
    links.forEach((link, i) =>
      i === active
        ? link.setAttribute('aria-current', 'location')
        : link.removeAttribute('aria-current'),
    )
  }
  markPosition()
  window.addEventListener('scroll', markPosition, { passive: true })
  const menu = find<HTMLDialogElement>('#menu')
  find('.hamburger').onclick = () => menu.showModal()
  menu.addEventListener('click', (e) => {
    if (e.target instanceof HTMLAnchorElement) menu.close()
  })
  document.querySelectorAll<HTMLDialogElement>('dialog').forEach((dialog) => {
    dialog.addEventListener('click', (e) => {
      if (dialog.getAttribute('aria-busy') === 'true') return
      if (e.target instanceof Element && e.target.closest('[data-close]')) dialog.close()
      if (e.target === dialog) {
        const r = dialog.getBoundingClientRect()
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
          dialog.close()
      }
    })
  })
}
export function tilt(frame: HTMLElement, paper: HTMLElement) {
  frame.addEventListener('pointermove', (event) => {
    if (reduced.matches || event.pointerType !== 'mouse') return
    const bounds = frame.getBoundingClientRect()
    const x = (event.clientX - bounds.left) / bounds.width - 0.5
    const y = (event.clientY - bounds.top) / bounds.height - 0.5
    paper.style.setProperty('--rx', -y * 14 + 'deg')
    paper.style.setProperty('--ry', x * 17 + 'deg')
  })
  frame.addEventListener('pointerleave', () => {
    paper.style.removeProperty('--rx')
    paper.style.removeProperty('--ry')
  })
}
