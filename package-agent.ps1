# Build a source-only client archive. No game data, generated mod, cache or saves.
$ErrorActionPreference = 'Stop'
$files = @('LICENSE','START.md','DEPLOY.md','GOVERN.md','COMMANDS.md','README.md','ROADMAP.md','WORKSHOP.md','ogas-groups.json')
$pending = [System.Collections.Generic.Queue[string]]::new()
foreach ($entry in 'build','playset','api','wire','session','replay','verify-diplomacy') {
    $pending.Enqueue("$entry.mjs")
}
while ($pending.Count) {
    $name = $pending.Dequeue()
    if ($name -in $files) { continue }
    $files += $name
    $source = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot $name)
    foreach ($match in [regex]::Matches($source, '[''"]\./([a-z0-9-]+\.mjs)[''"]')) {
        $pending.Enqueue($match.Groups[1].Value)
    }
}
$out = Join-Path $PSScriptRoot 'stage'
[void](New-Item -ItemType Directory -Path $out -Force)
$zip = Join-Path $out 'vic3-agent.zip'
$bundle = Join-Path $out ('workshop-' + [guid]::NewGuid())
$client = Join-Path $bundle 'agent'
[void](New-Item -ItemType Directory -Path $client)
[void](New-Item -ItemType Directory -Path "$bundle\.metadata")
foreach ($name in $files) { Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination $client }
Copy-Item -LiteralPath "$PSScriptRoot\LICENSE" -Destination $bundle
Copy-Item -LiteralPath "$PSScriptRoot\start-agent.ps1" -Destination $bundle
Copy-Item -LiteralPath "$PSScriptRoot\START.md" -Destination "$bundle\START.md"
$meta = Get-Content -LiteralPath "$PSScriptRoot\release-metadata.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$meta.id = 'vic3_agent_source'
$meta.name = 'Victoria 3 AI Agent - Setup'
$meta.short_description = 'Agent deployment kit. See START.md.'
[IO.File]::WriteAllText("$bundle\.metadata\metadata.json",($meta | ConvertTo-Json -Depth 5))
Write-Output "Workshop source: $bundle"
Compress-Archive -Path "$bundle\*" -DestinationPath $zip -Force
Get-FileHash -Algorithm SHA256 -LiteralPath $zip
