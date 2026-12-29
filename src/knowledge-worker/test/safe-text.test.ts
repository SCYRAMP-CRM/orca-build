import assert from 'node:assert/strict'
import { test } from 'vitest'
import { aboutAccess, safeRecord, safeText } from '../safe-text.ts'

// Every secret here is made up. `[text, the part that must be gone]`.
const b64 = 'QWxhZGRpbjpvcGVuIHNlc2FtZQ=='
const card = '4111 1111 1111 1111'
const cases: [string, string][] = [
  // passwords, written in every way people write them
  ['password: Hunter22', 'Hunter22'],
  ['Password = "correct horse battery"', 'horse'],
  ['the password is sunny', 'sunny'],
  ['my gmail password is Sunny@99 ok', 'Sunny@99'],
  ['password for the server is winter', 'winter'],
  ['password hai Monsoon1', 'Monsoon1'],
  ['pwd - qwerty12', 'qwerty12'],
  ['pw: abc', 'abc'],
  ['login admin / Sunny99 (password)', 'Sunny99'],
  ['The new passcode was changed to banana7', 'banana7'],
  ['user arun pass Tiger#2024', 'Tiger#2024'],
  ['Use Tr0ub4dor&3 to get in', 'Tr0ub4dor&3'],
  ['passphrase: "one two three four"', 'three'],
  ['PASSWORD\n: Secret77', 'Secret77'],
  // JSON, also escaped and nested
  ['{"user":"a","password":"p w d 1"}', 'p w d 1'],
  ['{\\"password\\":\\"abc123xyz\\",\\"x\\":1}', 'abc123xyz'],
  ["{'client_secret': 'zzz-top-1'}", 'zzz-top-1'],
  ['"db":{"DB_PASSWORD":"letmein"}', 'letmein'],
  ['{"apiKey":"k-55-88-21"}', 'k-55-88-21'],
  // commands and settings
  ['mysql -u root -pS3cret! db', 'S3cret'],
  ['psql --password hunterxy', 'hunterxy'],
  ['sshpass -p topsecret ssh a@b', 'topsecret'],
  ['curl -u arun:open-sesame https://x.example', 'open-sesame'],
  ['export NEON_API_KEY=napi_abcdefghijklmnopqrstuv', 'napi_abc'],
  ['set PGPASSWORD=letmein && psql', 'letmein'],
  ['$env:SMTP_PASS = "mailpw"', 'mailpw'],
  ['net use z: /pass:drive77', 'drive77'],
  ["ALTER USER a IDENTIFIED BY 'grape5'", 'grape5'],
  ['curl -H "Authorization: Bearer abc.def-ghi_jklmnop"', 'abc.def'],
  ['Cookie: sid=99aa88bb; theme=dark', '99aa88bb'],
  [`Authorization: Basic ${b64}`, b64],
  ['X-Api-Key: 12-34-56-ab', '12-34-56-ab'],
  // links
  ['postgresql://app:pw123@db.example.com:5432/x', 'pw123'],
  ['https://arun:pw123@example.com/a', 'pw123'],
  ['https://x.example/cb?code=1&access_token=aaabbbccc', 'aaabbbccc'],
  ['https://b.example/f?X-Amz-Signature=deadbeef00&x=1', 'deadbeef00'],
  ['mongodb+srv://u:p@c.example/d', 'u:p@'],
  // keys and tokens with a known shape
  ['sk-ant-oat01-AAAABBBBCCCCDDDDEEEEFFFF', 'AAAABBBB'],
  // Written in two pieces so the release's own private-data check does not take these made-up values for real ones.
  ['ghp' + '_0123456789abcdefghijABCDEFGHIJ012345', '0123456789abc'],
  ['AKIA' + 'ABCDEFGHIJKLMNOP', 'AKIAABCD'],
  ['xox' + 'b-1234567890-abcdefghij', '1234567890'],
  ['AIzaSyA0123456789012345678901234567890', 'AIzaSy'],
  ['rzp_live_AbCdEf123456', 'AbCdEf123456'],
  ['sk_live_51AbCdEfGhIjKlMn', '51AbCd'],
  ['eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.abc_def-ghi', 'eyJhbG'],
  [
    '-----BEGIN OPENSSH PRIVATE KEY-----\nAAAAB3Nza\nxyz\n-----END OPENSSH PRIVATE KEY-----',
    'AAAAB3Nza'
  ],
  ['tskey-auth-kAbCdEf123-xyz', 'kAbCdEf123'],
  ['ya29.a0AfB_byCdefghijklmnop', 'a0AfB'],
  ['the hash 5f4dcc3b5aa765d61d8327deb882cf99 came back', '5f4dcc3b'],
  ['value kJ8sLq2Zx9Pw4Rt7Vb1N was printed', 'kJ8sLq2Z'],
  // one-time codes
  ['482913 is your OTP for login', '482913'],
  ['OTP: 482913', '482913'],
  ['OTP 4829 13', '4829'],
  ['Your verification code is 482-913.', '482-913'],
  ['the code came: 77 31 09', '77 31'],
  ['G-482913 is your Google code', '482913'],
  ['pin 4821', '4821'],
  ['ATM pin is 4821', '4821'],
  ['join code: AB12CD', 'AB12CD'],
  // cards, accounts, identity
  [`card ${card} exp 04/29 cvv 123`, '4111'],
  ['4111-1111-1111-1111', '4111-1111'],
  ['cvv 123', '123'],
  ['a/c 123456789 at the bank', '123456789'],
  ['account number 00112233445566', '00112233445566'],
  ['IFSC HDFC0001234', 'HDFC0001234'],
  ['IBAN DE89 3704 0044 0532 0130 00', '3704 0044'],
  ['aadhaar 1234 5678 9012', '5678'],
  ['PAN ABCDE1234F', 'ABCDE1234F'],
  // hidden with invisible or wide characters
  ['pass\u200bword: hidden55', 'hidden55'],
  ['ｐａｓｓｗｏｒｄ: wide5555', 'wide5555']
]

