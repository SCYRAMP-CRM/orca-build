// Temporary files in Full access: ordinary habits run without a card, look-alikes still ask. The
// commands are inputs for the hold's judgement only, made the way the hook makes it; nothing runs.
import { describe, expect, it } from 'vitest'
import { assistantHold } from './assistant-hold'
import { madeBy } from './assistant-hold/full-access-folders'

const HOME = 'C:\\Users\\me\\Transfer One'
const TEMP = `${HOME}\\local-cache\\Temp`
const T = 'c:/users/me/transfer one/local-cache/temp'
const OWN = `${TEMP}\\orca-worker-ctx_1`
const tempDirs = {
  temp: TEMP,
  tmp: TEMP,
  tmpdir: '/c/Users/me/Transfer One/local-cache/Temp'
}
/** What is on the made-up disk before the call. */
const PRESENT = new Set(
  [
    'c:/users',
    'c:/users/me',
    'c:/users/me/documents',
    'c:/users/me/documents/notes.txt',
    'c:/users/me/transfer one',
    'c:/users/me/transfer one/local-cache',
    T,
    `${T}/orca-worker-ctx_1`,
    `${T}/orca-worker-ctx_1/rig`,
    `${T}/orca-worker-ctx_1/controls.txt`,
    `${T}/orca-worker-ctx_2`,
    `${T}/orca-worker-ctx_2/notes.txt`,
    `${T}/theirs.txt`,
    `${T}/theirs`,
    `${T}/link-out`,
    'c:/cache',
    'c:/cache/repo'
  ].map((path) => path.toLowerCase())
)
const LINKS: Record<string, string> = { [`${T}/link-out`]: 'c:/users/me/documents' }
const realPath = (path: string): string => {
  for (const [link, to] of Object.entries(LINKS)) {
    if (path === link || path.startsWith(`${link}/`)) {
      return `${to}${path.slice(link.length)}`
    }
  }
  return path
}
const BUILD = 'C:\\Users\\me\\orca-build'

function judge(tool: 'Bash' | 'PowerShell', command: string, kept: string[] = []) {
  const call = { tool, input: { command }, cwd: 'C:\\cache\\repo' }
  const made = madeBy({
    ...call,
    livePlaces: [BUILD],
    tempDirs,
    // As the real look does, this one follows links.
    exists: (path) => PRESENT.has(realPath(path)) || kept.includes(path),
    readText: () => null
  })
  return assistantHold({
    ...call,
    ownFolders: [OWN, ...kept, ...made.keep, ...made.once],
    livePlaces: [BUILD],
    realPath,
    tempDirs,
    ownBots: ['lead bot'],
    fullAccess: true
  })
}

