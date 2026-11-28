param(
    [string]$ReleaseDirectory = 'release',
    [string]$ReportFile = 'release/windows-install.json',
    [switch]$IsolatedProfile
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

if (!$IsWindows) { throw 'The installer lifecycle test requires Windows.' }
$release = (Resolve-Path -LiteralPath $ReleaseDirectory).Path
$metadata = node (Join-Path $PSScriptRoot 'metadata.mjs') | ConvertFrom-Json
if ($LASTEXITCODE -ne 0) { throw 'Could not read the installer identity.' }
$app = $metadata.product
$guid = $metadata.guid
$setupName = "$app-$($metadata.version)-x64-Setup.exe"
$setup = Join-Path $release $setupName
$checksumLine = @(Get-Content -LiteralPath (Join-Path $release 'SHA256SUMS.txt') |
    Where-Object { $_ -match ('^[a-f\d]{64}  ' + [regex]::Escape($setupName) + '$') })
if ($checksumLine.Count -ne 1 -or (Get-FileHash -LiteralPath $setup).Hash -ne $checksumLine[0].Substring(0, 64)) {
    throw 'The Setup executable does not match SHA256SUMS.txt.'
}

$installKey = "Software\$guid"
$uninstallKey = "Software\Microsoft\Windows\CurrentVersion\Uninstall\$guid"
$shortcutNames = @('DesktopDirectory', 'Programs', 'CommonDesktopDirectory', 'CommonPrograms')
$shortcuts = @($shortcutNames | ForEach-Object {
    $directory = [Environment]::GetFolderPath([Environment+SpecialFolder]$_)
    if (!$directory) { throw "Windows returned no $_ folder." }
    Join-Path $directory "$app.lnk"
})

function Get-Registration {
    param([Microsoft.Win32.RegistryHive]$Hive, [string]$Subkey)
    foreach ($view in @([Microsoft.Win32.RegistryView]::Registry64, [Microsoft.Win32.RegistryView]::Registry32)) {
        $base = [Microsoft.Win32.RegistryKey]::OpenBaseKey($Hive, $view)
        try {
            $key = $base.OpenSubKey($Subkey)
            if ($null -ne $key) {
                try {
                    [pscustomobject]@{
                        InstallLocation = $key.GetValue('InstallLocation')
                        DisplayVersion = $key.GetValue('DisplayVersion')
                        UninstallString = $key.GetValue('UninstallString')
                    }
                } finally { $key.Dispose() }
            }
        } finally { $base.Dispose() }
    }
}

function Assert-AvailableIdentity {
    foreach ($hive in @([Microsoft.Win32.RegistryHive]::CurrentUser, [Microsoft.Win32.RegistryHive]::LocalMachine)) {
        if ((Get-Registration $hive $installKey) -or (Get-Registration $hive $uninstallKey)) {
            throw "A prior $app installation is registered under $hive."
        }
    }
    foreach ($shortcut in $shortcuts) {
        if (Test-Path -LiteralPath $shortcut) { throw "An $app shortcut occupies a test path." }
    }
    if (Get-Process -Name $app -ErrorAction SilentlyContinue) { throw "$app is already running." }
}

Assert-AvailableIdentity
if (!$IsolatedProfile) {
    foreach ($base in @($env:APPDATA, $env:LOCALAPPDATA)) {
        foreach ($name in @('AssetViewer', $app, $metadata.name)) {
            if (Test-Path -LiteralPath (Join-Path $base $name)) {
                throw 'The default application profile already exists. Use a disposable account or -IsolatedProfile.'
            }
        }
    }
}

$workspaceName = 'asset-viewer-install-' + [guid]::NewGuid().ToString('N')
$root = (New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) $workspaceName)).FullName
$install = Join-Path $root 'Test installation'
$viewer = Join-Path $install "$app.exe"
$uninstaller = Join-Path $install "Uninstall $app.exe"
$profile = if ($IsolatedProfile) { Join-Path $root 'profile' } else { Join-Path $env:APPDATA 'AssetViewer' }
$desktopTest = Join-Path $PSScriptRoot 'catalog.mjs'
$phases = [System.Collections.Generic.List[string]]::new()
$activeInstaller = $null

