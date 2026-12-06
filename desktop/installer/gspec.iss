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

[Icons]
Name: "{userprograms}\GSpec"; Filename: "{app}\app-{#GSpecVersion}\GSpec.exe"

[Registry]
Root: HKCU; Subkey: "Software\GSpec"; ValueType: string; ValueName: "InstallRoot"; ValueData: "{app}"; Flags: uninsdeletevalue
Root: HKCU; Subkey: "Software\GSpec"; ValueType: string; ValueName: "InstalledVersion"; ValueData: "{#GSpecVersion}"; Flags: uninsdeletevalue

[Run]
Filename: "{app}\app-{#GSpecVersion}\GSpec.exe"; Description: "Launch GSpec"; Flags: nowait postinstall skipifsilent
