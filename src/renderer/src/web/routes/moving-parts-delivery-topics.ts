import type { ComparisonTopic } from './moving-parts-topic'

export const deliveryTopics: readonly ComparisonTopic[] = [
  {
    id: 'serverless',
    title: (t) => t('web.movingParts.compare.serverless.title', 'Without Headscale'),
    content: (t) => ({
      note: t(
        'web.movingParts.compare.serverless.note',
        'This Agentic option would use managed AWS services. Cross-device features still need work in Orca.'
      ),
      columns: [
        t('web.movingParts.compare.columns.capability', 'Capability'),
        t('web.movingParts.compare.columns.howItWouldWork', 'How it would work')
      ],
      rows: [
        [
          t('web.movingParts.compare.serverless.multipleDevices.name', 'Multiple devices'),
          t(
            'web.movingParts.compare.serverless.multipleDevices.howItWouldWork',
            'Register each installation for the signed-in CRM user.'
          )
        ],
        [
          t(
            'web.movingParts.compare.serverless.onlineAndOfflineStatus.name',
            'Online and offline status'
          ),
          t(
            'web.movingParts.compare.serverless.onlineAndOfflineStatus.howItWouldWork',
            'Update the last active time and push status changes to authorized devices.'
          )
        ],
        [
          t('web.movingParts.compare.serverless.chatAcrossComputers.name', 'Chat across computers'),
          t(
            'web.movingParts.compare.serverless.chatAcrossComputers.howItWouldWork',
            'Use API Gateway WebSockets and Lambda to route messages.'
          )
        ],
        [
          t('web.movingParts.compare.serverless.runChatOnAnotherPc.name', 'Run chat on another PC'),
          t(
            'web.movingParts.compare.serverless.runChatOnAnotherPc.howItWouldWork',
            'An authorized Orca runtime on the selected PC runs the request.'
          )
        ],
        [
          t('web.movingParts.compare.serverless.keepHistoryLocal.name', 'Keep history local'),
          t(
            'web.movingParts.compare.serverless.keepHistoryLocal.howItWouldWork',
            'Save chat history on the PC running the conversation.'
          )
        ],
        [
          t(
            'web.movingParts.compare.serverless.keepProjectFilesLocal.name',
            'Keep project files local'
          ),
          t(
            'web.movingParts.compare.serverless.keepProjectFilesLocal.howItWouldWork',
            'Share project references and transfer only chosen files.'
          )
        ],
        [
          t('web.movingParts.compare.serverless.dedicatedServer.name', 'Dedicated server'),
          t(
            'web.movingParts.compare.serverless.dedicatedServer.howItWouldWork',
            'AWS manages the connections. A relay may carry peer traffic when needed.'
          )
        ],
        [
          t('web.movingParts.compare.serverless.continuousPolling.name', 'Continuous polling'),
          t(
            'web.movingParts.compare.serverless.continuousPolling.howItWouldWork',
            'Clients receive events. Small heartbeats detect lost connections.'
          )
        ]
      ]
    })
  },
  {
    id: 'moving-parts',
    title: (t) => t('web.movingParts.compare.movingParts.title', 'Development and upkeep'),
    content: (t) => ({
      note: t(
        'web.movingParts.compare.movingParts.note',
        'Serverless is a smaller first step for chat. Headscale can save integration work when several existing network tools must work together.'
      ),
      columns: [
        t('web.movingParts.compare.columns.movingPart', 'Moving part'),
        t('web.movingParts.compare.columns.serverless', 'Serverless'),
        t('web.movingParts.compare.columns.headscale', 'Headscale')
      ],
      rows: [
        [
          t('web.movingParts.compare.movingParts.crmLogin.name', 'CRM login'),
          t('web.movingParts.compare.movingParts.crmLogin.serverless', 'Reuse the CRM backend'),
          t('web.movingParts.compare.movingParts.crmLogin.headscale', 'Reuse the CRM backend')
        ],
        [
          t('web.movingParts.compare.movingParts.deviceIdentity.name', 'Device identity'),
          t(
            'web.movingParts.compare.movingParts.deviceIdentity.serverless',
            'Register installations in Orca'
          ),
          t(
            'web.movingParts.compare.movingParts.deviceIdentity.headscale',
            'Enroll clients and match them to Orca'
          )
        ],
        [
          t('web.movingParts.compare.movingParts.appPresence.name', 'App presence'),
          t(
            'web.movingParts.compare.movingParts.appPresence.serverless',
            'Build activity reporting'
          ),
          t('web.movingParts.compare.movingParts.appPresence.headscale', 'Build activity reporting')
        ],
        [
          t('web.movingParts.compare.movingParts.chatRouting.name', 'Chat routing'),
          t('web.movingParts.compare.movingParts.chatRouting.serverless', 'Build message delivery'),
          t('web.movingParts.compare.movingParts.chatRouting.headscale', 'Build message delivery')
        ],
        [
          t('web.movingParts.compare.movingParts.networkSetup.name', 'Network setup'),
          t('web.movingParts.compare.movingParts.networkSetup.serverless', 'Connect through AWS'),
          t(
            'web.movingParts.compare.movingParts.networkSetup.headscale',
            'Enroll each network client'
          )
        ],
        [
          t('web.movingParts.compare.movingParts.peerConnections.name', 'Peer connections'),
          t(
            'web.movingParts.compare.movingParts.peerConnections.serverless',
            'Integrate WebRTC signaling'
          ),
          t(
            'web.movingParts.compare.movingParts.peerConnections.headscale',
            'Use the client connection'
          )
        ],
        [
          t('web.movingParts.compare.movingParts.relayFallback.name', 'Relay fallback'),
          t(
            'web.movingParts.compare.movingParts.relayFallback.serverless',
            'Provision a managed TURN relay'
          ),
          t('web.movingParts.compare.movingParts.relayFallback.headscale', 'Use a DERP relay')
        ],
        [
          t('web.movingParts.compare.movingParts.fileDelivery.name', 'File delivery'),
          t(
            'web.movingParts.compare.movingParts.fileDelivery.serverless',
            'Build transfers or integrate S3'
          ),
          t(
            'web.movingParts.compare.movingParts.fileDelivery.headscale',
            'Reuse file tools where suitable'
          )
        ],
        [
          t('web.movingParts.compare.movingParts.remoteDesktop.name', 'Remote desktop'),
          t(
            'web.movingParts.compare.movingParts.remoteDesktop.serverless',
            'Build screen and input support'
          ),
          t(
            'web.movingParts.compare.movingParts.remoteDesktop.headscale',
            'Launch a compatible RDP client'
          )
        ],
        [
          t('web.movingParts.compare.movingParts.maintenance.name', 'Maintenance'),
          t(
            'web.movingParts.compare.movingParts.maintenance.serverless',
            'Manage AWS services and app logic'
          ),
          t(
            'web.movingParts.compare.movingParts.maintenance.headscale',
            'Maintain policies, upgrades and backups'
          )
        ],
        [
          t('web.movingParts.compare.movingParts.developmentEffort.name', 'Development effort'),
          t(
            'web.movingParts.compare.movingParts.developmentEffort.serverless',
            'Higher for a full remote workspace'
          ),
          t(
            'web.movingParts.compare.movingParts.developmentEffort.headscale',
            'Lower when existing tools fit'
          )
        ],
        [
          t('web.movingParts.compare.movingParts.operatingEffort.name', 'Operating effort'),
          t(
            'web.movingParts.compare.movingParts.operatingEffort.serverless',
            'Fewer servers to manage'
          ),
          t(
            'web.movingParts.compare.movingParts.operatingEffort.headscale',
            'Maintain a controller and device clients'
          )
        ]
      ]
    })
  }
]
