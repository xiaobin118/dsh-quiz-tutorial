/**
 * @module mermaid
 * Lazy, offline Mermaid 11 rendering for deck prose.
 *
 * The host serves one pinned UMD build at `/dsh-quiz/mermaid.min.js`; this
 * module injects it only when a deck actually contains a ```mermaid fence,
 * initializes it with `securityLevel: 'strict'`, and renders to an SVG string.
 * The React component never trusts the returned markup blindly: `isSafeMermaidSvg`
 * rejects scripts, active embeds, event handlers, javascript: URLs and remote
 * CSS imports before the SVG reaches `dangerouslySetInnerHTML`.
 *
 * Provides: mermaidAssetUrl, isDarkTheme, isSafeMermaidSvg, MermaidDiagram.
 * Requires: h, React hooks (factory prologue).
 */

const MERMAID_URL = '/dsh-quiz/mermaid.min.js'
const MERMAID_SCRIPT_ID = 'dsh-quiz-mermaid-runtime'
const MERMAID_RENDER_TIMEOUT_MS = 20000
const MERMAID_UNSAFE_TAG = /<(?:script|iframe|object|embed|link|meta|base|form|input|textarea|select|button|audio|video|source|track|img|image)\b/i
const MERMAID_EVENT_ATTRIBUTE = /\son[a-z]+\s*=/i
const MERMAID_REMOTE_CSS = /(?:@import\s|url\(\s*['"]?https?:)/i
const MERMAID_JAVASCRIPT_URL = /javascript\s*:/i
const MERMAID_REMOTE_ATTRIBUTE = /(?:src|xlink:href|href)\s*=\s*["']\s*(?:https?:)?\/\//i

let mermaidPromise = null
let mermaidInstance = null
let mermaidConfigured = false
let mermaidRenderSequence = 0
let mermaidRenderQueue = Promise.resolve()

/** Same-origin path of the pinned runtime served by the Host half. */
function mermaidAssetUrl() {
  const base = typeof APP_BASE === 'string' ? APP_BASE : ''
  return `${base}${MERMAID_URL}`
}

/**
 * Follow DSH's dark theme first, then the explicit `data-theme` marker, then
 * the OS preference.  `doc` is injectable so the helper stays testable.
 */
function isDarkTheme(doc) {
  try {
    const target = doc ?? (typeof document === 'undefined' ? undefined : document)
    if (target === undefined) return false
    if (target.body && typeof target.body.hasAttribute === 'function'
      && target.body.hasAttribute('data-ds-dark-theme')) return true
    const root = target.documentElement
    const theme = root && typeof root.getAttribute === 'function' ? root.getAttribute('data-theme') : null
    if (theme === 'dark') return true
    if (theme === 'light') return false
    if (typeof matchMedia === 'function') return matchMedia('(prefers-color-scheme: dark)').matches
  } catch {
    /* fall through */
  }
  return false
}

/**
 * Mermaid already sanitizes under `securityLevel: 'strict'`; this gate blocks
 * the classes of markup that must never appear even if that setting regresses.
 */
function isSafeMermaidSvg(svg) {
  if (typeof svg !== 'string') return false
  const text = svg.trim()
  if (!/^<svg[\s>]/i.test(text)) return false
  if (MERMAID_UNSAFE_TAG.test(text)) return false
  if (MERMAID_EVENT_ATTRIBUTE.test(text)) return false
  if (MERMAID_REMOTE_CSS.test(text)) return false
  if (MERMAID_REMOTE_ATTRIBUTE.test(text)) return false
  if (MERMAID_JAVASCRIPT_URL.test(text)) return false
  return true
}

/** One lazy initialization per page; failures are retryable. */
function configureMermaid(api) {
  if (mermaidConfigured) return
  api.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: isDarkTheme() ? 'dark' : 'default',
    fontFamily: 'var(--font-sans, sans-serif)',
    flowchart: { htmlLabels: true, useMaxWidth: true },
    maxTextSize: 50000,
    maxEdges: 2000,
  })
  mermaidConfigured = true
}

function loadMermaid() {
  if (mermaidInstance !== null) return Promise.resolve(mermaidInstance)
  if (mermaidPromise !== null) return mermaidPromise

  mermaidPromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || typeof document === 'undefined' || document.head == null) {
      reject(new Error('Mermaid is only available in the browser.'))
      return
    }

    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      reject(new Error('Mermaid runtime timed out.'))
    }, MERMAID_RENDER_TIMEOUT_MS)

    const finish = () => {
      if (settled) return
      const api = window.mermaid
      if (api === undefined || api === null || typeof api.render !== 'function') {
        settled = true
        clearTimeout(timer)
        reject(new Error('Mermaid runtime loaded without a render function.'))
        return
      }
      settled = true
      clearTimeout(timer)
      configureMermaid(api)
      mermaidInstance = api
      resolve(api)
    }

    const fail = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try {
        const failed = document.getElementById(MERMAID_SCRIPT_ID)
        if (failed !== null) failed.remove()
      } catch {
        /* best-effort cleanup */
      }
      reject(new Error('Mermaid runtime could not be loaded.'))
    }

    const ready = window.mermaid
    if (ready !== undefined && ready !== null && typeof ready.render === 'function') {
      finish()
      return
    }

    const existing = document.getElementById(MERMAID_SCRIPT_ID)
    if (existing !== null) {
      existing.addEventListener('load', finish, { once: true })
      existing.addEventListener('error', fail, { once: true })
      return
    }

    const script = document.createElement('script')
    script.id = MERMAID_SCRIPT_ID
    script.src = mermaidAssetUrl()
    script.async = true
    script.addEventListener('load', finish, { once: true })
    script.addEventListener('error', fail, { once: true })
    document.head.appendChild(script)
  })

  mermaidPromise = mermaidPromise.catch((error) => {
    mermaidPromise = null
    throw error
  })
  return mermaidPromise
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Mermaid render timed out.')), ms)
    promise.then((value) => {
      clearTimeout(timer)
      resolve(value)
    }, (error) => {
      clearTimeout(timer)
      reject(error)
    })
  })
}

