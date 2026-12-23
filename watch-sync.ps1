# watch-sync.ps1 - Instant debounced mirror from workspace to D:\acciojob

param(
    [string]$Source = (Split-Path -Parent $MyInvocation.MyCommand.Path),
    [string]$Destination = "D:\acciojob",
    [int]$DebounceMs = 800
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $Destination)) {
    New-Item -ItemType Directory -Path $Destination -Force | Out-Null
}

function Invoke-Mirror {
    robocopy $Source $Destination /MIR /XD node_modules .git .next dist build .claude-sync /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) {
        Write-Warning "robocopy reported exit code $LASTEXITCODE"
    } else {
        Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Mirrored $Source -> $Destination" -ForegroundColor Green
    }
}

$syncState = [hashtable]::Synchronized(@{
    Pending        = $false
    LastEventAt    = [DateTime]::MinValue
    IgnoredPattern = '[\\/](\.git|node_modules|\.next|dist|build|\.claude-sync)([\\/]|$)'
})

Invoke-Mirror
Write-Host "Watching $Source for changes (Ctrl+C to stop)..." -ForegroundColor Cyan

$watcher = New-Object System.IO.FileSystemWatcher
$watcher.Path = $Source
$watcher.IncludeSubdirectories = $true
$watcher.NotifyFilter = [System.IO.NotifyFilters]'FileName, DirectoryName, LastWrite'
$watcher.EnableRaisingEvents = $true

$onEvent = {
    $state = $Event.MessageData
    if ($Event.SourceEventArgs.FullPath -match $state.IgnoredPattern) { return }
    $state.LastEventAt = [DateTime]::UtcNow
    $state.Pending = $true
}

$handlers = @(
    Register-ObjectEvent $watcher Changed -Action $onEvent -MessageData $syncState
    Register-ObjectEvent $watcher Created -Action $onEvent -MessageData $syncState
    Register-ObjectEvent $watcher Deleted -Action $onEvent -MessageData $syncState
    Register-ObjectEvent $watcher Renamed -Action $onEvent -MessageData $syncState
)

try {
    while ($true) {
        Start-Sleep -Milliseconds 250
        if ($syncState.Pending -and (([DateTime]::UtcNow - $syncState.LastEventAt).TotalMilliseconds -ge $DebounceMs)) {
            $syncState.Pending = $false
            Invoke-Mirror
        }
    }
} finally {
    foreach ($h in $handlers) { Unregister-Event -SubscriptionId $h.Id -ErrorAction SilentlyContinue }
    $watcher.Dispose()
}
