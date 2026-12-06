#ifndef GSpecVersion
  #error GSpecVersion is required
#endif
#ifndef BuildDir
  #error BuildDir is required
#endif

[Setup]
AppId={{DE186DE8-9820-4D49-A3B8-7DC7B115BF43}
AppName=GSpec
AppVersion={#GSpecVersion}
AppPublisher=GSpec contributors
AppPublisherURL=https://github.com/uknowpro/gspec
DefaultDirName={localappdata}\Programs\GSpec
DefaultGroupName=GSpec
DisableDirPage=yes
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
UninstallDisplayIcon={app}\app-{#GSpecVersion}\GSpec.exe
CloseApplications=yes
RestartApplications=no
SetupMutex=GSpecSetup-52BB0CC1
Compression=lzma2
SolidCompression=yes
WizardStyle=modern

[Files]
Source: "{#BuildDir}\*"; DestDir: "{app}\app-{#GSpecVersion}"; Flags: ignoreversion recursesubdirs createallsubdirs
#ifdef ManifestFile
Source: "{#ManifestFile}"; DestDir: "{app}\app-{#GSpecVersion}"; DestName: "gspec-install-files.json"; Flags: ignoreversion; AfterInstall: VerifyInstalledEditor
#endif

[Icons]
Name: "{userprograms}\GSpec"; Filename: "{app}\app-{#GSpecVersion}\GSpec.exe"

[Registry]
Root: HKCU; Subkey: "Software\GSpec"; ValueType: string; ValueName: "InstallRoot"; ValueData: "{app}"; Flags: uninsdeletevalue
Root: HKCU; Subkey: "Software\GSpec"; ValueType: string; ValueName: "InstalledVersion"; ValueData: "{#GSpecVersion}"; Flags: uninsdeletevalue

[Run]
Filename: "{app}\app-{#GSpecVersion}\GSpec.exe"; Description: "Launch GSpec"; Flags: nowait postinstall skipifsilent

[Code]
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Previous: String;
  PreviousVersion, CandidateVersion: Int64;
begin
  Result := '';
  if ExpandConstant('{param:GSPECUPDATE|0}') <> '1' then Exit;
  if RegQueryStringValue(HKCU, 'Software\GSpec', 'InstalledVersion', Previous) and
    StrToVersion(Previous, PreviousVersion) and StrToVersion('{#GSpecVersion}', CandidateVersion) and
    (ComparePackedVersion(CandidateVersion, PreviousVersion) <= 0) then
    Result := 'This GSpec update is already installed or older than your installation.';
end;

#ifdef ManifestFile
procedure VerifyInstalledEditor;
var
  ExitCode: Integer;
begin
  if not Exec(ExpandConstant('{app}\app-{#GSpecVersion}\GSpec.exe'),
    '--gspec-verify-install "' + ExpandConstant('{tmp}\gspec-probe') + '"', '', SW_HIDE, ewWaitUntilTerminated, ExitCode) then
    RaiseException('The new GSpec editor could not be launched.');
  if ExitCode <> 0 then
    RaiseException('The new GSpec editor did not pass its startup check.');
end;
#endif
