param(
    [Parameter(Mandatory)]
    [string] $Path
)

$ErrorActionPreference = 'Stop'
$file = (Get-Item -LiteralPath $Path).FullName
$metadata = Join-Path $PSScriptRoot 'azure-signing.json'
$client = Join-Path $env:RUNNER_TEMP 'Microsoft.ArtifactSigning.Client\bin\x64\Azure.CodeSigning.Dlib.dll'
$sdkRoot = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\bin'
$signTool = Get-ChildItem -LiteralPath $sdkRoot -Directory |
    Where-Object { $_.Name -match '^10\.0\.\d+\.\d+$' -and [version]$_.Name -ge [version]'10.0.22621.0' } |
    Sort-Object { [version]$_.Name } -Descending |
    ForEach-Object { Join-Path $_.FullName 'x64\signtool.exe' } |
    Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } |
    Select-Object -First 1

if (-not $signTool -or -not (Test-Path -LiteralPath $client -PathType Leaf)) {
    throw 'The Windows SDK x64 SignTool and Microsoft Artifact Signing client are required.'
}

& $signTool sign /fd SHA256 /tr 'http://timestamp.acs.microsoft.com' /td SHA256 /dlib $client /dmdf $metadata $file
if ($LASTEXITCODE -ne 0) {
    throw "Azure Artifact Signing failed for $file (exit code $LASTEXITCODE)."
}

# /tw makes a missing timestamp a warning. Treat it as fatal because the certificate lasts only 72 hours.
& $signTool verify /pa /tw $file
if ($LASTEXITCODE -ne 0) {
    throw "Signature or timestamp verification failed for $file (exit code $LASTEXITCODE)."
}
