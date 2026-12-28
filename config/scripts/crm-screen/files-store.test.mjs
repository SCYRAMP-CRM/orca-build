import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { test } from 'vitest'
import { createStore } from './files-store.mjs'

test('Only Drive and Backblaze B2 addresses are opened here; anything else is left to the CRM', () => {
  const store = createStore()
  const id = 'A'.repeat(33)
  for (const address of [
    `https://drive.google.com/file/d/${id}/view`,
    `https://drive.google.com/file/d/${id}/view?usp=sharing`,
    `https://drive.google.com/open?id=${id}`,
    `https://drive.google.com/uc?id=${id}&export=download`,
    'https://s3.us-west-004.backblazeb2.com/some-bucket/2026/12/28/a~1.txt',
    'https://some-bucket.s3.us-west-004.backblazeb2.com/2026/12/28/a~1.txt',
    'https://f004.backblazeb2.com/file/some-bucket/a.txt'
  ]) {
    assert.equal(store.holds(address), true, address)
  }
  assert.equal(store.kindOf(`https://drive.google.com/file/d/${id}/view`), 'drive')
  assert.equal(store.kindOf('https://s3.us-west-004.backblazeb2.com/b/k'), 'b2')
  for (const address of [
    '',
    'not a url',
    'http://s3.us-west-004.backblazeb2.com/b/k',
    'https://s3.us-west-004.backblazeb2.com.evil.test/b/k',
    'https://evil.test/s3.us-west-004.backblazeb2.com/b/k',
    'https://user:pw@s3.us-west-004.backblazeb2.com/b/k',
    'https://s3.us-west-004.backblazeb2.com:8443/b/k',
    'https://backblazeb2.com/b/k',
    'https://169.254.169.254/latest/meta-data',
    'http://127.0.0.1:16789/x',
    `https://drive.google.com.evil.test/file/d/${id}/view`,
    'https://drive.google.com/file/d/short/view',
    'file:///etc/passwd'
  ]) {
    assert.equal(store.holds(address), false, address)
  }
})

test('A copy is streamed from its storage; a redirect to another host, and a web page for a file, are refused', async () => {
  const hits = []
  const server = createServer((req, res) => {
    hits.push(req.url)
    if (req.url === '/b/ok.bin') {
      res.writeHead(200, { 'content-type': 'application/octet-stream' }).end('bytes')
    } else if (req.url === '/b/away') {
      res.writeHead(302, { location: 'http://127.0.0.1:1/secret' }).end()
    } else if (req.url === '/b/page.bin') {
      res.writeHead(200, { 'content-type': 'text/html' }).end('<html>scan</html>')
    } else if (req.url === '/b/missing') {
      res.writeHead(404).end()
    } else {
      res.writeHead(500).end()
    }
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const origin = `http://127.0.0.1:${server.address().port}`
  try {
    const store = createStore({ b2TestOrigin: origin })
    const ok = await store.open(`${origin}/b/ok.bin`)
    assert.equal(await ok.text(), 'bytes')
    await assert.rejects(store.open(`${origin}/b/away`), (e) => e.status === 404)
    await assert.rejects(store.open(`${origin}/b/missing`), (e) => e.status === 404)
    await assert.rejects(store.open('https://evil.test/x'), (e) => e.status === 404)
    // The page check is for Drive only (B2 serves exactly what was stored).
    assert.equal(await (await store.open(`${origin}/b/page.bin`)).text(), '<html>scan</html>')
    assert.ok(!hits.includes('/secret'))
  } finally {
    server.close()
  }
})
