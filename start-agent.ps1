# Shared entry point for a checkout and the standalone distribution.
[CmdletBinding()]
param(
    [Parameter(Position=0)][string]$GameRoot,
    [switch]$BuildOnly,
    [switch]$Steam,
    [switch]$RegisterOnly,
    [switch]$KeepAlive,
    [string]$ClientDir = (Join-Path $env:LOCALAPPDATA 'vic3-api'),
    [string]$UserData = (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Paradox Interactive\Victoria 3')
)
$ErrorActionPreference = 'Stop'
function Find-VictoriaRoot {
    $steamPaths = @(
        (Get-ItemProperty -LiteralPath 'HKCU:\Software\Valve\Steam' -ErrorAction SilentlyContinue).SteamPath
        (Get-ItemProperty -LiteralPath 'HKLM:\SOFTWARE\WOW6432Node\Valve\Steam' -ErrorAction SilentlyContinue).InstallPath
        (Get-ItemProperty -LiteralPath 'HKLM:\SOFTWARE\Valve\Steam' -ErrorAction SilentlyContinue).InstallPath
        "$([Environment]::GetFolderPath('ProgramFilesX86'))\Steam"
        "$env:ProgramFiles\Steam"
    )
    $libraries = foreach ($steam in ($steamPaths | Where-Object { $_ } | Sort-Object -Unique)) {
        $steam
        $vdf = Join-Path $steam 'steamapps\libraryfolders.vdf'
        if (Test-Path -LiteralPath $vdf) {
            foreach ($line in (Get-Content -LiteralPath $vdf -Encoding UTF8)) {
                if ($line -match '^\s*"path"\s+"([^"]+)"') { $Matches[1].Replace('\\','\') }
            }
        }
    }
    $found = foreach ($lib in ($libraries | Sort-Object -Unique)) {
        if (!(Test-Path -LiteralPath $lib -PathType Container)) { continue }
        $apps = Join-Path $lib 'steamapps'
        $dir = 'Victoria 3'
        $manifest = Join-Path $apps 'appmanifest_529340.acf'
        if (Test-Path -LiteralPath $manifest) {
            $raw = Get-Content -LiteralPath $manifest -Raw -Encoding UTF8
            if ($raw -match '"installdir"\s+"([^"\\/]+)"') { $dir = $Matches[1] }
        }
        $candidate = Join-Path $apps "common\$dir"
        if ((Test-Path -LiteralPath "$candidate\binaries\victoria3.exe") -and
            (Test-Path -LiteralPath "$candidate\game\common\goods\00_goods.txt")) {
            (Resolve-Path -LiteralPath $candidate).Path
        }
    }
    $roots = @($found | Sort-Object -Unique)
    if (!$roots.Count) { throw 'Victoria 3 not found in Steam libraries. Supply -GameRoot.' }
    if ($roots.Count -gt 1) { throw "Multiple installations. Choose -GameRoot: $($roots -join ', ')" }
    return $roots[0]
}
if (!$GameRoot) { $GameRoot = Find-VictoriaRoot }
$src = Join-Path $PSScriptRoot 'agent'
if (!(Test-Path -LiteralPath $src -PathType Container)) { $src = $PSScriptRoot }
$root = (Resolve-Path -LiteralPath $GameRoot).Path
if ((Split-Path -Leaf $root) -in @('game','binaries') -and !(Test-Path -LiteralPath "$root\binaries\victoria3.exe")) {
    $root = Split-Path -Parent $root
}
$exe = Join-Path $root 'binaries\victoria3.exe'
$game = Join-Path $root 'game'
Write-Output "Game: $root"
foreach ($required in @($exe,"$game\common\goods\00_goods.txt","$root\launcher\launcher-settings.json","$src\build.mjs","$src\wire.mjs")) {
    if (!(Test-Path -LiteralPath $required -PathType Leaf)) { throw "Missing file: $required" }
}
$version = (Get-Content -LiteralPath "$root\launcher\launcher-settings.json" -Raw -Encoding UTF8 | ConvertFrom-Json).rawVersion
if ($version -notmatch '^1\.15\.') { throw "Unsupported Victoria 3 version: $version" }
$node = (Get-Command node.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
& $node -e "if(process.versions.node.split('.')[0]!=='24')process.exit(1);require('node:sqlite')"
if ($LASTEXITCODE) { throw 'Node.js 24 with built-in SQLite required.' }
function Assert-GameClosed {
    if (Get-Process -Name 'victoria3','Paradox Launcher','dowser' -ErrorAction SilentlyContinue) {
        throw 'Game or launcher is open. Do not terminate it. Resume after it closes.'
    }
}
if (!$BuildOnly) { Assert-GameClosed }
$items = Get-ChildItem -LiteralPath $src -File | Where-Object {
    $_.Name -ne 'update-ops.mjs' -and $_.Name -match '^[a-z][a-z0-9-]*\.mjs$' -or $_.Name -in 'LICENSE','ogas-groups.json','DEPLOY.md','GOVERN.md','COMMANDS.md','README.md','ROADMAP.md','START.md','WORKSHOP.md'
}
$client = [IO.Path]::GetFullPath($ClientDir)
$mod = Join-Path $client 'vic3_local_economy'
$marker = Join-Path $client 'vic3-agent.install.json'
if (Test-Path -LiteralPath "$client\wire.lock") { throw 'Existing wire.lock. Inspect before continuing.' }
if (Test-Path -LiteralPath $client) {
    if (!(Test-Path -LiteralPath $marker)) { throw "Unmanaged destination. Choose an empty new -ClientDir: $client" }
    $state = Get-Content -Raw -LiteralPath $marker -Encoding UTF8 | ConvertFrom-Json
    if ($state.game -ne $root -or $state.version -ne $version) { throw 'Installed game path or version changed. Rebuild in a new directory.' }
    foreach ($item in ($items | Where-Object { $_.Extension -ne '.md' -and $_.Name -ne 'LICENSE' })) {
        $installed = Join-Path $client $item.Name
        if (!(Test-Path -LiteralPath $installed) -or (Get-FileHash -LiteralPath $item.FullName).Hash -ne (Get-FileHash -LiteralPath $installed).Hash) {
            throw "Local client differs from package. Preserve history and upgrade separately: $client"
        }
    }
} else {
    [void](New-Item -ItemType Directory -Path $client)
    foreach ($item in $items) { Copy-Item -LiteralPath $item.FullName -Destination $client }
    Push-Location -LiteralPath $client
    try {
        & $node build.mjs $game
        if ($LASTEXITCODE) { throw "Build failed. Inspect $client before retrying." }
        @{game=$root;version=$version} | ConvertTo-Json | Set-Content -LiteralPath $marker -Encoding UTF8
    } finally { Pop-Location }
}
foreach ($entry in @('gui\ingame_hud.gui','.metadata\metadata.json','common\scripted_guis\vle_controls.txt')) {
    if (!(Test-Path -LiteralPath (Join-Path $mod $entry))) { throw "Incomplete local mod: $entry" }
}
Write-Output "Client: $client"
if ($BuildOnly) { return }
Assert-GameClosed
$env:VIC3_LOG = Join-Path $UserData 'logs\debug.log'
$mods = Join-Path $UserData 'mod'
if (!(Test-Path -LiteralPath $mods)) { [void](New-Item -ItemType Directory -Path $mods) }
$link = Join-Path $mods 'vic3_local_economy'
if (!(Test-Path -LiteralPath $link)) {
    [void](New-Item -ItemType Junction -Path $link -Target $mod)
}
& $node -e "const f=require('node:fs').realpathSync.native;if(f(process.argv[1]).toLowerCase()!==f(process.argv[2]).toLowerCase())process.exit(1)" $link $mod
if ($LASTEXITCODE) { throw "Different local mod already exists at $link. Do not overwrite it." }
Write-Output "Launcher discovery: $link (not confirmation of playset membership)"
Write-Output "VIC3_LOG=$env:VIC3_LOG"
if ($RegisterOnly) { return }
$cfg = Join-Path $UserData 'content_load.json'
if (!(Test-Path -LiteralPath $cfg)) {
    if (!(Test-Path -LiteralPath $UserData)) { [void](New-Item -ItemType Directory -Path $UserData) }
    [IO.File]::WriteAllText((New-Item -ItemType File -Path $cfg).FullName,'{"enabledMods":[],"disabledDLC":[],"enabledUGC":[]}')
}
& $node (Join-Path $client 'playset.mjs') enable --check-duplicates
if ($LASTEXITCODE) { throw 'Cannot enable mod. Inspect content_load.json.' }
function Confirm-ModList {
    & $node -e "const fs=require('node:fs'),real=p=>{try{return fs.realpathSync.native(p).toLowerCase()}catch{return null}},items=JSON.parse(fs.readFileSync(process.argv[1],'utf8').replace(/^\uFEFF/,'')).enabledMods;if(!items.some(m=>real(m.path)===real(process.argv[2])))process.exit(1)" $cfg $mod
    if ($LASTEXITCODE) { throw "Mod missing from $cfg after launch. Check the launcher's active playset. Do not rewrite settings while running." }
}
if ($Steam) {
    Write-Output 'In Paradox Launcher, add Victoria 3 Local Economy to the ACTIVE playset, enable it, then Play. Waiting up to 5 minutes.'
    Start-Process -FilePath 'steam://run/529340//-filewatcher/' -WindowStyle Normal
    $deadline = (Get-Date).AddMinutes(5)
    do {
        Start-Sleep -Seconds 1
        $process = Get-Process -Name victoria3 -ErrorAction SilentlyContinue | Select-Object -First 1
    } until ($process -or (Get-Date) -gt $deadline)
    if (!$process) { throw 'Steam opened but no game process was detected. Check launcher and Steam prompts.' }
} else {
    $process = Start-Process -FilePath $exe -WorkingDirectory (Split-Path -Parent $exe) -ArgumentList '-filewatcher' -WindowStyle Normal -PassThru
}
Write-Output "Launch requested, PID $($process.Id). Checking startup..."
$deadline = (Get-Date).AddSeconds(120)
$minimum = (Get-Date).AddSeconds(20)
do {
    if ($process.WaitForExit(1000)) {
        Write-Output "Game exited early. PID=$($process.Id) exit=$($process.ExitCode). Check $UserData\crashes and $UserData\logs."
        Confirm-ModList
        throw 'Game exited during startup. No automatic retry.'
    }
    $process.Refresh()
} until (((Get-Date) -ge $minimum -and $process.MainWindowHandle -ne 0) -or (Get-Date) -ge $deadline)
Confirm-ModList
if ($process.MainWindowHandle -eq 0) { throw 'Process exists without a visible window after 120 seconds. Do not start a second instance.' }
$info = Get-CimInstance -ClassName Win32_Process -Filter "ProcessId=$($process.Id)" -ErrorAction SilentlyContinue
if (!$info.CommandLine) { Write-Warning 'Could not verify -filewatcher. Check with a live probe after loading.' }
elseif ($info.CommandLine -notmatch '(?i)(?:^|[\s"])-filewatcher(?:[\s"]|$)') { throw 'Game launched without -filewatcher. Check Steam launch options before retrying.' }
Write-Output "Window detected and mod listed. Check the menu, then verify with a paused in-game probe. PID=$($process.Id)"
if ($KeepAlive) { $process.WaitForExit() }
