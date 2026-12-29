// One prebuilt Windows release: an explicit input list, a manifest with a hash per file, and one gzip stream of the file bytes.
// Why not zip or tar: unpacking writes only the paths the manifest names, so an archive cannot put anything else on disk.
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync } from 'node:fs'
import { lstat, mkdir, open, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createGunzip, createGzip } from 'node:zlib'

// Everything a release may contain. Anything not listed here (build caches, sources, node_modules of the checkout) never ships.
export const RELEASE_INPUTS = [
  { path: 'out/web', must: ['web-index.html'] },
  { path: 'out/mobile-web' },
  { path: 'out/orcad', must: ['orcad-server.js', '.runtime-node'] },
  { path: 'out/runtimes' },
  { path: 'out/orcad-prebuilds', must: ['manifest.json'] },
  // Carried so the next compile on top of a downloaded release needs no download or C++ tools.
  { path: 'out/.orcad-watchers', optional: true },
  { path: '.build/windows-cli-launcher', optional: true },
  { path: '.build/windows-process-tree', optional: true },
  { path: '.build/windows-registry', optional: true },
  { path: '.build/windows-security', optional: true },
  { path: 'out/engram', optional: true },
  // Owner requirement (item 3): once the source has the Orca MCP server, Build must receive its folder.
  {
    path: 'out/mcp',
    optional: true,
    requiredWhenSource: 'src/cli/mcp/orca-control',
    must: ['orca-control-server.js', 'orca-control-tools.json', 'README.md']
  },
  // The folders exist in every release that has the knowledge tree and then must be carried whole (minus tests).
  ...['src/knowledge-engine', 'src/knowledge-worker'].map((path) => ({
    path,
    optional: true,
    requiredWhenSource: `${path}/main.ts`,
    must: ['main.ts', 'package.json'],
    keep: knowledgeSourceFile
  })),
  // The engine starts as plain program text and asks for @orca/process-host (item 360): in a release folder that name is a link
  // to the workspace package, so the package is carried as the real folder it points to (program text of the package only).
  {
    path: 'node_modules/@orca/process-host',
    followRoot: true,
    enter: (folder) => folder === 'dist',
    optional: true,
    requiredWhenSource: 'src/knowledge-engine/main.ts',
    must: ['package.json', 'dist/run-process.js'],
    keep: processHostRuntimeFile
  },
  { path: 'orca-build-release.json', file: true }
]

// Knowledge tree (items 360, 363): the server starts these two folders as source with node, so a downloaded release must carry
// them. Only program text goes in: `.ts` files and package.json, never tests, test helpers, test folders or data of any kind.
export function knowledgeSourceFile(rel) {
  const parts = rel.split('/')
  const name = parts[parts.length - 1]
  if (parts.some((part) => part === 'test' || part === 'tests')) {
    return false
  }
  if (name === 'package.json') {
    return true
  }
  return name.endsWith('.ts') && !/\.test\.ts$|-test-tree\.ts$|\.d\.ts$/.test(name)
}

// `package.json` and the compiled `dist/*.js` only: no sources, maps, declarations or tests.
export function processHostRuntimeFile(rel) {
  return rel === 'package.json' || (/^dist\/[^/]+\.js$/.test(rel))
}

const COMMIT = /^[a-f0-9]{40}$/
const SHA256 = /^[a-f0-9]{64}$/

export const manifestName = (commit) => `orca-build-${commit}.json`
export const releaseTag = (commit) => `build-${commit.slice(0, 8)}`
export const readJson = async (path) =>
  JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, ''))

export async function sha256File(path) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) {
    hash.update(chunk)
  }
  return hash.digest('hex')
}

// Same value update-build.ps1 computes (Get-WebTreeHash): ordinal path order, "<sha>  <path>\n" lines.
export function webTreeHash(files) {
  const web = files
    .filter((file) => file.path.startsWith('out/web/'))
    .map((file) => ({ rel: file.path.slice('out/web/'.length), sha256: file.sha256 }))
    .sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0))
  const listing = web.map((file) => `${file.sha256}  ${file.rel}\n`).join('')
  return { sha256: createHash('sha256').update(listing, 'utf8').digest('hex'), count: web.length }
}

