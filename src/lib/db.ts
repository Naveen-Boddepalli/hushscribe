import type { Project } from './types'

const DB_NAME = 'hushscribe'
const STORE = 'projects'

let dbPromise: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore(STORE, { keyPath: 'id' })
      store.createIndex('updatedAt', 'updatedAt')
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return dbPromise
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode)
        const req = fn(tx.objectStore(STORE))
        tx.oncomplete = () => resolve(req.result)
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error)
      }),
  )
}

export const saveProject = (p: Project) => run('readwrite', (s) => s.put(p)).then(() => undefined)
export const getProject = (id: string) => run<Project | undefined>('readonly', (s) => s.get(id))
export const deleteProject = (id: string) => run('readwrite', (s) => s.delete(id)).then(() => undefined)

export type ProjectSummary = Pick<Project, 'id' | 'name' | 'updatedAt' | 'duration' | 'complete' | 'mediaType'>

export async function listProjects(): Promise<ProjectSummary[]> {
  const all = await run<Project[]>('readonly', (s) => s.getAll())
  return all
    .map(({ id, name, updatedAt, duration, complete, mediaType }) => ({ id, name, updatedAt, duration, complete, mediaType }))
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

/** Ask the browser not to evict our data under storage pressure. */
export function requestPersistence() {
  void navigator.storage?.persist?.()
}