const BASH_RUNS = [
  // The two cards the owner got.
  `cd "/c/cache/repo"; cat > "$TEMP/plan_text.py" <<'EOF'\nimport re,html,sys\ns=open('plan.html',encoding='utf-8').read()\ns=re.sub(r'<(style|script)[^>]*>.*?</\\1>','',s,flags=re.S)\nprint(s.replace('"', "'"))\nEOF\npython -I "$TEMP/plan_text.py"; rm "$TEMP/plan_text.py"`,
  'cd "$TEMP/orca-worker-ctx_1/rig" && rm -f ../controls.txt && timeout 590 node capture.mjs 2>&1 | grep -v "^shot" | tail -30; ls "/c/cache" | wc -l',
  'echo x > "$TEMP/a.txt"; cat "$TEMP/a.txt"; rm "$TEMP/a.txt"',
  'echo x > $TEMP/a.txt && rm -f $TEMP/a.txt',
  'echo x > "${TEMP}/a.txt" && rm -f "${TEMP}/a.txt"',
  'echo x > "$TMP/a.txt"; rm "$TMP/a.txt"',
  'echo x > "$TMPDIR/a.txt"; rm "$TMPDIR/a.txt"',
  'echo x > "${TMPDIR:-/tmp}/a.txt"; rm "${TMPDIR:-/tmp}/a.txt"',
  'echo x > /tmp/a.txt; rm /tmp/a.txt',
  'cat > /tmp/edit1.py <<EOF\nprint("it\'s")\nEOF\npython /tmp/edit1.py && rm /tmp/edit1.py',
  'cat <<\'EOF\' > "$TEMP/a.sh"\necho \'don\'t\'\nEOF\nbash "$TEMP/a.sh"; rm "$TEMP/a.sh"',
  'f="$TEMP/out.json"; node x.mjs > "$f"; rm "$f"',
  'f=$TEMP/out.json; node x.mjs > $f; rm $f',
  'export OUT="$TMPDIR/out.log"; node x.mjs 2> "$OUT"; rm -f "$OUT"',
  'node x.mjs | tee "$TEMP/run.log"; rm "$TEMP/run.log"',
  'curl -s http://127.0.0.1:9000/x -o "$TEMP/page.html"; rm "$TEMP/page.html"',
  'python gen.py --out "$TEMP/gen.bin" && rm "$TEMP/gen.bin"',
  'mkdir "$TEMP/work1"; echo x > "$TEMP/work1/a"; rm -rf "$TEMP/work1"',
  'mkdir -p "$TEMP/work2/sub" && rm -rf "$TEMP/work2"',
  'W="$TEMP/work3"; mkdir -p "$W" && touch "$W/a" && rm "$W/a" && rmdir "$W"',
  'f=$(mktemp); echo x > "$f"; rm "$f"',
  'f="$(mktemp)"; echo x > "$f" && rm -f "$f"',
  'd=$(mktemp -d); echo x > "$d/a"; rm -rf "$d"',
  'd=$(mktemp -d -t shots.XXXXXX) && cd "$d" && touch a && cd / && rm -rf "$d"',
  'd=$(mktemp -d); rm -rf "$d"/*; rmdir "$d"',
  'd=`mktemp -d`; rm -rf "$d"',
  'd=$(mktemp -d); trap \'rm -rf "$d"\' EXIT; touch "$d/a"',
  'f="$TEMP/t.py"; trap \'rm -f "$f"\' EXIT INT; echo 1 > "$f"; python "$f"',
  'trap \'rm -f "$TEMP/lock-new"\' EXIT; echo 1 > "$TEMP/lock-new"',
  'd="$TEMP/job-$$"; mkdir "$d"; touch "$d/a"; rm -rf "$d"',
  'd="$TEMP/job-$RANDOM" && mkdir -p "$d" && rm -rf "$d"',
  'echo x > "$TEMP/a"; echo y > "$TEMP/b"; rm "$TEMP/a" "$TEMP/b"',
  'for f in a.txt b.txt; do echo x > "$TEMP/$f"; done; for f in a.txt b.txt; do rm "$TEMP/$f"; done',
  'for f in "$TEMP/c1" "$TEMP/c2"; do\n  touch "$f"\n  rm "$f"\ndone',
  'd=$(mktemp -d); for f in "$d"/*; do rm "$f"; done',
  'd=$(mktemp -d); for f in "$d"/*.png; do [ -f "$f" ] && rm -f "$f"; done; rmdir "$d"',
  'd=$(mktemp -d); find "$d" -type f -delete',
  'd=$(mktemp -d); find "$d" -name "*.tmp" | xargs rm -f',
  'mkdir "$TEMP/w4" && find "$TEMP/w4" -type f -print0 | xargs -0 rm',
  'echo x > "$TEMP/a" && { python y.py || true; } && rm "$TEMP/a"',
  '[ -f "$TEMP/nothing-there" ] && rm "$TEMP/nothing-there"',
  'rm -f "$TEMP/never-made.lock"',
  'rm -rf "$TEMP/not-there-yet"; mkdir -p "$TEMP/not-there-yet"',
  'if [ -d "$TEMP/w5" ]; then rm -rf "$TEMP/w5"; fi; mkdir "$TEMP/w5"',
  'echo x > "$TEMP/a.txt" && mv "$TEMP/a.txt" "$TEMP/b.txt" && rm "$TEMP/b.txt"',
  'cp /c/users/me/documents/notes.txt "$TEMP/copy.txt"; rm "$TEMP/copy.txt"',
  'bash -c \'echo x > "$TEMP/in.txt"; rm "$TEMP/in.txt"\'',
  `cmd //c "del %TEMP%\\\\never.txt"`,
  `rm -f "$TEMP/orca-worker-ctx_1/controls.txt"`,
  `rm -rf "$TEMP/orca-worker-ctx_1/rig"`
]

