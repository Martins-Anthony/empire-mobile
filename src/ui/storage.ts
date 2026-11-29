import { deserialize, serialize } from '../core/state'
import type { GameState } from '../core/types'

const KEY = 'empire-mobile-save-v1'

export function saveGame(state: GameState): boolean {
  try {
    localStorage.setItem(KEY, serialize(state))
    return true
  } catch {
    return false
  }
}

export function loadGame(): GameState | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    return deserialize(raw)
  } catch {
    return null
  }
}

export function hasSave(): boolean {
  try {
    return localStorage.getItem(KEY) !== null
  } catch {
    return false
  }
}

export function clearSave(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
}
