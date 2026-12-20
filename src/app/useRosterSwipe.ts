import { useEffect, useRef } from 'react'

export function useRosterSwipe(enabled: boolean, back: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = ref.current
    const shell = node?.closest<HTMLElement>('.agents-shell')
    if (!enabled || !node || !shell) return
    let start: { x: number; y: number; time: number } | null = null
    let dragging = false
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    function reset() {
      start = null
      dragging = false
      shell?.removeAttribute('data-swiping')
      shell?.style.removeProperty('--swipe-x')
    }
    function begin(e: TouchEvent) {
      reset()
      if (e.touches.length !== 1 || !window.getSelection()?.isCollapsed) return
      const target = e.target as HTMLElement
      if (target.closest('button,a,input,textarea,video,audio,pre,table,[contenteditable=true]')) return
      for (let el: HTMLElement | null = target; el && el !== node; el = el.parentElement) {
        if (el.scrollWidth > el.clientWidth && /auto|scroll/.test(getComputedStyle(el).overflowX)) return
      }
      const touch = e.touches[0]
      start = { x: touch.clientX, y: touch.clientY, time: e.timeStamp }
    }
    function move(e: TouchEvent) {
      if (!start || !shell) return
      if (e.touches.length !== 1 || !e.cancelable) return reset()
      const dx = e.touches[0].clientX - start.x
      const dy = Math.abs(e.touches[0].clientY - start.y)
      if (!dragging) {
        if (Math.max(Math.abs(dx), dy) < 9) return
        if (dx < dy * 1.5 || dx <= 0) return reset()
        dragging = true
      }
      e.preventDefault()
      if (reduced.matches) return
      shell.dataset.swiping = 'true'
      shell.style.setProperty('--swipe-x', Math.max(0, dx) + 'px')
    }
    function end(e: TouchEvent) {
      if (start && dragging && node) {
        const dx = e.changedTouches[0].clientX - start.x
        const elapsed = Math.max(1, e.timeStamp - start.time)
        if (dx > Math.min(140, node.clientWidth * .32) || (dx > 52 && dx / elapsed > .55)) back()
      }
      reset()
    }
    node.addEventListener('touchstart', begin, {passive:true})
    node.addEventListener('touchmove', move, {passive:false})
    node.addEventListener('touchcancel', reset)
    node.addEventListener('touchend', end)
    return () => {
      reset()
      node.removeEventListener('touchstart', begin)
      node.removeEventListener('touchmove', move)
      node.removeEventListener('touchcancel', reset)
      node.removeEventListener('touchend', end)
    }
  }, [enabled, back])
  return ref
}