function Invoke-InstallerProcess {
    param([string]$File, [string]$CommandLine)
    $script:activeInstaller = Start-Process -FilePath $File -ArgumentList $CommandLine -WindowStyle Hidden -PassThru
    if (!$script:activeInstaller.WaitForExit(120000)) { throw "Installer process $($script:activeInstaller.Id) is still active." }
    if ($script:activeInstaller.ExitCode -ne 0) { throw "Installer exited with code $($script:activeInstaller.ExitCode)." }
    $script:activeInstaller = $null
}

function Assert-Installed {
    $actual = Get-Item -LiteralPath $install
    if ($actual.FullName -ne $install -or ($actual.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'The install destination changed.'
    }
    $registration = @(Get-Registration CurrentUser $installKey)
    $removal = @(Get-Registration CurrentUser $uninstallKey)
    if (!$registration.Count -or !$removal.Count -or
        @($registration | Where-Object { $_.InstallLocation -ne $install }).Count -or
        @($removal | Where-Object { $_.DisplayVersion -ne $metadata.version -or
            $_.UninstallString -ne ('"' + $uninstaller + '" /currentuser') }).Count -or
        (Get-Registration LocalMachine $installKey) -or (Get-Registration LocalMachine $uninstallKey)) {
        throw 'Setup did not register the expected per-user installation.'
    }
    $appFile = Get-Item -LiteralPath $viewer
    $uninstallFile = Get-Item -LiteralPath $uninstaller
    if (($appFile.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
        ($uninstallFile.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'Setup wrote a linked executable.'
    }
}

function Invoke-DesktopTest {
    param([string]$Phase)
    Assert-Installed
    $shell = New-Object -ComObject WScript.Shell
    try {
        foreach ($shortcut in $shortcuts[0..1]) {
            if (!(Test-Path -LiteralPath $shortcut -PathType Leaf) -or
                $shell.CreateShortcut($shortcut).TargetPath -ne $viewer) {
                throw 'An installed shortcut does not target the expected executable.'
            }
        }
    } finally { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($shell) }
    if ($IsolatedProfile) {
        node $desktopTest $viewer $root $Phase $profile
    } else {
        node $desktopTest $viewer $root $Phase
    }
    if ($LASTEXITCODE -ne 0) { throw "Installed desktop check failed in phase $Phase." }
    $phases.Add($Phase)
}

function Invoke-Uninstall {
    Assert-Installed
    Invoke-InstallerProcess $uninstaller '/currentuser /S'
    $deadline = [DateTime]::UtcNow.AddSeconds(45)
    while ((Test-Path -LiteralPath $install) -or (Get-Registration CurrentUser $installKey) -or
        (Get-Registration CurrentUser $uninstallKey)) {
        if ([DateTime]::UtcNow -ge $deadline) { throw 'The test installation was not fully removed.' }
        Start-Sleep -Milliseconds 150
    }
    Assert-AvailableIdentity
}

function Assert-CatalogPreserved {
    if (!(Test-Path -LiteralPath (Join-Path $profile 'index.sqlite') -PathType Leaf)) {
        throw 'Uninstall removed the application catalog.'
    }
}

Write-Output "Windows installation test workspace $root"
try {
    Invoke-InstallerProcess $setup ('/currentuser /S /D=' + $install)
    Invoke-DesktopTest 'first'
    Invoke-InstallerProcess $setup ('/currentuser /S /D=' + $install)
    Invoke-DesktopTest 'upgrade'
    Invoke-Uninstall
    Assert-CatalogPreserved
    Invoke-InstallerProcess $setup ('/currentuser /S /D=' + $install)
    Invoke-DesktopTest 'reinstall'
    Invoke-Uninstall
    Assert-CatalogPreserved
    Copy-Item -LiteralPath (Join-Path $root 'reinstalled.png') -Destination ([IO.Path]::ChangeExtension($ReportFile, '.png'))
    [ordered]@{
        version = $metadata.version
        setupSha256 = $checksumLine[0].Substring(0, 64)
        profile = if ($IsolatedProfile) { 'isolated' } else { 'default' }
        phases = $phases.ToArray()
        uninstalled = $true
        catalogPreserved = $true
    } | ConvertTo-Json | Set-Content -LiteralPath $ReportFile -Encoding utf8
} finally {
    if ((Test-Path -LiteralPath $uninstaller) -and
        ($null -eq $activeInstaller -or $activeInstaller.HasExited)) {
        # Only the installation registered to this unique test root is eligible for cleanup.
        Invoke-Uninstall
    }
}
