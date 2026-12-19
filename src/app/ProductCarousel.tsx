import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Check, ChevronLeft, ChevronRight, ImageOff, ShoppingCart, X } from 'lucide-react'
import type { Product } from '../lib/products'
import { openExternalLink } from '../lib/links'
import '../styles/products.css'

function domain(item: Product) {
  return new URL(item.url).hostname.replace(/^www\./, '')
}

function Source({ item }: { item: Product }) {
  const host = domain(item)
  const name = host.split('.')[0]
  const hue = [...host].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 360
  return (
    <span className="product-source" title={host}>
      <span aria-hidden style={{ backgroundColor: 'hsl(' + hue + ' 54% 37%)' }}>{name[0].toUpperCase()}</span>
      {host}
    </span>
  )
}

function Photo({ item, large = false }: { item: Product; large?: boolean }) {
  const [failed, setFailed] = useState<string[]>([])
  const [selected, setSelected] = useState(0)
  const photos = item.images.filter(src => !failed.includes(src))
  const index = selected % (photos.length || 1)
  const src = photos[index]
  return (
    <span className="product-photo">
      {src ? (
        <img key={src} src={src} alt={large ? item.title : ''} loading={large ? 'eager' : 'lazy'}
          referrerPolicy="no-referrer" onError={() => setFailed(current => [...current, src])} />
      ) : <span className="product-no-photo"><ImageOff size={25} />Фото недоступно</span>}
      {large && photos.length > 1 && (
        <span className="product-gallery">
          <button type="button" aria-label="Предыдущее фото" onClick={() => setSelected(index + photos.length - 1)}><ChevronLeft /></button>
          <span aria-live="polite">{index + 1} / {photos.length}</span>
          <button type="button" aria-label="Следующее фото" onClick={() => setSelected(index + 1)}><ChevronRight /></button>
        </span>
      )}
    </span>
  )
}

type RailProps = { items: Product[]; onSelect: (item: Product) => void }

function Rail({ items, onSelect }: RailProps) {
  const track = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ left: false, right: false })
  useEffect(() => {
    const el = track.current!
    const update = () => {
      const left = el.scrollLeft > 2
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2
      setEdges(prev => prev.left === left && prev.right === right ? prev : { left, right })
    }
    const observer = new ResizeObserver(update)
    observer.observe(el)
    el.addEventListener('scroll', update)
    update()
    return () => {
      observer.disconnect()
      el.removeEventListener('scroll', update)
    }
  }, [items.length])

  function move(direction: number) {
    const el = track.current!
    const step = el.children[1].getBoundingClientRect().left - el.children[0].getBoundingClientRect().left
    el.scrollBy({ left: step * direction })
  }
  return (
    <div className="product-rail" role="region" aria-label="Товары">
      <div ref={track} className="product-track" data-left={edges.left} data-right={edges.right}>
        {items.map(item => (
          <button type="button" key={item.url} className="product-card" onClick={() => onSelect(item)} aria-haspopup="dialog">
            <Photo item={item} />
            <span className="product-blurb">
              <strong title={item.title}>{item.title}</strong>
              <span>{item.price}{item.summary && ' · ' + item.summary}</span>
              <Source item={item} />
            </span>
          </button>
        ))}
      </div>
      {edges.left && <button className="product-step prev" type="button" aria-label="Назад по подборке" onClick={() => move(-1)}><ChevronLeft /></button>}
      {edges.right && <button className="product-step next" type="button" aria-label="Вперёд по подборке" onClick={() => move(1)}><ChevronRight /></button>}
    </div>
  )
}

function ListingLink({ item, primary = false }: { item: Product; primary?: boolean }) {
  return (
    <a className={primary ? 'product-primary' : 'product-seller'} href={item.url}
      target="_blank" rel="noopener noreferrer" title={item.url} onClick={event => openExternalLink(event, item.url)}>
      {primary ? 'Купить сейчас' : item.seller || domain(item)} <ArrowUpRight size={16} />
    </a>
  )
}

export function ProductCarousel({ items }: { items: Product[] }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const back = useRef<HTMLButtonElement>(null)
  const [item, setItem] = useState<Product>()
  const [cart, setCart] = useState<string[]>([])
  const [inCart, setInCart] = useState(false)
  const picked = items.filter(product => cart.includes(product.url))
  const added = item && cart.includes(item.url)
  const related = items.filter(product => product.url !== item?.url)

  function select(product: Product) {
    setItem(product)
    setInCart(false)
    if (!dialog.current?.open) dialog.current?.showModal()
  }

  useEffect(() => {
    if (!item) return
    scroll.current?.scrollTo(0, 0)
    back.current?.focus({ preventScroll: true })
  }, [item, inCart])

  return (
    <div className="product-attachment">
      <Rail items={items} onSelect={select} />
      <dialog ref={dialog} className="product-dialog" aria-label={inCart ? 'Корзина подборки' : item?.title}
        onClose={() => setItem(undefined)}
        onClick={event => { if (event.target === dialog.current) dialog.current.close() }}>
        {item && <>
          <header className="product-top">
            <button type="button" ref={back} aria-label="Назад" onClick={() => inCart ? setInCart(false) : dialog.current?.close()}><ChevronLeft /></button>
            {picked.length > 0 && !inCart && <button type="button" onClick={() => setInCart(true)}><ShoppingCart size={17} /> Корзина · {picked.length}</button>}
            <button type="button" aria-label="Закрыть" onClick={() => dialog.current?.close()}><X size={20} /></button>
          </header>
          <div className="product-scroll" ref={scroll}>
            {inCart ? (
              <section className="product-related">
                <h2>Корзина подборки</h2>
                <p>Выбранные товары хранятся в этой подборке до перезагрузки. Покупка оформляется на сайте продавца.</p>
                <Rail items={picked} onSelect={select} />
              </section>
            ) : <>
              <div className="product-main">
                <Photo key={item.url} item={item} large />
                <div className="product-info">
                  <strong>{item.brand || domain(item)}</strong>
                  <h2>{item.title}</h2>
                  {item.summary && <p>{item.summary}</p>}
                  <div className="product-price">{item.price}</div>
                  <div className="product-actions">
                    <button type="button" aria-pressed={added} onClick={() =>
                      setCart(added ? cart.filter(url => url !== item.url) : [...cart, item.url])}>
                      {added ? <><Check size={17} /> В корзине</> : 'Добавить в корзину'}
                    </button>
                    <ListingLink item={item} primary />
                  </div>
                  <div className="product-line"><span>{item.seller ? 'Продавец' : 'Сайт'}</span><ListingLink item={item} /></div>
                  {item.description && <><h3>Описание</h3><p>{item.description}</p></>}
                  {item.details.length > 0 && <>
                    <h3>Подробности</h3>
                    <dl>{item.details.map(([label, value], i) => (
                      <div className="product-line" key={i}><dt>{label}</dt><dd>{value}</dd></div>
                    ))}</dl>
                  </>}
                </div>
              </div>
              {related.length > 0 && (
                <section className="product-related">
                  <h3>Похожие товары</h3>
                  {item.brand && related.every(other => other.brand === item.brand) && <p>Ещё от {item.brand}</p>}
                  <Rail key={item.url} items={related} onSelect={select} />
                </section>
              )}
            </>}
          </div>
        </>}
      </dialog>
    </div>
  )
}
