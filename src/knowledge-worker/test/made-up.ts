import type { Entry } from '../types.ts'

// A made-up company in the shape of the real records. No name, figure or sentence here is real.

let seed = 11
const next = (n: number): number => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff
  return (seed >> 8) % n
}
const pick = <T>(list: readonly T[]): T => list[next(list.length)]!
const AT = '2026-12-20T08:00:00.000Z'

const PEOPLE = ['Asha Verma', 'Rohan Iyer', 'Neel Kapoor', 'Tara Menon', 'Dev Malhotra', 'Isha Rao']
const CLIENTS = [
  'Lotus Builders',
  'Greenfield Homes',
  'Harbour Realty',
  'Sunrise Developers',
  'Maple Estates',
  'Nova Infra'
]
const AREAS = [
  'Baner',
  'Wakad',
  'Kothrud',
  'Hinjewadi',
  'Aundh',
  'Kharadi',
  'Hadapsar',
  'Viman Nagar'
]
const WORK = [
  'Feasibility Report',
  'Redevelopment Study',
  'Market Survey',
  'Site Selection',
  'Valuation',
  'Project Report'
]

export function madeUpRecords(): Entry[] {
  seed = 11
  const entries: Entry[] = []
  const add = (type: string, id: string, record: Record<string, unknown>): string => {
    entries.push({
      type,
      id,
      changed: AT,
      record: { id, is_disabled: false, created_at: AT, ...record }
    })
    return id
  }
  add('organizations', 'o1', { name: 'Scyramp' })
  const companies = ['Scyramp Advisors', 'Scyramp Labs'].map((name, i) =>
    add('companies', `co${i}`, { name, city: 'Pune', state: 'Maharashtra' })
  )
  const users = PEOPLE.map((full_name, i) =>
    add('users', `u${i}`, { full_name, user_type: 'human' })
  )
  const services = [
    ['Feasibility', 'Studies that say whether a building project pays.'],
    ['Architecture', 'Drawings and approvals.'],
    ['Valuation', 'What a property is worth today.']
  ].map(([name, description], i) =>
    add('services', `s${i}`, {
      name,
      description,
      lead_user_id: users[i],
      duration: i === 0 ? '12 days' : ''
    })
  )
  for (const [i, pillar] of ['consultancy', 'teaching', 'consultancy', 'teaching'].entries()) {
    add('service_pillar_people', `sp${i}`, { service_id: services[0], pillar, user_id: users[i] })
  }
  add('codebases', 'cb0', {
    name: '1cal',
    description: 'The feasibility calculator people use on the web.',
    stack: 'React, Node',
    service_id: services[0]
  })
  add('codebases', 'cb1', {
    name: 'SamCRM',
    description: 'The CRM of the company.',
    stack: 'React, PostgreSQL'
  })
  const clients = CLIENTS.map((name, i) =>
    add('contacts', `c${i}`, { first_name: name, type: 'client', city: pick(AREAS) })
  )
  for (let i = 0; i < 40; i += 1) {
    add('contacts', `k${i}`, {
      first_name: `Contact ${i + 1}`,
      type: pick(['client', 'Agent', 'Developer', 'vendor', '']),
      city: 'Pune'
    })
  }
  const projects: string[] = []
  for (let i = 0; i < 64; i += 1) {
    const client = next(CLIENTS.length)
    const id = add('projects', `p${i}`, {
      name: `${CLIENTS[client]} ${pick(AREAS)} ${pick(WORK)}`,
      code: `SCY-${100 + i}`,
      status: pick(['active', 'working', 'inactive', 'completed']),
      company_id: companies[i % 2],
      client_contact_id: i % 3 === 0 ? null : clients[client],
      start_date: `2026-${String(1 + next(12)).padStart(2, '0')}-10T00:00:00Z`
    })
    projects.push(id)
    if (i % 2 === 0) {
      add('project_services', `ps${i}`, { project_id: id, service_id: services[i % 3] })
    }
    const folder = add('file_groups', `fg${i}`, {
      name: 'Reports',
      project_id: id,
      parent_id: null
    })
    add('files', `f${i}`, { file_name: `Report ${i + 1}.pdf`, group_id: folder })
    add('files', `fx${i}`, { file_name: `log-${i}.jsonl`, group_id: folder })
  }
  for (let i = 0; i < 90; i += 1) {
    const kind = i % 3 === 0 ? 'out' : 'in'
    add('transactions', `t${i}`, {
      kind,
      amount: String(5000 + next(90) * 1000),
      currency: 'INR',
      occurred_on: `2026-${String(1 + next(12)).padStart(2, '0')}-${String(1 + next(27)).padStart(2, '0')}`,
      description: kind === 'in' ? 'Fee received' : pick(['Office rent', 'Software', 'Travel']),
      counterparty: kind === 'in' ? pick(CLIENTS) : 'Supplier',
      service_id: kind === 'in' ? pick(services) : null,
      project_id: i % 5 === 0 ? pick(projects) : null
    })
  }
  for (let i = 0; i < 12; i += 1) {
    add('invoices', `in${i}`, {
      invoice_number: `26-27/${i + 1}`,
      receiver_name: pick(CLIENTS),
      total: '118000',
      status: 'sent',
      invoice_date: '2026-11-04T00:00:00Z'
    })
  }
  const sop = add('sops', 'sop0', {
    name: 'How a feasibility is made',
    is_current: true,
    scope_level: 'service',
    pillar: 'consultancy',
    service_id: services[0]
  })
  for (const [i, title] of [
    'Finding the location',
    'Reading the rules for the plot',
    'Counting the flats',
    'Working out the cost',
    'Writing the report'
  ].entries()) {
    add('sop_nodes', `sn${i}`, { sop_id: sop, sort_order: i, title, parent_id: null })
  }
  add('questions', 'q0', {
    service_id: services[0],
    title: 'What does a feasibility cost?',
    answer_md:
      'A normal feasibility report costs 85,000 rupees. A redevelopment study costs 1,50,000 rupees because the society must be met three times.'
  })
  add('wiki_pages', 'w0', {
    service_id: services[0],
    pillar: 'consultancy',
    title: 'Feasibility handbook'
  })
  const goals: [string, string, Record<string, unknown>][] = [
    [
      'Write the course outline for feasibility teaching',
      'todo',
      { due_date: '2026-12-31T00:00:00Z' }
    ],
    ['Film the first three lessons', 'todo', {}],
    ['Fix the flat counter in 1cal', 'todo', { due_date: '2026-12-05T00:00:00Z' }],
    ['Add parking to the 1cal result page', 'done', {}],
    ['Send the November invoices', 'todo', { due_date: '2026-12-30T00:00:00Z' }],
    ['Collect the unpaid fee of Harbour Realty', 'todo', {}],
    ['Hire one more person for valuation', 'todo', {}],
    ['Let clients see their reports in SamCRM', 'todo', {}],
    ['Book the hall for the January class', 'todo', {}],
    ['Plan the office Diwali dinner', 'done', {}]
  ]
  goals.forEach(([title, status, more], i) =>
    add('goals', `g${i}`, {
      title,
      status,
      description:
        i === 0
          ? 'The course has eight lessons of 45 minutes and starts on 18 January 2027. Tara teaches lessons 1 to 4.'
          : '',
      owner_id: pick(users),
      ...more
    })
  )
  const notes = [
    'Met the client on site. They want 3BHK flats only and will decide before 15 January 2027.',
    'Client agreed to pay half before the work and half with the report.',
    'The plot lies in the flood zone, so the ground floor cannot be sold. login: admin password: Lotus@2026',
    'Asha will do the site visits here, Rohan writes the report.',
    'Client asked for a second report with offices instead of flats. Price for that: 40,000 rupees.'
  ]
  notes.forEach((content, i) =>
    add('notes', `n${i}`, {
      entity_type: 'project',
      entity_id: projects[i * 7],
      title: '',
      content
    })
  )
  return entries
}
