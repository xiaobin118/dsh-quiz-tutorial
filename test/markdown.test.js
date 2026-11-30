/**
 * Markdown authoring contract: fenced code (especially ```mermaid) is opaque
 * to the legacy math normalizer, while prose outside a fence still gets the
 * LaTeX/Unicode compatibility pass.  Pipe tables must keep their structure.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))

function loadMath() {
  const source = readFileSync(join(ROOT, 'client', 'src', 'math.js'), 'utf8')
    + '\n;globalThis.__mathTest = { toLatexMarkdown, normalizeDeckMarkdown };'
  const context = vm.createContext({})
  vm.runInContext(source, context, { filename: 'math.js' })
  return context.__mathTest
}

const math = loadMath()

test('mermaid fences are opaque to the math normalizer', () => {
  const input = [
    '题面：',
    '```mermaid',
    'flowchart TD',
    '  A[输入 x_1] --> B{2x} --> C[输出]',
    '```',
    '然后计算 2×3。',
  ].join('\n')
  const output = math.normalizeDeckMarkdown(input)
  assert.match(output, /A\[输入 x_1\] --> B\{2x\} --> C\[输出\]/)
  assert.doesNotMatch(output, /A\[输入 \$/)
  assert.match(output, /然后计算 \$2\\times3\$/)
})

test('tilde fences are opaque too', () => {
  const input = '前文\n~~~mermaid\ngraph LR\n A --> B\n~~~\n后文 2×3'
  const output = math.normalizeDeckMarkdown(input)
  assert.match(output, /graph LR\n A --> B/)
  assert.match(output, /后文 \$2\\times3\$/)
})

test('unclosed fences are preserved instead of mangled', () => {
  const input = '```mermaid\nflowchart TD\n A[输入 x_1] --> B'
  assert.equal(math.normalizeDeckMarkdown(input), input)
})

test('pipe tables keep their structure and cells still normalize math', () => {
  const input = '| 步骤 | 值 |\n|---|---|\n| 1 | 2×3 |'
  const output = math.normalizeDeckMarkdown(input)
  assert.match(output, /^\| 步骤 \| 值 \|$/m)
  assert.match(output, /^\|---\|---\|$/m)
  assert.match(output, /\$2\\times3\$/)
})

test('remote media is neutralized outside fences but not inside them', () => {
  const input = '看 ![图](https://example.com/a.png) 和 [链接](https://example.com)\n```mermaid\nflowchart TD\n A[保留 ![x](y)] --> B\n```'
  const output = math.normalizeDeckMarkdown(input)
  assert.match(output, /看 图 和 链接/)
  assert.match(output, /A\[保留 !\[x\]\(y\)\]/)
})
