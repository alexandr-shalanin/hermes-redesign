// Safari keeps the layout viewport behind the keyboard.
export function trackViewport() {
  const root = document.documentElement
  root.classList.add('web-shell')
  const viewport = window.visualViewport
  if (!viewport) return
  const update = () => {
    if (viewport.scale !== 1) return // leave pinch zoom to the browser
    root.style.setProperty('--visible-height', viewport.height + 'px')
    root.style.setProperty('--visible-top', viewport.offsetTop + 'px')
  }
  update()
  viewport.addEventListener('resize', update)
  viewport.addEventListener('scroll', update)
  window.addEventListener('pageshow', update)
  if (import.meta.hot) import.meta.hot.dispose(() => {
    viewport.removeEventListener('resize', update)
    viewport.removeEventListener('scroll', update)
    window.removeEventListener('pageshow', update)
  })
}
