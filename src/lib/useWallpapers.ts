import { useEffect, useState } from 'react'

export interface WallpaperEffects {
  blur: number
  dim: number
  saturation: number
  fit: 'cover' | 'contain'
}

export interface Wallpaper {
  id: string
  name: string
  image: Blob
  effects: WallpaperEffects
  createdAt: number
}

export const DEFAULT_WALLPAPER_EFFECTS: WallpaperEffects = {
  blur: 0,
  dim: 20,
  saturation: 100,
  fit: 'cover',
}

function openLibrary() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('hermes-wallpapers', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('wallpapers', { keyPath: 'id' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function libraryRequest<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  const database = await openLibrary()
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction('wallpapers', mode)
      const request = run(transaction.objectStore('wallpapers'))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onabort = () => reject(request.error ?? transaction.error)
    })
  } finally {
    database.close()
  }
}

function newestFirst(left: Wallpaper, right: Wallpaper) {
  return right.createdAt - left.createdAt
}

export function useWallpapers() {
  const [items, setItems] = useState<Wallpaper[]>([])
  const [loading, setLoading] = useState(() => '__TAURI_INTERNALS__' in window)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!('__TAURI_INTERNALS__' in window)) return
    let active = true
    void libraryRequest<Wallpaper[]>('readonly', (store) => store.getAll())
      .then((saved) => {
        if (active) setItems(saved.sort(newestFirst))
      })
      .catch(() => {
        if (active) setError('Couldn’t load your saved wallpapers.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  async function save(item: Wallpaper) {
    await libraryRequest('readwrite', (store) => store.put(item))
    setItems((current) => [item, ...current.filter(({ id }) => id !== item.id)].sort(newestFirst))
  }

  async function remove(id: string) {
    await libraryRequest('readwrite', (store) => store.delete(id))
    setItems((current) => current.filter((item) => item.id !== id))
  }

  return { items, loading, error, save, remove }
}
