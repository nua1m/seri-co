import studio from './studio.json'
import { find, reduced, tilt } from './dom'

type Celebration = (typeof studio.collections)[number]
type Plan = (event: string, inspiration: string) => void
const works = studio.collections
const imagePath = (file: string) => '/images/' + file + '.webp'

export function initPortfolio(plan: Plan) {
  const dialog = find<HTMLDialogElement>('#story')
  const image = find<HTMLImageElement>('.story-image')
  const show = (work: Celebration) => {
    image.src = imagePath(work.photo)
    image.alt = work.alt
    find('#story-title').textContent = work.title
    find('#story-place').textContent = work.names + ' · ' + work.location
    find('#story-text').textContent = work.description
    find('#palette').textContent = work.palette
    find('#inspire').onclick = () => {
      dialog.close()
      plan(work.event, work.id)
    }
    dialog.showModal()
    dialog.scrollTop = 0
  }
  const container = find('#collection')
  for (const work of works) {
    const card = document.createElement('button')
    const figure = document.createElement('figure')
    const photo = new Image()
    const location = document.createElement('small')
    const name = document.createElement('b')
    card.className = 'project'
    card.dataset.event = work.event
    card.setAttribute('aria-haspopup', 'dialog')
    photo.loading = 'lazy'
    photo.src = imagePath(work.detail)
    photo.alt = work.detailAlt
    location.textContent = work.location
    name.textContent = work.names
    figure.append(photo)
    card.append(figure, location, name)
    card.onclick = () => show(work)
    tilt(card, figure)
    container.append(card)
  }
  const filters = document.querySelectorAll<HTMLButtonElement>('[data-filter]')
  filters.forEach(
    (btn) =>
      (btn.onclick = () => {
        filters.forEach((filter) => filter.setAttribute('aria-pressed', String(filter === btn)))
        const filter = btn.dataset.filter
        container.dataset.filter = filter
        container.querySelectorAll<HTMLElement>('.project').forEach((card) => {
          card.hidden = filter !== 'all' && card.dataset.event !== filter
          if (!card.hidden && !reduced.matches)
            card.animate(
              [
                { opacity: 0, translate: '0 8px' },
                { opacity: 1, translate: '0 0' },
              ],
              { duration: 400 },
            )
        })
      }),
  )
  initHero(show)
}

function initHero(show: (work: Celebration) => void) {
  const hero = find('.hero')
  const layer = find('.scenery')
  const label = find<HTMLButtonElement>('#feature')
  const progress = find('.progress span')
  let index = 0
  const count = (n: number) => String(n).padStart(2, '0')
  find('#total').textContent = count(works.length)
  progress.style.width = 100 / works.length + '%'
  const images = works.map((item, i) => {
    const photo = i === 0 ? find<HTMLImageElement>('img', layer) : new Image()
    if (i !== 0) {
      photo.alt = ''
      photo.className = 'scene-image'
      photo.fetchPriority = 'low'
      photo.src = imagePath(item.photo)
      layer.append(photo)
    }
    return photo
  })
  function change(direction: number) {
    index = (index + direction + works.length) % works.length
    const work = works[index]!
    hero.dataset.index = String(index)
    images.forEach((photo, i) => photo.classList.toggle('active', index === i))
    find('#couple').textContent = work.names
    find('#place').textContent = work.location
    find('#current').textContent = count(index + 1)
    progress.style.transform = 'translateX(' + index * 100 + '%)'
    find<HTMLImageElement>('.teaser img').src = imagePath(work.detail)
    label.setAttribute('aria-label', 'View ' + work.names + ' in ' + work.location)
  }
  change(0)
  label.onclick = () => show(works[index]!)
  hero
    .querySelectorAll<HTMLElement>('[data-move]')
    .forEach((btn) => (btn.onclick = () => change(Number(btn.dataset.move))))
  hero.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      change(e.key === 'ArrowLeft' ? -1 : 1)
    }
  })
  let touch: Touch | undefined
  hero.addEventListener(
    'touchstart',
    (e) => {
      touch = e.touches[0]
    },
    { passive: true },
  )
  hero.addEventListener(
    'touchend',
    (e) => {
      const end = e.changedTouches[0]
      if (!touch || !end) return
      const dx = end.clientX - touch.clientX
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(end.clientY - touch.clientY) * 1.6)
        change(dx > 0 ? -1 : 1)
      touch = undefined
    },
    { passive: true },
  )
  const petals = find('.petals')
  for (let i = 0; i < 11; i++) {
    const petal = document.createElement('span')
    petal.className = 'petal'
    const set = (k: string, v: string) => petal.style.setProperty('--' + k, v)
    set('x', ((i * 37 + 9) % 100) + '%')
    set('size', 4 + (i % 4) * 3 + 'px')
    set('blur', i % 4 === 3 ? '2px' : '.65px')
    set('time', 18 + (i % 6) * 2 + 's')
    set('delay', -((i * 11) % 25) + 's')
    petals.append(petal)
  }
  hero.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || reduced.matches) return
    layer.style.setProperty('--dx', (0.5 - e.clientX / window.innerWidth) * 13 + 'px')
    layer.style.setProperty('--dy', (0.5 - e.clientY / window.innerHeight) * 9 + 'px')
  })
  new IntersectionObserver(([entry]) => {
    if (entry) petals.classList.toggle('paused', !entry.isIntersecting)
  }).observe(hero)
}