async function walk(root, rel, into, input, base = rel) {
  const path = join(root, rel)
  const info = await lstat(path)
  // Only the top of an input may be a link (and only where the input says so); nothing inside it may be one.
  if (info.isSymbolicLink() && !(input.followRoot === true && rel === base)) {
    throw new Error(`Release inputs cannot contain links: ${rel}`)
  }
  const inside = rel.slice(base.length + 1)
  if (info.isFile()) {
    if (!input.keep || input.keep(inside)) {
      into.push({ path: rel, source: path })
    }
    return
  }
  // A folder the input does not want is not walked at all (a package's own node_modules can be huge).
  if (rel !== base && input.enter && !input.enter(inside)) {
    return
  }
  for (const name of (await readdir(path)).sort()) {
    await walk(root, `${rel}/${name}`, into, input, base)
  }
}

export async function collectInputs(releaseDir) {
  const files = []
  const required = []
  for (const input of RELEASE_INPUTS) {
    const needed =
      !input.optional ||
      (input.requiredWhenSource && existsSync(join(releaseDir, input.requiredWhenSource)))
    const before = files.length
    if (existsSync(join(releaseDir, input.path))) {
      await walk(releaseDir, input.path, files, input)
    }
    if (needed) {
      if (files.length === before) {
        throw new Error(`Release input is missing or empty: ${input.path}`)
      }
      required.push(input.path)
      for (const name of input.must ?? []) {
        if (!files.some((file) => file.path === `${input.path}/${name}`)) {
          throw new Error(`Release input is missing ${input.path}/${name}`)
        }
      }
    }
  }
  return { files, required }
}

export async function packRelease({ releaseDir, outDir }) {
  const release = await readJson(join(releaseDir, 'RELEASE.json'))
  if (!COMMIT.test(release.commit) || release.backend?.status !== 'built') {
    throw new Error('Only a finished release with a built server can be packed')
  }
  const { files, required } = await collectInputs(releaseDir)
  await mkdir(outDir, { recursive: true })
  const archiveName = `orca-build-${release.commit}.pack.gz`
  const archive = join(outDir, archiveName)

  async function* bytes() {
    for (const file of files) {
      const hash = createHash('sha256')
      file.size = 0
      for await (const chunk of createReadStream(file.source)) {
        hash.update(chunk)
        file.size += chunk.length
        yield chunk
      }
      file.sha256 = hash.digest('hex')
    }
  }
  await pipeline(
    Readable.from(bytes(), { objectMode: false }),
    createGzip({ level: 6 }),
    createWriteStream(archive)
  )

  const tree = webTreeHash(files)
  if (tree.sha256 !== release.hashes?.webTreeSha256) {
    throw new Error('The web files changed after this release was compiled')
  }
  const runtime = (await readFile(join(releaseDir, 'out/orcad/.runtime-node'), 'utf8')).trim()
  // Built from named fields only: RELEASE.json also holds this computer's name and folder paths.
  const manifest = {
    schema: 1,
    kind: 'orca-windows-release',
    commit: release.commit,
    builtAtUtc: release.builtAtUtc,
    node: release.node,
    runtimeNodeSha256: runtime,
    webTreeSha256: tree.sha256,
    webFileCount: tree.count,
    required,
    files: files.map(({ path, size, sha256 }) => ({ path, size, sha256 })),
    archive: {
      name: archiveName,
      size: (await lstat(archive)).size,
      sha256: await sha256File(archive)
    }
  }
  validateManifest(manifest)
  const manifestFile = join(outDir, manifestName(release.commit))
  await writeFile(manifestFile, JSON.stringify(manifest))
  return { manifest, manifestFile, archive }
}