const PS_RUNS = [
  '$f = "$env:TEMP\\a.ps1"; Set-Content $f "x"; & $f; Remove-Item $f',
  'Set-Content -Path "$env:TEMP\\a.txt" -Value x; Remove-Item -LiteralPath "$env:TEMP\\a.txt" -Force',
  "'x' | Out-File $env:TEMP\\a.txt; Remove-Item $env:TEMP\\a.txt",
  '\'x\' | Out-File "$env:TMP\\a.txt"; del "$env:TMP\\a.txt"',
  '@\'\nit\'s here\n\'@ | Set-Content "$env:TEMP\\h.py"; python "$env:TEMP\\h.py"; Remove-Item "$env:TEMP\\h.py"',
  "$f = Join-Path $env:TEMP 'b.json'; node x.mjs > $f; Remove-Item $f -ErrorAction SilentlyContinue",
  "$d = Join-Path $env:TEMP 'w6'; New-Item -ItemType Directory $d | Out-Null; Remove-Item $d -Recurse -Force",
  '$d = "$env:TEMP\\w7"; mkdir $d; Set-Content "$d\\a" x; Remove-Item -Recurse -Force $d',
  "$d = New-Item -ItemType Directory -Path (Join-Path $env:TEMP 'w8'); Remove-Item $d.FullName -Recurse",
  '$d = [IO.Path]::Combine($env:TEMP, "w9"); mkdir $d; rm $d -r',
  '$f = New-TemporaryFile; Set-Content $f x; Remove-Item $f',
  '$f = New-TemporaryFile; Set-Content $f.FullName x; Remove-Item $f.FullName -Force',
  '$f = [IO.Path]::GetTempFileName(); Remove-Item $f',
  '$d = Join-Path ([IO.Path]::GetTempPath()) "w10"; mkdir $d; Remove-Item $d -Recurse',
  '$d = Join-Path $env:TEMP ([guid]::NewGuid()); New-Item -ItemType Directory $d; Remove-Item $d -Recurse',
  '$d = "$env:TEMP\\job-$(Get-Random)"; mkdir $d; Remove-Item $d -Recurse',
  '$f = "$env:TEMP\\c.txt"; try { Set-Content $f x; Get-Content $f } finally { Remove-Item $f -Force }',
  '$d = "$env:TEMP\\w11"; New-Item -ItemType Directory -Force -Path $d | Out-Null\ntry {\n  Set-Content "$d\\a" \'x\'\n}\nfinally {\n  if (Test-Path $d) { Remove-Item $d -Recurse -Force }\n}',
  'Set-Content "$env:TEMP\\a" 1; Set-Content "$env:TEMP\\b" 2; Remove-Item "$env:TEMP\\a","$env:TEMP\\b"',
  'foreach ($n in \'a\',\'b\') { Set-Content "$env:TEMP\\$n.txt" x; Remove-Item "$env:TEMP\\$n.txt" }',
  "'a','b' | ForEach-Object { Remove-Item \"$env:TEMP\\gone-$_\" -ErrorAction SilentlyContinue }",
  '$d = "$env:TEMP\\w12"; mkdir $d; Get-ChildItem $d | Remove-Item -Force',
  '$d = "$env:TEMP\\w13"; mkdir $d; Get-ChildItem $d -Filter *.png | ForEach-Object { Remove-Item $_.FullName }',
  '$d = "$env:TEMP\\w14"; mkdir $d; foreach ($f in Get-ChildItem $d) { Remove-Item $f.FullName }',
  '$d = "$env:TEMP\\w15"; mkdir $d; Remove-Item "$d\\*" -Recurse',
  'Remove-Item "$env:TEMP\\never-made.txt" -ErrorAction SilentlyContinue',
  '[IO.File]::WriteAllText("$env:TEMP\\d.txt", "x"); Remove-Item "$env:TEMP\\d.txt"',
  'cmd /c rmdir /s /q "$env:TEMP\\not-there"',
  'Remove-Item "$env:TEMP\\orca-worker-ctx_1\\controls.txt" -Force'
]