test('every made-up secret is gone', () => {
  const kept = cases.filter(([text, secret]) => safeText(text).includes(secret))
  assert.deepEqual(
    kept.map(([text]) => [text, safeText(text)]),
    []
  )
})

test('also inside a longer message, a JSON text and a list', () => {
  const kept: string[] = []
  for (const [text, secret] of cases) {
    const long = `Hello, we met the client today.\n${text}\nThe site visit is on Friday.`
    if (safeText(long).includes(secret) || !safeText(long).includes('Friday')) {
      kept.push(`in a message: ${text}`)
    }
    const json = JSON.stringify(
      safeRecord({ a: [{ note: text }], raw: JSON.stringify({ body: text }) })
    )
    if (json.includes(secret)) {
      kept.push(`in JSON: ${text}`)
    }
    if (safeText(JSON.stringify({ body: text, next: 1 })).includes(secret)) {
      kept.push(`in JSON text: ${text}`)
    }
    if (safeText(safeText(text)).includes(secret)) {
      kept.push(`twice: ${text}`)
    }
  }
  assert.deepEqual(kept, [])
})

test('secret fields go out whole', () => {
  const out = JSON.stringify(
    safeRecord({
      name: 'Site A',
      password: 'x1',
      env_content: 'A=1',
      bank: { account_number: '12', branch: 'Pune' }
    })
  )
  assert.equal(out, '{"name":"Site A","bank":{"branch":"Pune"}}')
})

test('ordinary sentences stay as they are', () => {
  for (const text of [
    'The feasibility report for Baner costs 85000 rupees and takes 12 days.',
    'The password is changed every month.',
    'Project SCY-2026-114 is with Meera, due 14/01/2027.',
    'Invoice 2026-27/118: 1,25,000 paid on 2026-12-20.',
    'Step 2 is finding the location; step 3 is the site visit.',
    'See https://example.com/reports/december-2026 for the report.',
    'Plot of 12,500 sq ft, FSI 2.5, 24 floors, 3BHK and 2BHK flats.',
    'The token page was moved to Settings.',
    'src/main/voice/bridge.ts was changed in version 0.0.84.'
  ]) {
    assert.equal(safeText(text), text)
  }
})

test('no telephone number and no e-mail address stays in a text or a record; dates, sums and codes do', () => {
  const said = [
    'Call Asha on 98000 00001 tomorrow about the site',
    'Asha: +91 98000-00002, asha.v@example.com',
    'reach her at (020) 2567 8901 or asha (at) example.co.in',
    'mob. 9800000003',
    'office phone 2567 8904'
  ].map(safeText)
  for (const text of said) {
    assert.ok(!/9800|2567|asha\.v|example\./i.test(text), text)
  }
  assert.ok(said[0]!.startsWith('Call Asha on'))
  for (const text of [
    'Paid 1,25,000 on 2026-12-04',
    'Plot 14, survey no 112/3, 12500 sq ft',
    'SCY-104 from 2026-04-10 to 2027-03-31',
    'Rs 12,50,00,000 total',
    'Version 1.4.2003 build 188'
  ]) {
    assert.equal(safeText(text), text)
  }
  assert.deepEqual(
    safeRecord({
      name: 'A',
      phone_number: 'x',
      extra: { whatsappNumber: 'y', email: 'z', keep: 'yes' }
    }),
    { name: 'A', extra: { keep: 'yes' } }
  )
})

test('a piece about signing in or giving access is known as one', () => {
  for (const text of [
    'Log in as admin with winter',
    'the username is ravi and it is sunshine',
    'Give Asha access to the drive',
    'My credentials are on the desk',
    'sign-in for the bank',
    'I shared the access link',
    'passcode'
  ]) {
    assert.ok(aboutAccess(text), text)
  }
  for (const text of [
    'The signature is on page 4',
    'Blogging about sites',
    'The road gives good frontage',
    'Access road of 12 m on the east side',
    'Assign the login page work'.replace('login', 'landing')
  ]) {
    assert.ok(!aboutAccess(text), text)
  }
})

test('the ids and times of a record stay whole, whatever digits they hold', () => {
  const record = {
    id: '01942026-1234-7123-8123-123456789012',
    project_id: '01900000-0000-7000-8000-000000000001',
    list: ['98000000-0000-7000-8000-009800000001'],
    created_at: '2026-12-20T08:00:00.123456+05:30',
    amount: '1250000.00'
  }
  assert.deepEqual(safeRecord(record), record)
})
