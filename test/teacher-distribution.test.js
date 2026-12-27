import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, posix } from 'node:path'
import { fileURLToPath } from 'node:url'
import { apply } from '../index.js'
import { registry } from '../modules/registry.js'
import { stubContext, tempDirs } from './helpers.mjs'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const read = file => readFileSync(join(root, file), 'utf8')
const pkg = JSON.parse(read('package.json'))

// Check the repository's explicit file and source-tree conventions without
// invoking git or npm. Run this same test inside a clean unpacked tarball too.
function shipped(file, pattern = file) {
  assert.ok(pkg.files.includes(pattern), 'Missing package.json files entry: ' + pattern)
  assert.ok(statSync(join(root, file)).isFile(), 'Missing distribution file: ' + file)
}

test('Teacher bundles include the client sources, module entry points and original skills', t => {
  for (const file of [pkg.exports['.'], pkg.exports['./client'], pkg.dsh.bundle.patch, pkg.icon]) {
    shipped(posix.normalize(file))
  }
  for (const locale of ['en', 'zh']) shipped('locale/' + locale + '.json', 'locale/*.json')
  for (const file of ['vendor/mermaid.min.js', 'vendor/mermaid.LICENSE', 'tools/build_client.mjs',
    'tools/vendor_mermaid.mjs', 'tools/measure_context.mjs', 'screenshots.json']) shipped(file)
  shipped('modules/registry.js', 'modules/**/*.js')
  shipped('shared/host/storage.js', 'shared/host/*.js')
  const bundle = read('client.js')
  const sources = readdirSync(join(root, 'client/src')).filter(name => name.endsWith('.js'))
  for (const name of new Set([...sources, ...registry.flatMap(module => module.files)])) {
    const file = 'client/src/' + name
    shipped(file, 'client/src/*.js')
    assert.ok(bundle.includes(read(file).trimEnd()), file + ' must reach the generated client')
  }

  const dirs = tempDirs()
  t.after(dirs.cleanup)
  const { ctx, skills } = stubContext()
  apply(ctx, { dataRoot: dirs.userDir })
  const skillFiles = { 'dsh-quiz': 'skill.md', 'dsh-teacher': 'teacher-skill.md' }
  assert.deepEqual(skills.map(skill => skill.name).sort(), Object.keys(skillFiles).sort())
  for (const { name, content } of skills) {
    shipped(skillFiles[name])
    assert.equal(content, read(skillFiles[name]), name + ' must use the complete packaged instructions')
  }
})

test('local README, guide links and screenshot assets resolve in the distribution', () => {
  const guides = new Set(['README.md', 'README.en.md', 'docs/teacher-operations.md',
    ...pkg.files.filter(file => file.startsWith('docs/') && file.endsWith('.md'))])
  const screenshots = new Set(JSON.parse(read('screenshots.json')))
  for (const file of guides) {
    shipped(file)
    for (const [, link] of read(file).matchAll(/(?:\]\(|<img\b[^>]*?\bsrc=["'])([^)\s"'?#]+)/gi)) {
      if (/^(?:[a-z]+:|\/\/)/i.test(link)) continue
      const target = posix.join(posix.dirname(file), decodeURIComponent(link))
      assert.ok(!target.startsWith('../'), file + ' links outside the package')
      if (target.startsWith('docs/screenshots/') && target.endsWith('.png')) screenshots.add(target)
      else shipped(target)
    }
  }
  for (const image of screenshots) {
    assert.match(image, /^docs\/screenshots\/[^/]+\.png$/)
    shipped(image, 'docs/screenshots/*.png')
  }
})