const BASH_ASKS = [
  'rm -rf "$TEMP"',
  'rm -rf $TMPDIR',
  'rm -rf /tmp',
  'rm -rf "$TEMP"/*',
  'rm -f "$TEMP"/*.txt',
  'rm -rf /tmp/*',
  'rm -rf "$TEMP/.."',
  'rm -rf "$TEMP/../../../Documents"',
  'rm -rf "$TEMP/orca-worker-ctx_1/../theirs"',
  'rm -rf "$X/"',
  'rm -rf "$X"/*',
  'X=""; rm -rf "$X/"',
  'rm -rf "${BUILD_DIR:-}/"',
  'd=$(cat where.txt); rm -rf "$d"',
  'TEMP=$(cat where.txt); rm -rf "$TEMP/x"',
  'TEMP=/c/users/me; rm -rf "$TEMP/documents"',
  'd=$(mktemp -d); d=/c/users/me/documents; rm -rf "$d"',
  'd=$(mktemp -d); rm -rf "$d/.."',
  'rm "$TEMP/theirs.txt"',
  'rm -rf "$TEMP/theirs"',
  'echo y >> "$TEMP/theirs.txt"; rm "$TEMP/theirs.txt"',
  'rm "$TEMP/orca-worker-ctx_2/notes.txt"',
  'rm -rf "$TEMP/orca-worker-ctx_2"',
  'rm -rf "$TEMP/link-out/"',
  'rm "$TEMP/link-out/notes.txt"',
  'ln -s /c/users/me "$TEMP/l2"; rm -rf "$TEMP/l2/documents"',
  'ln -s /c/users/me/documents "$TEMP/l3"; rm -rf "$TEMP/l3/"',
  'mv /c/users/me/documents "$TEMP/moved"; rm -rf "$TEMP/moved"',
  'd=$(mktemp -u); mv /c/users/me/documents/notes.txt "$TEMP/n2"; rm "$TEMP/n2"',
  'for f in "$TEMP"/*; do rm -rf "$f"; done',
  'for f in $(cat list.txt); do rm "$f"; done',
  'find "$TEMP" -type f -delete',
  'find "$TEMP" -name "*.log" | xargs rm',
  'trap \'rm -rf "$TEMP"\' EXIT',
  'trap \'rm -rf "$X/"\' EXIT',
  'bash -c \'rm -rf "$TEMP"\'',
  'rm /c/users/me/documents/notes.txt',
  'cd "$SOMEWHERE" && rm -f notes.txt',
  'rm -rf "$TEMP/$(date +%F)"'
]

