import type { ComparisonTopic } from './moving-parts-topic'

export const projectsTopics: readonly ComparisonTopic[] = [
  {
    id: 'sync',
    title: (t) => t('web.storage.syncTitle', 'Google Drive and sync'),
    content: (t) => ({
      note: t(
        'web.storage.syncNote',
        'Both modes include Google Drive. Christopher plans chat sync to Drive in Steps 6 and 7. Agentic would add device status and floor references. Other file sync is optional and off by default.'
      ),
      columns: [
        t('web.movingParts.compare.columns.data', 'Data'),
        t('web.movingParts.compare.columns.christopher', 'Christopher'),
        t('web.movingParts.compare.columns.agentic', 'Agentic')
      ],
      rows: [
        [
          t('web.movingParts.compare.sync.devicePresence.name', 'Device presence'),
          t('web.movingParts.compare.sync.devicePresence.christopher', 'This PC only'),
          t('web.movingParts.compare.sync.devicePresence.agentic', 'Status for permitted devices')
        ],
        [
          t('web.movingParts.compare.sync.projectList.name', 'Floor list'),
          t('web.movingParts.compare.sync.projectList.christopher', 'Local'),
          t('web.movingParts.compare.sync.projectList.agentic', 'Shared directory of references')
        ],
        [
          t('web.movingParts.compare.sync.chatHistory.name', 'Chat history'),
          t('web.movingParts.compare.sync.chatHistory.christopher', 'Local, or local and synced'),
          t('web.movingParts.compare.sync.chatHistory.agentic', 'Local, or local and synced')
        ],
        [
          t('web.movingParts.compare.sync.botMemory.name', 'Bot memory'),
          t('web.movingParts.compare.sync.botMemory.christopher', 'Local'),
          t('web.movingParts.compare.sync.botMemory.agentic', 'On Drive, with a local copy')
        ],
        [
          t('web.movingParts.compare.sync.documents.name', 'Documents'),
          t('web.movingParts.compare.sync.documents.christopher', 'Local'),
          t('web.movingParts.compare.sync.documents.agentic', 'Optional sync later')
        ],
        [
          t('web.movingParts.compare.sync.attachments.name', 'Attachments'),
          t('web.movingParts.compare.sync.attachments.christopher', 'Local'),
          t('web.movingParts.compare.sync.attachments.agentic', 'Selected files only')
        ],
        [
          t('web.movingParts.compare.sync.settings.name', 'Settings'),
          t('web.movingParts.compare.sync.settings.christopher', 'Local'),
          t('web.movingParts.compare.sync.settings.agentic', 'Optional sync later')
        ],
        [
          t('web.movingParts.compare.sync.providerCredentials.name', 'Provider credentials'),
          t('web.movingParts.compare.sync.providerCredentials.christopher', 'Never synced'),
          t('web.movingParts.compare.sync.providerCredentials.agentic', 'Never synced')
        ]
      ]
    })
  },
  {
    id: 'projects',
    title: (t) => t('web.movingParts.compare.projects.title', 'Floors and devices'),
    content: (t) => ({
      note: t(
        'web.movingParts.compare.projects.note',
        'Both views open the same conversations. One floor can span devices and one device can run several floors.'
      ),
      columns: [
        t('web.movingParts.compare.columns.projectsView', 'Floors view'),
        t('web.movingParts.compare.columns.devicesView', 'Devices view')
      ],
      rows: [
        [
          t(
            'web.movingParts.compare.projects.project1Chat1Device1.name',
            'Floor 1 → Chat 1 · Device 1'
          ),
          t(
            'web.movingParts.compare.projects.project1Chat1Device1.devicesView',
            'Device 1 → Floor 1 → Chat 1'
          )
        ],
        [
          t(
            'web.movingParts.compare.projects.project1Chat2Device2.name',
            'Floor 1 → Chat 2 · Device 2'
          ),
          t(
            'web.movingParts.compare.projects.project1Chat2Device2.devicesView',
            'Device 2 → Floor 1 → Chat 2'
          )
        ],
        [
          t(
            'web.movingParts.compare.projects.project2Chat3Device1.name',
            'Floor 2 → Chat 3 · Device 1'
          ),
          t(
            'web.movingParts.compare.projects.project2Chat3Device1.devicesView',
            'Device 1 → Floor 2 → Chat 3'
          )
        ]
      ]
    })
  },
  {
    id: 'floors-crm',
    title: (t) => t('web.movingParts.compare.floorsCrm.title', 'Floors and CRM Projects'),
    content: (t) => ({
      note: t(
        'web.movingParts.compare.floorsCrm.note',
        'A Floor groups chats and the bots assigned to it in Orca. A CRM Project is a business record in SamCRM. They are two kinds of record with their own ids, and Orca never matches them by name.'
      ),
      columns: [
        t('web.movingParts.compare.floorsCrm.columns.question', 'Question'),
        t('web.movingParts.compare.floorsCrm.columns.floor', 'Floor'),
        t('web.movingParts.compare.floorsCrm.columns.crmProject', 'CRM Project')
      ],
      rows: [
        [
          t('web.movingParts.compare.floorsCrm.what.name', 'What it is'),
          t(
            'web.movingParts.compare.floorsCrm.what.floor',
            'Groups chats and assigned bots in Orca. Older versions call it a Project.'
          ),
          t(
            'web.movingParts.compare.floorsCrm.what.crm',
            'A business project in SamCRM, with tasks, files and members.'
          )
        ],
        [
          t('web.movingParts.compare.floorsCrm.stored.name', 'Where it is stored'),
          t(
            'web.movingParts.compare.floorsCrm.stored.floor',
            'In the Orca profile on each computer, with its chats.'
          ),
          t(
            'web.movingParts.compare.floorsCrm.stored.crm',
            'In the CRM database, through the SamCRM backend.'
          )
        ],
        [
          t('web.movingParts.compare.floorsCrm.id.name', 'Id'),
          t(
            'web.movingParts.compare.floorsCrm.id.floor',
            'Keeps its old Project id. Renaming creates no new id.'
          ),
          t('web.movingParts.compare.floorsCrm.id.crm', 'The CRM Project id, not changed.')
        ],
        [
          t('web.movingParts.compare.floorsCrm.link.name', 'How they connect'),
          t(
            'web.movingParts.compare.floorsCrm.link.floor',
            'Planned as a stored pair of ids. Today the CRM chat-name record carries only the Floor’s name text.'
          ),
          t(
            'web.movingParts.compare.floorsCrm.link.crm',
            'The same pair, kept on the CRM side. No change to SamCRM is made by the rename.'
          )
        ],
        [
          t('web.movingParts.compare.floorsCrm.older.name', 'Older versions'),
          t(
            'web.movingParts.compare.floorsCrm.older.floor',
            'Older Orca versions and phones still say Project. The Floor name is accepted next to it.'
          ),
          t('web.movingParts.compare.floorsCrm.older.crm', 'Not affected.')
        ]
      ]
    })
  },
  {
    id: 'bots',
    title: (t) => t('web.movingParts.compare.bots.title', 'Bots across floors'),
    content: (t) => ({
      note: t(
        'web.movingParts.compare.bots.note',
        'One template, two personal instances, three distinct floors and four links. Each person has their own conversation for Site B.'
      ),
      columns: [
        t('web.movingParts.compare.columns.template', 'Template'),
        t('web.movingParts.compare.columns.crmUser', 'CRM user'),
        t('web.movingParts.compare.columns.personalInstance', 'Personal instance'),
        t('web.movingParts.compare.columns.linkedProjects', 'Linked floors')
      ],
      rows: [
        [
          t('web.movingParts.compare.bots.asha.name', 'Feasibility Bot'),
          t('web.movingParts.compare.bots.asha.crmUser', 'Asha'),
          t('web.movingParts.compare.bots.asha.personalInstance', 'Asha’s Feasibility Bot'),
          t('web.movingParts.compare.bots.asha.linkedProjects', 'Site A, Site B')
        ],
        [
          t('web.movingParts.compare.bots.ravi.name', 'Feasibility Bot'),
          t('web.movingParts.compare.bots.ravi.crmUser', 'Ravi'),
          t('web.movingParts.compare.bots.ravi.personalInstance', 'Ravi’s Feasibility Bot'),
          t('web.movingParts.compare.bots.ravi.linkedProjects', 'Site B, Site C')
        ]
      ]
    })
  },
  {
    id: 'bot-model',
    title: (t) => t('web.movingParts.compare.botModel.title', 'Bot relationships'),
    content: (t) => ({
      note: t(
        'web.movingParts.compare.botModel.note',
        'The proposed PostgreSQL model counts active instances, distinct projects and project links separately for each template.'
      ),
      columns: [
        t('web.movingParts.compare.columns.table', 'Table'),
        t('web.movingParts.compare.columns.oneRecord', 'One record'),
        t('web.movingParts.compare.columns.keyDetails', 'Key details')
      ],
      rows: [
        [
          'bot_templates',
          t('web.movingParts.compare.botModel.botTemplates.oneRecord', 'A reusable definition'),
          t(
            'web.movingParts.compare.botModel.botTemplates.keyDetails',
            'Organization, creator, visibility and published version'
          )
        ],
        [
          'bot_instances',
          t('web.movingParts.compare.botModel.botInstances.oneRecord', 'A personal installation'),
          t(
            'web.movingParts.compare.botModel.botInstances.keyDetails',
            'CRM user, template and pinned version. Reopening reuses the active instance.'
          )
        ],
        [
          'bot_projects',
          t('web.movingParts.compare.botModel.botProjects.oneRecord', 'A project link'),
          t(
            'web.movingParts.compare.botModel.botProjects.keyDetails',
            'Instance, project, memory reference and creator of the link. One active link per pair.'
          )
        ]
      ]
    })
  },
  {
    id: 'sessions',
    title: (t) => t('web.movingParts.compare.sessions.title', 'Versions and sessions'),
    content: (t) => ({
      note: t(
        'web.movingParts.compare.sessions.note',
        'The proposed records link a chat to its runs. Drive segments apply only to synced chats.'
      ),
      columns: [
        t('web.movingParts.compare.columns.table', 'Table'),
        t('web.movingParts.compare.columns.purpose', 'Purpose')
      ],
      rows: [
        [
          'bot_template_versions',
          t(
            'web.movingParts.compare.sessions.botTemplateVersions.purpose',
            'Keep each published revision of instructions, capabilities and defaults.'
          )
        ],
        [
          'agent_sessions',
          t(
            'web.movingParts.compare.sessions.agentSessions.purpose',
            'Identify one conversation and its owner, project and bot instance.'
          )
        ],
        [
          'agent_runs',
          t(
            'web.movingParts.compare.sessions.agentRuns.purpose',
            'Link each Claude or Codex run and its native session to the conversation.'
          )
        ],
        [
          'session_segments',
          t(
            'web.movingParts.compare.sessions.sessionSegments.purpose',
            'Track optional ordered JSONL batches, file references and checksums without duplicating history.'
          )
        ]
      ]
    })
  }
]
