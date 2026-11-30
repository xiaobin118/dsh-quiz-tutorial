/**
 * Mermaid client helpers: safety gate for the SVG string and the fixed
 * same-origin asset URL.  The React component itself is exercised through the
 * bundle test; these pure helpers stay testable in Node.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))

function loadMermaid() {
  const source = readFileSync(join(ROOT, 'client', 'src', 'mermaid.js'), 'utf8')
    + '\n;globalThis.__mermaidTest = { isSafeMermaidSvg, isDarkTheme, mermaidAssetUrl };'
  const context = vm.createContext({})
  vm.runInContext(source, context, { filename: 'mermaid.js' })
  return context.__mermaidTest
}

const mermaid = loadMermaid()

test('the runtime is served from one fixed same-origin path', () => {
  assert.equal(mermaid.mermaidAssetUrl(), '/dsh-quiz/mermaid.min.js')
})

test('a normal mermaid SVG passes the safety gate', () => {
  assert.equal(mermaid.isSafeMermaidSvg('<svg xmlns="http://www.w3.org/2000/svg"><g><text>输入</text></g></svg>'), true)
  assert.equal(mermaid.isSafeMermaidSvg('<svg><foreignObject><div>输入</div></foreignObject></svg>'), true)
})

test('script, event handlers and javascript URLs are rejected', () => {
  for (const svg of [
    '<svg><script>alert(1)</script></svg>',
    '<svg onload="alert(1)"></svg>',
    '<svg><a href="javascript:alert(1)"></a></svg>',
    '<svg><foreignObject><div onclick="x()"></div></foreignObject></svg>',
    '<svg><foreignObject><iframe src="https://example.com"></iframe></foreignObject></svg>',
    '<svg><image href="https://example.com/x.png"></image></svg>',
    '<svg><a xlink:href="https://example.com">x</a></svg>',
    '<svg><style>@import url("https://example.com/x.css")</style></svg>',
    '<div>not svg</div>',
    '',
  ]) {
    assert.equal(mermaid.isSafeMermaidSvg(svg), false, svg)
  }
})

test('dark theme follows the DSH body attribute first', () => {
  const dark = { body: { hasAttribute: (name) => name === 'data-ds-dark-theme' }, documentElement: { getAttribute: () => null } }
  const light = { body: { hasAttribute: () => false }, documentElement: { getAttribute: () => 'light' } }
  assert.equal(mermaid.isDarkTheme(dark), true)
  assert.equal(mermaid.isDarkTheme(light), false)
})