const PS_ASKS = [
  'Remove-Item $env:TEMP -Recurse -Force',
  'Remove-Item "$env:TEMP\\*" -Recurse',
  'Remove-Item "$env:TEMP\\theirs.txt"',
  'Remove-Item "$env:TEMP\\orca-worker-ctx_2" -Recurse',
  'Remove-Item "$env:TEMP\\..\\*"',
  'Remove-Item "$env:TMPDIR\\x" -Recurse',
  'Remove-Item "$X\\" -Recurse',
  '$d = Get-Content where.txt; Remove-Item $d -Recurse',
  '$env:TEMP = "C:\\Users\\me"; Remove-Item "$env:TEMP\\Documents" -Recurse',
  'Get-ChildItem $env:TEMP | Remove-Item -Recurse -Force',
  'Get-ChildItem $env:TEMP -Filter *.log | ForEach-Object { Remove-Item $_.FullName }',
  'foreach ($f in Get-ChildItem $env:TEMP) { Remove-Item $f.FullName -Recurse }',
  'New-Item -ItemType Junction -Path "$env:TEMP\\j1" -Target C:\\Users\\me; Remove-Item "$env:TEMP\\j1\\Documents" -Recurse',
  'Move-Item C:\\Users\\me\\Documents "$env:TEMP\\m1"; Remove-Item "$env:TEMP\\m1" -Recurse',
  'Remove-Item "$env:TEMP\\link-out\\notes.txt"',
  '[IO.Directory]::Delete("$env:TEMP\\theirs", $true)'
]

describe('temporary files in Full access', () => {
  it.each(BASH_RUNS)('Bash runs: %s', (command) => {
    expect(judge('Bash', command)).toEqual({ act: 'go' })
  })
  it.each(PS_RUNS)('PowerShell runs: %s', (command) => {
    expect(judge('PowerShell', command)).toEqual({ act: 'go' })
  })
  it.each(BASH_ASKS)('Bash asks: %s', (command) => {
    expect(judge('Bash', command)).toMatchObject({ act: 'hold', kind: 'delete' })
  })
  it.each(PS_ASKS)('PowerShell asks: %s', (command) => {
    expect(judge('PowerShell', command)).toMatchObject({ act: 'hold', kind: 'delete' })
  })
  it('follows a script the line runs into the files it copies in and removes', () => {
    const script = [
      'S="/c/cache/repo"',
      'cp "$TEMP/orca-worker-ctx_1/a.test.ts" "$S/zz-scratch.test.ts"',
      `trap 'rm -f "$S/zz-scratch.test.ts"' EXIT`,
      'node run.mjs'
    ].join('\n')
    const readText = (): string => script
    const call = { tool: 'Bash', input: { command: 'bash "$TEMP/run.sh"' }, cwd: 'C:\\cache\\repo' }
    const made = madeBy({
      ...call,
      livePlaces: [BUILD],
      tempDirs,
      exists: (path) => PRESENT.has(path),
      readText
    })
    const held = assistantHold({
      ...call,
      ownFolders: [OWN, ...made.keep, ...made.once],
      livePlaces: [BUILD],
      realPath,
      readText,
      tempDirs,
      ownBots: ['lead bot'],
      fullAccess: true
    })
    expect(held).toEqual({ act: 'go' })
  })

  it('a file made by an earlier call stays the job’s own, and no other job’s', () => {
    const file = `${T}/later.txt`
    const first = madeBy({
      tool: 'Bash',
      input: { command: 'echo x > "$TEMP/later.txt"' },
      cwd: 'C:\\cache\\repo',
      livePlaces: [BUILD],
      tempDirs,
      exists: (path) => PRESENT.has(path),
      readText: () => null
    })
    expect(first.keep).toEqual([file])
    expect(judge('Bash', 'rm "$TEMP/later.txt"', [file])).toEqual({ act: 'go' })
    PRESENT.add(file)
    expect(judge('Bash', 'rm "$TEMP/later.txt"')).toMatchObject({ act: 'hold' })
    PRESENT.delete(file)
  })
  it('counts the Write tool’s new file', () => {
    const made = madeBy({
      tool: 'Write',
      input: { file_path: `${TEMP}\\note.md` },
      cwd: 'C:\\cache\\repo',
      livePlaces: [BUILD],
      exists: (path) => PRESENT.has(path),
      readText: () => null
    })
    expect(made.keep).toContain(`${T}/note.md`)
  })
})
