import type { ComparisonTopic } from './moving-parts-topic'

export const accessTopics: readonly ComparisonTopic[] = [
  {
    id: 'transfers',
    title: (t) => t('web.movingParts.compare.transfers.title', 'File transfers'),
    content: (t) => ({
      note: t(
        'web.movingParts.compare.transfers.note',
        'A one-time transfer copies the chosen file. Continuous folder sync stays off. Only temporary storage supports delivery after the sender disconnects.'
      ),
      columns: [
        t('web.movingParts.compare.columns.requirement', 'Requirement'),
        t('web.movingParts.compare.columns.headscale', 'Headscale'),
        t('web.movingParts.compare.columns.webrtc', 'WebRTC'),
        t('web.movingParts.compare.columns.amazonS3', 'Amazon S3')
      ],
      rows: [
        [
          t('web.movingParts.compare.transfers.transferMethod.name', 'Transfer method'),
          t('web.movingParts.compare.transfers.transferMethod.headscale', 'Private network tools'),
          t('web.movingParts.compare.transfers.transferMethod.webrtc', 'Orca data channel'),
          t('web.movingParts.compare.transfers.transferMethod.amazonS3', 'Upload and download')
        ],
        [
          t('web.movingParts.compare.transfers.directPcToPc.name', 'Direct PC to PC'),
          t('web.movingParts.compare.transfers.directPcToPc.headscale', 'When reachable'),
          t('web.movingParts.compare.transfers.directPcToPc.webrtc', 'When reachable'),
          t('web.movingParts.compare.transfers.directPcToPc.amazonS3', 'Via S3')
        ],
        [
          t('web.movingParts.compare.transfers.cloudFileStorage.name', 'Cloud file storage'),
          t('web.movingParts.compare.transfers.cloudFileStorage.headscale', 'Unnecessary'),
          t('web.movingParts.compare.transfers.cloudFileStorage.webrtc', 'Unnecessary'),
          t('web.movingParts.compare.transfers.cloudFileStorage.amazonS3', 'Temporary object')
        ],
        [
          t(
            'web.movingParts.compare.transfers.bothPcsOnlineTogether.name',
            'Both PCs online together'
          ),
          t(
            'web.movingParts.compare.transfers.bothPcsOnlineTogether.headscale',
            'Required for a live transfer'
          ),
          t('web.movingParts.compare.transfers.bothPcsOnlineTogether.webrtc', 'Required'),
          t('web.movingParts.compare.transfers.bothPcsOnlineTogether.amazonS3', 'Optional')
        ],
        [
          t('web.movingParts.compare.transfers.fallback.name', 'Fallback'),
          t('web.movingParts.compare.transfers.fallback.headscale', 'DERP relay'),
          t('web.movingParts.compare.transfers.fallback.webrtc', 'TURN relay'),
          t('web.movingParts.compare.transfers.fallback.amazonS3', 'Retry download')
        ],
        [
          t('web.movingParts.compare.transfers.hosting.name', 'Hosting'),
          t('web.movingParts.compare.transfers.hosting.headscale', 'Self-hosted controller'),
          t('web.movingParts.compare.transfers.hosting.webrtc', 'Managed signaling and relay'),
          t('web.movingParts.compare.transfers.hosting.amazonS3', 'Managed AWS storage')
        ],
        [
          t('web.movingParts.compare.transfers.privateNetwork.name', 'Private network'),
          t('web.movingParts.compare.transfers.privateNetwork.headscale', 'Included'),
          t('web.movingParts.compare.transfers.privateNetwork.webrtc', 'Optional'),
          t('web.movingParts.compare.transfers.privateNetwork.amazonS3', 'Optional')
        ],
        [
          t('web.movingParts.compare.transfers.bestFit.name', 'Best fit'),
          t(
            'web.movingParts.compare.transfers.bestFit.headscale',
            'Existing tools on enrolled PCs'
          ),
          t('web.movingParts.compare.transfers.bestFit.webrtc', 'Live transfer inside Orca'),
          t('web.movingParts.compare.transfers.bestFit.amazonS3', 'Recipient is offline')
        ]
      ]
    })
  },
  {
    id: 'desktop',
    title: (t) => t('web.movingParts.compare.desktop.title', 'Remote desktop'),
    content: (t) => ({
      note: t(
        'web.movingParts.compare.desktop.note',
        'Native RDP uses Windows Remote Desktop. A WebRTC viewer would require screen capture and authorized input handling in Orca.'
      ),
      columns: [
        t('web.movingParts.compare.columns.capability', 'Capability'),
        t('web.movingParts.compare.columns.nativeRdpOverHeadscale', 'Native RDP over Headscale'),
        t('web.movingParts.compare.columns.serverlessWithWebrtc', 'Serverless with WebRTC')
      ],
      rows: [
        [
          t('web.movingParts.compare.desktop.viewTheDesktop.name', 'View the desktop'),
          t(
            'web.movingParts.compare.desktop.viewTheDesktop.nativeRdpOverHeadscale',
            'Use an RDP client'
          ),
          t(
            'web.movingParts.compare.desktop.viewTheDesktop.serverlessWithWebrtc',
            'Stream the screen'
          )
        ],
        [
          t('web.movingParts.compare.desktop.keyboardAndMouse.name', 'Keyboard and mouse'),
          t(
            'web.movingParts.compare.desktop.keyboardAndMouse.nativeRdpOverHeadscale',
            'Handled by RDP'
          ),
          t(
            'web.movingParts.compare.desktop.keyboardAndMouse.serverlessWithWebrtc',
            'Build native input controls'
          )
        ],
        [
          t('web.movingParts.compare.desktop.fileTransfer.name', 'File transfer'),
          t(
            'web.movingParts.compare.desktop.fileTransfer.nativeRdpOverHeadscale',
            'Client and policy dependent'
          ),
          t(
            'web.movingParts.compare.desktop.fileTransfer.serverlessWithWebrtc',
            'Build a data channel transfer'
          )
        ],
        [
          t('web.movingParts.compare.desktop.windowsHomeAsHost.name', 'Windows Home as host'),
          t(
            'web.movingParts.compare.desktop.windowsHomeAsHost.nativeRdpOverHeadscale',
            'Unsupported by Windows RDP'
          ),
          t(
            'web.movingParts.compare.desktop.windowsHomeAsHost.serverlessWithWebrtc',
            'Possible with a native host'
          )
        ],
        [
          t('web.movingParts.compare.desktop.otherPlatforms.name', 'Other platforms'),
          t(
            'web.movingParts.compare.desktop.otherPlatforms.nativeRdpOverHeadscale',
            'Depends on host and client'
          ),
          t(
            'web.movingParts.compare.desktop.otherPlatforms.serverlessWithWebrtc',
            'Implement each host platform'
          )
        ],
        [
          t('web.movingParts.compare.desktop.serverOperations.name', 'Server operations'),
          t(
            'web.movingParts.compare.desktop.serverOperations.nativeRdpOverHeadscale',
            'Run a network controller'
          ),
          t(
            'web.movingParts.compare.desktop.serverOperations.serverlessWithWebrtc',
            'Use managed signaling and relay'
          )
        ],
        [
          t('web.movingParts.compare.desktop.embedInOrca.name', 'Embed in Orca'),
          t(
            'web.movingParts.compare.desktop.embedInOrca.nativeRdpOverHeadscale',
            'Separate integration'
          ),
          t('web.movingParts.compare.desktop.embedInOrca.serverlessWithWebrtc', 'Custom viewer')
        ],
        [
          t('web.movingParts.compare.desktop.effortForWindowsPcs.name', 'Effort for Windows PCs'),
          t(
            'web.movingParts.compare.desktop.effortForWindowsPcs.nativeRdpOverHeadscale',
            'Lower with an existing client'
          ),
          t(
            'web.movingParts.compare.desktop.effortForWindowsPcs.serverlessWithWebrtc',
            'Higher for a complete viewer'
          )
        ]
      ]
    })
  },
  {
    id: 'services',
    title: (t) => t('web.movingParts.compare.services.title', 'Remote tools and services'),
    content: (t) => ({
      note: t(
        'web.movingParts.compare.services.note',
        'A network connection lets clients reach a service. The service must be running, and the user still needs permission.'
      ),
      columns: [
        t('web.movingParts.compare.columns.task', 'Task'),
        t('web.movingParts.compare.columns.serverless', 'Serverless'),
        t('web.movingParts.compare.columns.headscale', 'Headscale')
      ],
      rows: [
        [
          t('web.movingParts.compare.services.terminal.name', 'Terminal'),
          t('web.movingParts.compare.services.terminal.serverless', 'Integrate a remote terminal'),
          t('web.movingParts.compare.services.terminal.headscale', 'Use an existing SSH service')
        ],
        [
          t('web.movingParts.compare.services.developmentServer.name', 'Development server'),
          t(
            'web.movingParts.compare.services.developmentServer.serverless',
            'Build an app preview or proxy'
          ),
          t(
            'web.movingParts.compare.services.developmentServer.headscale',
            'Open the permitted private address'
          )
        ],
        [
          t('web.movingParts.compare.services.sharedFolder.name', 'Shared folder'),
          t(
            'web.movingParts.compare.services.sharedFolder.serverless',
            'Add file browsing and transfers'
          ),
          t(
            'web.movingParts.compare.services.sharedFolder.headscale',
            'Use an existing network share'
          )
        ],
        [
          t('web.movingParts.compare.services.remoteGpuOrModel.name', 'Remote GPU or model'),
          t(
            'web.movingParts.compare.services.remoteGpuOrModel.serverless',
            'Integrate an authorized job runner'
          ),
          t(
            'web.movingParts.compare.services.remoteGpuOrModel.headscale',
            'Reach a permitted model endpoint'
          )
        ],
        [
          t('web.movingParts.compare.services.remoteAgent.name', 'Remote agent'),
          t(
            'web.movingParts.compare.services.remoteAgent.serverless',
            'Build agent dispatch and results'
          ),
          t(
            'web.movingParts.compare.services.remoteAgent.headscale',
            'Use Orca dispatch over the private link'
          )
        ],
        [
          t('web.movingParts.compare.services.typicalUser.name', 'Typical user'),
          t('web.movingParts.compare.services.typicalUser.serverless', 'CRM user with Orca only'),
          t(
            'web.movingParts.compare.services.typicalUser.headscale',
            'Developer with several enrolled PCs'
          )
        ]
      ]
    })
  }
]
