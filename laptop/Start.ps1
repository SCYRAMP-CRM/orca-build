[CmdletBinding()]
param(
    [switch] $NoBrowser,
    [ValidateRange(0, 65535)]
    [int] $Port = 16788,
    [ValidateNotNullOrEmpty()]
    [string] $ProfilePath = (Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'OrcaLaptopBuild\profile')
)

$ErrorActionPreference = 'Stop'

$orcaOutput = Join-Path $PSScriptRoot 'out'
$orcaServerRoot = Join-Path $orcaOutput 'orcad'
$orcaWebRoot = Join-Path $orcaOutput 'web'
$orcaServer = Join-Path $orcaServerRoot 'orcad-server.js'
$orcaNodeMarker = Join-Path $orcaServerRoot '.runtime-node'

foreach ($orcaRequiredFile in @($orcaServer, $orcaNodeMarker, (Join-Path $orcaWebRoot 'web-index.html'))) {
    if (!(Test-Path -LiteralPath $orcaRequiredFile -PathType Leaf)) {
        throw "Orca Build is incomplete. Missing file $orcaRequiredFile"
    }
}

$orcaNodeDigest = (Get-Content -LiteralPath $orcaNodeMarker -Raw).Trim()
if ($orcaNodeDigest -notmatch '\A[a-f0-9]{64}\z') {
    throw 'The Orca Build runtime marker is invalid.'
}
$orcaNode = Join-Path $orcaOutput "runtimes\node-$orcaNodeDigest\node.exe"
if (!(Test-Path -LiteralPath $orcaNode -PathType Leaf)) {
    throw "Orca Build is incomplete. Missing runtime $orcaNode"
}

$orcaProfile = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($ProfilePath)
$orcaPreviousProfile = $env:ORCA_USER_DATA
$orcaCanOpenBrowser = !$NoBrowser -and $env:ORCA_BACKGROUND_LAUNCH -ne '1'
$orcaServeArgs = @('--json', '--bind', '127.0.0.1', '--port', $Port.ToString(), '--refuse-public', '--pairing-address', '127.0.0.1', '--web-client-root', $orcaWebRoot)

try {
    $env:ORCA_USER_DATA = $orcaProfile
    & $orcaNode $orcaServer @orcaServeArgs | ForEach-Object {
        try {
            $orcaReady = ConvertFrom-Json -InputObject $_ -ErrorAction Stop
        } catch {
            return
        }
        if ($orcaReady.type -ne 'orca_server_ready') {
            return
        }

        $orcaEndpoint = $null
        if (![Uri]::TryCreate([string] $orcaReady.boundEndpoint, [UriKind]::Absolute, [ref] $orcaEndpoint) -or
            $orcaEndpoint.Host -ne '127.0.0.1' -or $orcaEndpoint.Port -le 0) {
            throw 'Orca did not report a valid loopback address.'
        }

        Write-Host "Orca Build is running at http://127.0.0.1:$($orcaEndpoint.Port)/orca"
        if ($orcaCanOpenBrowser) {
            $orcaBrowserUri = $null
            if ([Uri]::TryCreate([string] $orcaReady.pairing.webClientUrl, [UriKind]::Absolute, [ref] $orcaBrowserUri) -and
                $orcaBrowserUri.Scheme -eq 'http' -and $orcaBrowserUri.Host -eq '127.0.0.1' -and
                $orcaBrowserUri.Port -eq $orcaEndpoint.Port -and $orcaBrowserUri.Fragment.StartsWith('#pairing=')) {
                try {
                    Start-Process -FilePath $orcaBrowserUri.AbsoluteUri -ErrorAction Stop
                } catch {
                    Write-Warning 'Could not open the browser. Start Orca again from a session that can open your browser.'
                }
            } else {
                Write-Warning 'Orca did not provide a local browser pairing link.'
            }
        }
    }
    if ($LASTEXITCODE -ne 0) {
        throw "Orca stopped with exit code $LASTEXITCODE."
    }
} finally {
    $env:ORCA_USER_DATA = $orcaPreviousProfile
}
