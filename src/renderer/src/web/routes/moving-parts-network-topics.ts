import type { ComparisonTopic } from './moving-parts-topic'

export const networkTopics: readonly ComparisonTopic[] = [
  {
    id: 'network',
    title: (t) => t('web.movingParts.compare.network.title', 'Serverless vs Headscale'),
    content: (t) => ({
      note: t(
        'web.movingParts.compare.network.note',
        'Both options can use the same AWS CRM backend. The main difference is how Orca reaches another computer.'
      ),
      columns: [
        t('web.movingParts.compare.columns.capability', 'Capability'),
        t('web.movingParts.compare.columns.serverless', 'Serverless'),
        t('web.movingParts.compare.columns.headscale', 'Headscale')
      ],
      rows: [
        [
          t('web.movingParts.compare.network.privateNetwork.name', 'Private network'),
          t(
            'web.movingParts.compare.network.privateNetwork.serverless',
            'Orca connects its own apps'
          ),
          t(
            'web.movingParts.compare.network.privateNetwork.headscale',
            'Enrolled devices share a private network'
          )
        ],
        [
          t('web.movingParts.compare.network.softwareOnEachPc.name', 'Software on each PC'),
          t('web.movingParts.compare.network.softwareOnEachPc.serverless', 'Orca only'),
          t(
            'web.movingParts.compare.network.softwareOnEachPc.headscale',
            'Orca and a Tailscale client'
          )
        ],
        [
          t('web.movingParts.compare.network.serverToOperate.name', 'Server to operate'),
          t('web.movingParts.compare.network.serverToOperate.serverless', 'AWS manages messaging'),
          t(
            'web.movingParts.compare.network.serverToOperate.headscale',
            'Host the Headscale controller'
          )
        ],
        [
          t('web.movingParts.compare.network.deviceDiscovery.name', 'Device discovery'),
          t(
            'web.movingParts.compare.network.deviceDiscovery.serverless',
            'Orca registers each installation'
          ),
          t(
            'web.movingParts.compare.network.deviceDiscovery.headscale',
            'Match enrolled devices to CRM users'
          )
        ],
        [
          t('web.movingParts.compare.network.orcaOnlineStatus.name', 'Orca online status'),
          t('web.movingParts.compare.network.orcaOnlineStatus.serverless', 'Orca reports activity'),
          t(
            'web.movingParts.compare.network.orcaOnlineStatus.headscale',
            'Orca reports activity even on a connected PC'
          )
        ],
        [
          t('web.movingParts.compare.network.crossComputerChat.name', 'Cross-computer chat'),
          t(
            'web.movingParts.compare.network.crossComputerChat.serverless',
            'Route messages through AWS'
          ),
          t(
            'web.movingParts.compare.network.crossComputerChat.headscale',
            'Route messages over the private network'
          )
        ],
        [
          t('web.movingParts.compare.network.fileTransfers.name', 'File transfers'),
          t(
            'web.movingParts.compare.network.fileTransfers.serverless',
            'WebRTC or temporary S3 storage'
          ),
          t(
            'web.movingParts.compare.network.fileTransfers.headscale',
            'Compatible file tools or an Orca transfer'
          )
        ],
        [
          t('web.movingParts.compare.network.directConnection.name', 'Direct connection'),
          t('web.movingParts.compare.network.directConnection.serverless', 'Possible with WebRTC'),
          t('web.movingParts.compare.network.directConnection.headscale', 'Possible between peers')
        ],
        [
          t('web.movingParts.compare.network.privateAddresses.name', 'Private addresses'),
          t(
            'web.movingParts.compare.network.privateAddresses.serverless',
            'No VPN address required'
          ),
          t(
            'web.movingParts.compare.network.privateAddresses.headscale',
            'Private address per device'
          )
        ],
        [
          t('web.movingParts.compare.network.accessRules.name', 'Access rules'),
          t('web.movingParts.compare.network.accessRules.serverless', 'Orca and CRM permissions'),
          t(
            'web.movingParts.compare.network.accessRules.headscale',
            'Network policy plus Orca and CRM permissions'
          )
        ],
        [
          t('web.movingParts.compare.network.bestFit.name', 'Best fit'),
          t('web.movingParts.compare.network.bestFit.serverless', 'Users who only need Orca'),
          t(
            'web.movingParts.compare.network.bestFit.headscale',
            'PCs that also share other services'
          )
        ]
      ]
    })
  },
  {
    id: 'presence',
    title: (t) => t('web.movingParts.compare.presence.title', 'Device detection'),
    content: (t) => ({
      note: t(
        'web.movingParts.compare.presence.note',
        'A PC may be online while Orca is closed. Count each installation once, even with several windows open.'
      ),
      columns: [
        t('web.movingParts.compare.columns.signal', 'Signal'),
        t('web.movingParts.compare.columns.serverless', 'Serverless'),
        t('web.movingParts.compare.columns.headscale', 'Headscale')
      ],
      rows: [
        [
          t('web.movingParts.compare.presence.registration.name', 'Registration'),
          t(
            'web.movingParts.compare.presence.registration.serverless',
            'CRM user and installation ID'
          ),
          t(
            'web.movingParts.compare.presence.registration.headscale',
            'CRM user, installation and network device'
          )
        ],
        [
          t('web.movingParts.compare.presence.orcaRunning.name', 'Orca running'),
          t('web.movingParts.compare.presence.orcaRunning.serverless', 'App heartbeat via AWS'),
          t(
            'web.movingParts.compare.presence.orcaRunning.headscale',
            'App heartbeat over a private connection'
          )
        ],
        [
          t('web.movingParts.compare.presence.statusUpdates.name', 'Status updates'),
          t(
            'web.movingParts.compare.presence.statusUpdates.serverless',
            'Push changes over WebSockets'
          ),
          t(
            'web.movingParts.compare.presence.statusUpdates.headscale',
            'Send app events over the private link'
          )
        ],
        [
          t('web.movingParts.compare.presence.readyForChat.name', 'Ready for chat'),
          t(
            'web.movingParts.compare.presence.readyForChat.serverless',
            'Check access and runtime availability'
          ),
          t(
            'web.movingParts.compare.presence.readyForChat.headscale',
            'Check access and runtime availability'
          )
        ],
        [
          t('web.movingParts.compare.presence.unexpectedDisconnect.name', 'Unexpected disconnect'),
          t(
            'web.movingParts.compare.presence.unexpectedDisconnect.serverless',
            'Expire stale heartbeats'
          ),
          t(
            'web.movingParts.compare.presence.unexpectedDisconnect.headscale',
            'Expire stale heartbeats even if the VPN stays up'
          )
        ],
        [
          t('web.movingParts.compare.presence.firstPilot.name', 'First pilot'),
          t(
            'web.movingParts.compare.presence.firstPilot.serverless',
            'Test status and reconnection'
          ),
          t(
            'web.movingParts.compare.presence.firstPilot.headscale',
            'Test reachability and Orca activity separately'
          )
        ]
      ]
    })
  }
]
