/** The parts of Mumbai and around by which the sites are known, with the smaller names that belong to them. The first name found counts. */
const AREAS: [string, string][] = [
  ['Navi Mumbai', 'navi mumbai|vashi|nerul|belapur|panvel|kharghar|airoli|ghansoli|sanpada'],
  [
    'Thane and beyond',
    'thane|kalwa|dombivi?li|kalyan|ulhasnagar|ambernath|badlapur|bhiwandi|raigad|karjat|khopoli|pune|nashik|alibaug|lonavala'
  ],
  ['Mira Road to Virar', 'mira ?road|bhayander|vasai|virar|nal[al]+sopara|naigaon'],
  ['Andheri', 'andheri|versova|oshiwara|lokhandwala|marol|saki ?naka'],
  ['Bandra', 'bandra|kherwadi|pali hill|bkc'],
  ['Khar', 'khar|chuim'],
  ['Santacruz', 'santa ?cruz|kalina|vakola'],
  ['Vile Parle', 'vile ?parle|parle'],
  ['Juhu', 'juhu'],
  ['Jogeshwari', 'jogeshwari'],
  ['Goregaon', 'goregaon|dindoshi|bangur nagar'],
  ['Malad', 'malad|malv?a[nv]i'],
  ['Kandivali', 'kandiva?li|charkop|pois[au]r'],
  ['Borivali', 'boriva?li|gorai'],
  ['Dahisar', 'dahisar'],
  ['Kurla', 'kurla|chunabhatti'],
  ['Chembur', 'chembur|govandi|deonar|mankhurd|trombay|tilak nagar'],
  [
    'Ghatkopar to Mulund',
    'ghatkopar|vidyavihar|vikhroli|kanjur ?marg|bhandup|mulund|powai|chandivali'
  ],
  ['Dadar and Matunga', 'dadar|matunga|mahim|sion|wadala|sewri|dharavi|prabhadevi'],
  ['Worli and Parel', 'worli|parel'],
  [
    'South Mumbai',
    'colaba|cuffe parade|churchgate|marine lines|marine drive|charni road|girga[ou]n|girgaum|malabar hill|walkeshwar|tardeo|grant road|mumbai central|byculla|mazga[oi]?on|fort|kalbadevi'
  ]
]
const KNOWN = AREAS.map(([name, words]) => [name, new RegExp(`\\b(?:${words})\\b`, 'i')] as const)

export const areaOf = (text: string): string | null =>
  KNOWN.find(([, words]) => words.test(text))?.[0] ?? null
