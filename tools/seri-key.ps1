param([switch]$SaveOnly, [switch]$Replace, [switch]$Check, [switch]$Forget, [switch]$Evaluate)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\key-store.ps1"
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$folder = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'SeriCo'
$file = Join-Path $folder 'openai.dpapi'
if ($Forget) {
    if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file }
    Write-Output 'Removed the saved Seri key from this Windows profile.'
    exit 0
}
function Read-SeriProjectKey {
    $Host.UI.RawUI.WindowTitle = 'Seri and Co. - Save OpenAI key'
    Write-Host 'Enter your OpenAI project key once. Input is masked.'
    Write-Host 'A sample API request will verify it. Only your Windows account can reopen the saved copy.'
    $key = Read-Host 'OpenAI project key' -AsSecureString
    try {
        $env:OPENAI_API_KEY = [Net.NetworkCredential]::new('', $key).Password.Trim()
        if ($env:OPENAI_API_KEY -notmatch '^sk-[a-zA-Z0-9_-]{20,}$') {
            Write-Host 'The key format is incomplete.'
            return $false
        }
        Write-Host 'Checking model access...'
        & node tools/check-key.mjs
        if ($LASTEXITCODE -ne 0) {
            Write-Host 'Verification failed. Check your key, connection and credits.'
            return $false
        }
        Save-SeriKey -Path $file -Value $env:OPENAI_API_KEY
        Write-Host 'Verified. Key saved in your Windows profile.'
        return $true
    } finally {
        Remove-Item Env:OPENAI_API_KEY -ErrorAction SilentlyContinue
        $key.Dispose()
    }
}
if ($Replace -or !(Test-Path -LiteralPath $file)) {
    if ($Check) { Write-Output 'No saved Seri key.'; exit 1 }
    while (!(Read-SeriProjectKey)) { Write-Host 'Try again or press Ctrl+C to stop.' }
}
$secret = Get-SeriKey -Path $file
try {
    if ($secret.Length -lt 23) { throw 'Saved key is incomplete.' }
    if ($Check -or $SaveOnly) { Write-Output 'Seri key available for this Windows user.'; exit 0 }
    $env:OPENAI_API_KEY = $secret
    if ($Evaluate) {
        if (!$env:SERI_OPENAI_MODEL) { $env:SERI_OPENAI_MODEL = 'gpt-5.4-mini' }
        & node tools/evaluate-gpt.mjs
        exit $LASTEXITCODE
    }
    & node --watch --watch-preserve-output tools/openai.mjs
    exit $LASTEXITCODE
} finally {
    Remove-Item Env:OPENAI_API_KEY -ErrorAction SilentlyContinue
    $secret = $null
}
