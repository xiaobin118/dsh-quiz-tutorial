/**
 * @module base
 * Runtime addresses and storage keys.  `APP_BASE` is derived from this script's
 * own URL so the routes work under any deployment mount; nothing else in the
 * client depends on the page.
 *
 * Provides: APP_BASE, ENDPOINT, DELETE_ENDPOINT, NS, PANEL_ID, STORAGE_KEY,
 * FOLDER_STORAGE_KEY, HISTORY_KEY, HISTORY_BACKUP_KEY, HISTORY_MAX_ATTEMPTS,
 * HISTORY_MAX_BYTES.
 */

const APP_BASE = (() => {
  try {
    const src = document.currentScript && document.currentScript.src
    if (typeof src === 'string' && src !== '') {
      const url = new URL(src, window.location.href)
      const match = /^(.*)\/plugins\/dsh-quiz-tutorial\/client\.js$/.exec(url.pathname)
      if (match) return match[1]
    }
  } catch {
    /* fall through to root deployment */
  }
  return ''
})()

const ENDPOINT = `${APP_BASE}/dsh-quiz/decks`
const DELETE_ENDPOINT = `${APP_BASE}/dsh-quiz/decks/delete`
const NS = 'dsh-quiz'
const PANEL_ID = 'quiz'
const STORAGE_KEY = 'dsh-quiz:state:v1'
const FOLDER_STORAGE_KEY = 'dsh-quiz:folders:v1'
// v1.2 learning history is an independent, append-only store.  Keep it out of
// STORAGE_KEY so progress writes and history failures cannot corrupt each other.
const HISTORY_KEY = 'dsh-quiz:history:v1'
const HISTORY_BACKUP_KEY = 'dsh-quiz:history:v1:backup'
const HISTORY_MAX_ATTEMPTS = 2000
const HISTORY_MAX_BYTES = 512 * 1024
