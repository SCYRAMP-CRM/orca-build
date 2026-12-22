import type { ComparisonTopic } from './moving-parts-topic'

export const architectureTopics: readonly ComparisonTopic[] = [
  {
    id: 'layers',
    title: (t) => t('web.movingParts.compare.layers.title', 'Application layers'),
    content: (t) => ({
      note: t(
        'web.movingParts.compare.layers.note',
        'The application and CRM can stay the same when the connection method changes.'
      ),
      columns: [
        t('web.movingParts.compare.columns.layer', 'Layer'),
        t('web.movingParts.compare.columns.technology', 'Technology'),
        t('web.movingParts.compare.columns.purpose', 'Purpose')
      ],
      rows: [
        [
          t('web.movingParts.compare.layers.application.name', 'Application'),
          t('web.movingParts.compare.layers.application.technology', 'Orca'),
          t(
            'web.movingParts.compare.layers.application.purpose',
            'Chats, floors, bots and execution'
          )
        ],
        [
          t('web.movingParts.compare.layers.communication.name', 'Communication'),
          t('web.movingParts.compare.layers.communication.technology', 'AWS messaging and WebRTC'),
          t(
            'web.movingParts.compare.layers.communication.purpose',
            'Presence, messages and peer transfers for Serverless'
          )
        ],
        [
          t('web.movingParts.compare.layers.privateNetworking.name', 'Private networking'),
          t('web.movingParts.compare.layers.privateNetworking.technology', 'Headscale and clients'),
          t(
            'web.movingParts.compare.layers.privateNetworking.purpose',
            'Existing services and private connections for the Headscale option'
          )
        ]
      ]
    })
  },
  {
    id: 'roles',
    title: (t) => t('web.movingParts.compare.roles.title', 'Responsibilities'),
    content: (t) => ({
      note: t(
        'web.movingParts.compare.roles.note',
        'This example shows how a Headscale deployment could divide the work. The network choice remains open.'
      ),
      columns: [
        t('web.movingParts.compare.columns.responsibility', 'Responsibility'),
        t('web.movingParts.compare.columns.proposedOwner', 'Proposed owner')
      ],
      rows: [
        [
          t('web.movingParts.compare.roles.authentication.name', 'Authentication'),
          t('web.movingParts.compare.roles.authentication.proposedOwner', 'Existing AWS CRM')
        ],
        [
          t('web.movingParts.compare.roles.aiSubscriptions.name', 'AI subscriptions'),
          t(
            'web.movingParts.compare.roles.aiSubscriptions.proposedOwner',
            'CRM assignments and provider sign-in'
          )
        ],
        [
          t('web.movingParts.compare.roles.deviceOwnership.name', 'Device ownership'),
          t(
            'web.movingParts.compare.roles.deviceOwnership.proposedOwner',
            'CRM user and device registry'
          )
        ],
        [
          t('web.movingParts.compare.roles.privateNetworking.name', 'Private networking'),
          t(
            'web.movingParts.compare.roles.privateNetworking.proposedOwner',
            'Headscale and enrolled clients'
          )
        ],
        [
          t('web.movingParts.compare.roles.applicationPresence.name', 'Application presence'),
          t('web.movingParts.compare.roles.applicationPresence.proposedOwner', 'Orca heartbeat')
        ],
        [
          t('web.movingParts.compare.roles.chatsAndAgents.name', 'Chats and agents'),
          t(
            'web.movingParts.compare.roles.chatsAndAgents.proposedOwner',
            'Orca on the selected computer'
          )
        ],
        [
          t('web.movingParts.compare.roles.remoteDesktop.name', 'Remote desktop'),
          t(
            'web.movingParts.compare.roles.remoteDesktop.proposedOwner',
            'Native RDP on supported hosts'
          )
        ],
        [
          t('web.movingParts.compare.roles.fileTransfers.name', 'File transfers'),
          t('web.movingParts.compare.roles.fileTransfers.proposedOwner', 'Permitted network tools')
        ],
        [
          t('web.movingParts.compare.roles.storage.name', 'Storage'),
          t(
            'web.movingParts.compare.roles.storage.proposedOwner',
            'Local on the execution PC initially'
          )
        ],
        [
          t('web.movingParts.compare.roles.synchronization.name', 'Synchronization'),
          t(
            'web.movingParts.compare.roles.synchronization.proposedOwner',
            'Chat sync in Christopher Step 6; other sync optional later, with consent'
          )
        ]
      ]
    })
  }
]
