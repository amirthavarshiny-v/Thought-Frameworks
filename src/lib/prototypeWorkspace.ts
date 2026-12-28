export type PrototypeWorkspaceScreen = {
  name: string
  purpose?: string
  type?: string
}

export type PrototypeWorkspaceImage = {
  screen_index: number
  screen_name: string
  data_url: string
}

export type PrototypeWorkspaceSnapshot = {
  source: 'generator'
  prototype_id?: string | null
  project_name: string
  summary?: string
  plan: {
    project_name: string
    summary?: string
    screens: PrototypeWorkspaceScreen[]
  }
  requirement_text?: string
  images: PrototypeWorkspaceImage[]
  updated_at: string
}

let currentSnapshot: PrototypeWorkspaceSnapshot | null = null
const listeners = new Set<(value: PrototypeWorkspaceSnapshot | null) => void>()

export function publishCurrentPrototype(
  value: PrototypeWorkspaceSnapshot | null,
): void {
  currentSnapshot = value
  listeners.forEach((listener) => listener(currentSnapshot))
}

export function getCurrentPrototype(): PrototypeWorkspaceSnapshot | null {
  return currentSnapshot
}

export function subscribeToCurrentPrototype(
  listener: (value: PrototypeWorkspaceSnapshot | null) => void,
): () => void {
  listeners.add(listener)
  listener(currentSnapshot)
  return () => { listeners.delete(listener) }
}
