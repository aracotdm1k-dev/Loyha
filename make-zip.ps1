$ErrorActionPreference = 'Stop';
$zip = '.\smartmaktab.zip';
if (Test-Path $zip) { Remove-Item $zip -Force }

$excludes = @(
    'node_modules'
    'dist-standalone'
    'dist'
    'public/sw.js'
    'public/manifest.webmanifest'
    'public/icon.svg'
    '.cloud-attachments'
    'make-zip.ps1'
)

Get-ChildItem -Path '.' -File -Recurse | Where-Object {
    $p = $_.FullName.Substring((Get-Location).Path.Length + 1)
    $pieces = $p.Split([IO.Path]::DirectorySeparatorChar)
    foreach ($x in $excludes) {
        if ($pieces -contains $x) { return $false }
    }
    return $true
} | ForEach-Object {
    $zip.AddEntry($_.FullName.Substring((Get-Location).Path.Length + 1), [System.IO.File]::ReadAllBytes($_.FullName))
}

# fallback if using Compress-Archive (PS 5 / 7): try it with excludes only for files that exist
Write-Host 'Zipping...'

$files = Get-ChildItem -Path '.' -File -Recurse -Force | Where-Object {
    $p = $_.FullName.Substring((Get-Location).Path.Length + 1)
    $pieces = $p.Split([IO.Path]::DirectorySeparatorChar)
    foreach ($x in $excludes) {
        if ($pieces -contains $x) { return $false }
    }
    return $true
} | ForEach-Object {
    $_.FullName
}

if (-not (Test-Path $zip)) {
    Compress-Archive -Path $files -DestinationPath $zip -CompressionLevel Optimal
}
$bytes = [System.IO.File]::ReadAllBytes($zip)
Write-Host ("size: " + ($bytes.Length).ToString('N0') + " bytes")

Write-Host '--- contents (top-level entries) ---'
$zipObj = [System.IO.Compression.ZipFile]::OpenRead($zip)
foreach ($e in $zipObj.Entries | Where-Object { $_.FullName -notmatch '[\\\/]' }) {
    Write-Host ($e.FullName.PadRight(40)) ('  ' + ($e.Length.ToString('N0')) + ' bytes')
}
$zipObj.Dispose()