function safePath(path) {
  return (
    typeof path === 'string' &&
    !/[\\:<>"|?*]|\p{Cc}/u.test(path) &&
    path.split('/').every((part) => part !== '' && part !== '.' && part !== '..' && !/[. ]$/.test(part)) &&
    RELEASE_INPUTS.some((input) =>
      input.file ? path === input.path : path.startsWith(`${input.path}/`)
    )
  )
}

export function validateManifest(manifest, commit) {
  const seen = new Set()
  if (
    manifest?.schema !== 1 ||
    manifest.kind !== 'orca-windows-release' ||
    !COMMIT.test(manifest.commit) ||
    (commit && manifest.commit !== commit) ||
    !SHA256.test(manifest.runtimeNodeSha256) ||
    !Array.isArray(manifest.required) ||
    !Array.isArray(manifest.files) ||
    !/^orca-build-[a-f0-9]{40}\.pack\.gz$/.test(manifest.archive?.name) ||
    !SHA256.test(manifest.archive.sha256)
  ) {
    throw new Error('Invalid release manifest')
  }
  for (const file of manifest.files) {
    // Windows treats names that differ only in case as one file.
    const key = String(file.path).toLowerCase()
    if (!safePath(file.path) || seen.has(key) || !SHA256.test(file.sha256) || !(file.size >= 0)) {
      throw new Error(`Invalid file in release manifest: ${file.path}`)
    }
    seen.add(key)
  }
  const mandatory = RELEASE_INPUTS.filter((input) => !input.optional)
  for (const input of [...mandatory.map((entry) => entry.path), ...manifest.required]) {
    if (!manifest.files.some((file) => file.path === input || file.path.startsWith(`${input}/`))) {
      throw new Error(`Release manifest is missing ${input}`)
    }
  }
}

/** Rehashes an installed release against its manifest. Used before the folder is named and again after. */
export async function verifyRelease({ releaseDir, manifest }) {
  validateManifest(manifest)
  for (const file of manifest.files) {
    if ((await sha256File(join(releaseDir, file.path))) !== file.sha256) {
      throw new Error(`Installed file differs from the release: ${file.path}`)
    }
  }
  const runtime = `out/runtimes/node-${manifest.runtimeNodeSha256}/node.exe`
  if (!manifest.files.some((file) => file.path === runtime && file.sha256 === manifest.runtimeNodeSha256)) {
    throw new Error('The release does not carry the server runtime it names')
  }
  if (webTreeHash(manifest.files).sha256 !== manifest.webTreeSha256) {
    throw new Error('The web files do not match the release')
  }
}

async function unpack(archive, target, files) {
  let index = 0
  let handle = null
  let left = 0
  const start = async () => {
    const path = join(target, files[index].path)
    await mkdir(dirname(path), { recursive: true })
    handle = await open(path, 'wx')
    left = files[index].size
  }
  const finish = async () => {
    await handle.close()
    handle = null
    index += 1
  }
  const finishEmpty = async () => {
    while (!handle && index < files.length && files[index].size === 0) {
      await start()
      await finish()
    }
  }
  try {
    await pipeline(createReadStream(archive), createGunzip(), async (source) => {
      for await (const chunk of source) {
        let offset = 0
        while (offset < chunk.length) {
          await finishEmpty()
          if (!handle) {
            if (index >= files.length) {
              throw new Error('The archive holds more than the manifest names')
            }
            await start()
          }
          const length = Math.min(left, chunk.length - offset)
          await handle.writeFile(chunk.subarray(offset, offset + length))
          offset += length
          left -= length
          if (left === 0) {
            await finish()
          }
        }
      }
    })
    await finishEmpty()
    if (handle || index !== files.length) {
      throw new Error('The archive ended early')
    }
  } finally {
    await handle?.close()
  }
}

/**
 * Turns a downloaded release into a release folder that update-build.ps1 can switch to and back from.
 * RELEASE.json is written last and the folder is renamed last, so a broken install never looks finished.
 */
export async function installRelease({ manifest, archive, releasesDir }) {
  validateManifest(manifest)
  if ((await sha256File(archive)) !== manifest.archive.sha256) {
    throw new Error('The downloaded release is damaged or was changed')
  }
  const short = manifest.commit.slice(0, 8)
  const target = join(releasesDir, short)
  // A compile that declared failure left no usable release; a download may replace it.
  if (existsSync(join(target, 'STAGE-FAILED.json')) && !existsSync(join(target, 'RELEASE.json'))) {
    await rm(target, { recursive: true, force: true })
  }
  if (existsSync(target)) {
    throw new Error(`A release folder named ${short} already exists`)
  }
  const partial = `${target}.partial`
  await rm(partial, { recursive: true, force: true })
  await mkdir(partial, { recursive: true })
  try {
    await fill(partial, manifest, archive, short)
  } catch (error) {
    await rm(partial, { recursive: true, force: true })
    throw error
  }
  await rename(partial, target)
  return target
}

async function fill(partial, manifest, archive, short) {
  await unpack(archive, partial, manifest.files)
  await verifyRelease({ releaseDir: partial, manifest })
  const index = manifest.files.find((file) => file.path === 'out/web/web-index.html')
  await writeFile(join(partial, 'release-manifest.json'), JSON.stringify(manifest))
  await writeFile(
    join(partial, 'RELEASE.json'),
    JSON.stringify(
      {
        schema: 1,
        source: 'orca-build',
        commit: manifest.commit,
        shortCommit: short,
        builtAtUtc: manifest.builtAtUtc,
        tool: 'release-artifact',
        node: manifest.node,
        artifact: `build-releases/${short}`,
        hashes: {
          webIndexSha256: index.sha256,
          webTreeSha256: manifest.webTreeSha256,
          webFileCount: manifest.webFileCount
        },
        backend: { status: 'built', runtimeNodeSha256: manifest.runtimeNodeSha256 },
        warnings: []
      },
      null,
      2
    )
  )
}