/** Serialize renders: Mermaid's measuring DOM is not concurrency-safe. */
function renderMermaid(code) {
  const task = mermaidRenderQueue.then(() => renderMermaidNow(code))
  mermaidRenderQueue = task.catch(() => {})
  return task
}

/** Render one fence to a checked SVG string; throws for empty/unsafe output. */
async function renderMermaidNow(code) {
  const source = String(code ?? '').trim()
  if (source === '') throw new Error('Empty Mermaid diagram.')
  const api = await loadMermaid()
  const id = `dsh-quiz-mermaid-${mermaidRenderSequence += 1}`
  let result
  try {
    result = await withTimeout(api.render(id, source), MERMAID_RENDER_TIMEOUT_MS)
  } finally {
    // Mermaid v11 may leave its measuring element behind on failure.
    try {
      const temporary = document.getElementById(`d${id}`)
      if (temporary !== null && temporary.parentNode !== null) temporary.parentNode.removeChild(temporary)
    } catch {
      /* cleanup is best-effort */
    }
  }
  const svg = typeof result === 'string' ? result : result?.svg
  if (!isSafeMermaidSvg(svg)) throw new Error('Mermaid returned markup that failed the safety check.')
  return svg
}

/** Inline diagram block with loading and source-preserving error states. */
function MermaidDiagram({ code, t }) {
  const [state, setState] = useState({ status: 'loading', svg: '', error: '' })
  const label = typeof t === 'function' ? t('mermaid.diagram') : 'Mermaid diagram'

  useEffect(() => {
    let active = true
    setState({ status: 'loading', svg: '', error: '' })
    renderMermaid(code).then((svg) => {
      if (active) setState({ status: 'ready', svg, error: '' })
    }).catch((error) => {
      if (active) {
        setState({
          status: 'error',
          svg: '',
          error: error instanceof Error ? error.message : String(error),
        })
      }
    })
    return () => { active = false }
  }, [code])

  if (state.status === 'ready') {
    return h('div', { className: 'dshq-mermaid', role: 'img', 'aria-label': label },
      h('div', {
        className: 'dshq-mermaid-svg',
        dangerouslySetInnerHTML: { __html: state.svg },
      }))
  }

  if (state.status === 'error') {
    return h('div', {
      className: 'dshq-mermaid is-error',
      role: 'group',
      'aria-label': typeof t === 'function' ? t('mermaid.failed') : 'Mermaid render failed',
    },
    h('div', { className: 'dshq-mermaid-error-title' },
      typeof t === 'function' ? t('mermaid.failed') : 'Mermaid render failed'),
    h('div', { className: 'dshq-mermaid-error-detail' }, state.error),
    h('pre', { className: 'dshq-mermaid-error-code' }, h('code', null, String(code ?? ''))))
  }

  return h('div', { className: 'dshq-mermaid is-loading', role: 'img', 'aria-label': label },
    h('span', { className: 'dshq-mermaid-loading' },
      typeof t === 'function' ? t('mermaid.loading') : 'Rendering diagram…'))
}
