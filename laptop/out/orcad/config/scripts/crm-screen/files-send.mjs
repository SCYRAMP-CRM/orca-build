import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { Refusal } from './files-crm.mjs'

// How a copy's bytes go to the browser: the whole file, or the part a Range request asks for (a resume, or the system
// downloader's own request on a phone).

/** One `bytes=a-b`, `a-` or `-n` range; anything else (several ranges, other units) is ignored and the whole file is sent. */
export function parseRange(value) {
  const match = /^bytes=(\d{0,15})-(\d{0,15})$/.exec(String(value ?? '').trim())
  if (!match || (match[1] === '' && match[2] === '')) {
    return null
  }
  return {
    header: `bytes=${match[1]}-${match[2]}`,
    start: match[1] === '' ? null : Number(match[1]),
    end: match[2] === '' ? null : Number(match[2])
  }
}

/** Passes `count` bytes after skipping `skip`, then ends. */
function slice(skip, count) {
  let seen = 0
  let sent = 0
  return new Transform({
    transform(chunk, _encoding, done) {
      let part = chunk
      if (seen < skip) {
        const drop = Math.min(skip - seen, part.length)
        seen += drop
        part = part.subarray(drop)
      }
      const room = Math.max(0, count - sent)
      if (part.length > room) {
        part = part.subarray(0, room)
      }
      sent += part.length
      // What is left after the asked-for bytes is read and dropped (this path is only for storage that ignored the range).
      done(null, part)
    }
  })
}

// The copy's bytes to the browser. A range (a resume, or the system downloader's own request) is answered with 206 and the
// exact bytes asked for, whether or not the storage understood the range itself.
export async function sendCopy(res, upstream, base, range, signal) {
  const head = {
    'Content-Type': 'application/octet-stream',
    ...base,
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Accept-Ranges': 'bytes'
  }
  const plain = !upstream.headers.get('content-encoding')
  const lengthHeader = upstream.headers.get('content-length')
  const length = lengthHeader === null ? Number.NaN : Number(lengthHeader)
  const known = plain && Number.isSafeInteger(length) && length >= 0
  const body = Readable.fromWeb(upstream.body)
  if (upstream.status === 206) {
    // The storage did the range. Its Content-Range total says how big the whole file is.
    const contentRange = upstream.headers.get('content-range')
    if (contentRange && /^bytes \d+-\d+\/(\d+|\*)$/.test(contentRange)) {
      res.writeHead(206, {
        ...head,
        'Content-Range': contentRange,
        ...(known ? { 'Content-Length': String(length) } : {})
      })
      await pipeline(body, res, { signal })
      return
    }
    body.destroy()
    throw new Refusal(
      502,
      'storage_page',
      'The storage answered a part of the file in a way that cannot be used.'
    )
  }
  if (!range || !known) {
    res.writeHead(200, { ...head, ...(known ? { 'Content-Length': String(length) } : {}) })
    await pipeline(body, res, { signal })
    return
  }
  // The storage sent the whole file for a range request: cut it here.
  const start = range.start ?? Math.max(0, length - (range.end ?? 0))
  const last = range.start === null ? length - 1 : Math.min(range.end ?? length - 1, length - 1)
  if (start >= length || last < start) {
    body.destroy()
    res.writeHead(416, { ...head, 'Content-Range': `bytes */${length}`, 'Content-Length': '0' })
    res.end()
    return
  }
  res.writeHead(206, {
    ...head,
    'Content-Range': `bytes ${start}-${last}/${length}`,
    'Content-Length': String(last - start + 1)
  })
  await pipeline(body, slice(start, last - start + 1), res, { signal })
}
