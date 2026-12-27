import { readFileSync, readdirSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { execFileSync } from 'node:child_process'

const base = 'https://joker1796.github.io/ryadom/'
const revision = process.env.GITHUB_SHA || execFileSync('git', ['rev-parse', 'HEAD'], {encoding: 'utf8'}).trim()

// Check the public deployment itself, including fonts and all illustrations.
async function verify(path) {
  let expected = readFileSync('dist/' + (path || 'index.html'))
  if (path === 'sw.js') {
    expected = Buffer.from(expected.toString().replace(/^const VERSION = .*/m, "const VERSION = 'ryadom-" + revision + "'"))
  }
  for (let attempt = 0; ; attempt++) {
    const url = new URL(path, base)
    if (attempt) url.searchParams.set('release', revision + '-' + attempt)
    try {
      const response = await fetch(url, {redirect: 'error', signal: AbortSignal.timeout(15000)})
      if (!response.ok) throw Error('HTTP ' + response.status)
      const actual = Buffer.from(await response.arrayBuffer())
      if (!expected.equals(actual)) throw Error('Response does not match release')
      console.log(response.status, path || '/', actual.length, response.headers.get('content-type'))
      return
    } catch (error) {
      if (attempt === 4) throw Error(url + ' ' + error.message, {cause:error})
      console.warn('Retrying', url.href, error.message)
      await delay(5000)
    }
  }
}
await verify('sw.js')
await verify('')
const queue = readdirSync('dist', {recursive:true, withFileTypes:true})
  .filter(entry => entry.isFile() && entry.name !== 'sw.js')
  .map(entry => (entry.parentPath + '/' + entry.name).replace(/^dist\//, ''))
const count = queue.length + 2
await Promise.all(Array.from({length:4},async()=>{
  while (queue.length) await verify(queue.shift())
}))
console.log('Verified', count, 'published URLs for', revision)
