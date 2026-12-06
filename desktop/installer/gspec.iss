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
CreateUninstallRegKey=EditorStartupSucceeded
CloseApplications=yes
RestartApplications=no
SetupMutex=GSpecSetup-52BB0CC1
Compression=lzma2
SolidCompression=yes
WizardStyle=modern

[Files]
Source: "{#BuildDir}\*"; DestDir: "{app}\app-{#GSpecVersion}"; Flags: ignoreversion recursesubdirs createallsubdirs; AfterInstall: TrackCandidateFile
#ifdef ManifestFile
Source: "{#ManifestFile}"; DestDir: "{app}\app-{#GSpecVersion}"; DestName: "gspec-install-files.json"; Flags: ignoreversion; AfterInstall: VerifyInstalledEditor
#endif

[Icons]
Name: "{userprograms}\GSpec"; Filename: "{app}\app-{#GSpecVersion}\GSpec.exe"; Check: EditorStartupSucceeded

[Registry]
Root: HKCU; Subkey: "Software\GSpec"; ValueType: string; ValueName: "InstallRoot"; ValueData: "{app}"; Flags: uninsdeletevalue; Check: EditorStartupSucceeded
Root: HKCU; Subkey: "Software\GSpec"; ValueType: string; ValueName: "InstalledVersion"; ValueData: "{#GSpecVersion}"; Flags: uninsdeletevalue; Check: EditorStartupSucceeded

[Run]
Filename: "{app}\app-{#GSpecVersion}\GSpec.exe"; Description: "Launch GSpec"; Flags: nowait postinstall skipifsilent; Check: EditorStartupSucceeded

[UninstallDelete]
Type: files; Name: "{app}\app-{#GSpecVersion}\gspec-install-verified"

[Code]
var
  EditorReady: Boolean;
  FreshCandidate: Boolean;
  CandidateFiles: TStringList;

function EditorStartupSucceeded: Boolean;
begin
  Result := EditorReady;
end;

function GetCustomSetupExitCode: Integer;
begin
  Result := 0;
  if not EditorStartupSucceeded then Result := 20;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Previous: String;
  PreviousVersion, CandidateVersion: Int64;
begin
  Result := '';
  FreshCandidate := not DirExists(ExpandConstant('{app}\app-{#GSpecVersion}'));
  if ExpandConstant('{param:GSPECUPDATE|0}') <> '1' then Exit;
  if RegQueryStringValue(HKCU, 'Software\GSpec', 'InstalledVersion', Previous) and
    StrToVersion(Previous, PreviousVersion) and StrToVersion('{#GSpecVersion}', CandidateVersion) and
    (ComparePackedVersion(CandidateVersion, PreviousVersion) <= 0) then
    Result := 'This GSpec update is already installed or older than your installation.';
end;

procedure TrackCandidateFile;
var
  CandidateRoot, FileName: String;
begin
  if not FreshCandidate then Exit;
  CandidateRoot := ExpandConstant('{app}\app-{#GSpecVersion}\');
  FileName := ExpandConstant(CurrentFileName);
  if CompareText(Copy(FileName, 1, Length(CandidateRoot)), CandidateRoot) <> 0 then Exit;
  if CandidateFiles = nil then CandidateFiles := TStringList.Create;
  CandidateFiles.Add(FileName);
end;

procedure RemoveFailedCandidate;
var
  Index: Integer;
  CandidateRoot, Parent: String;
begin
  if CandidateFiles = nil then Exit;
  CandidateRoot := ExpandConstant('{app}\app-{#GSpecVersion}');
  for Index := 0 to CandidateFiles.Count - 1 do
    DeleteFile(CandidateFiles[Index]);
  DeleteFile(CandidateRoot + '\gspec-install-verified');
  for Index := 0 to CandidateFiles.Count - 1 do begin
    Parent := ExtractFileDir(CandidateFiles[Index]);
    while Length(Parent) > Length(CandidateRoot) do begin
      RemoveDir(Parent);
      Parent := ExtractFileDir(Parent);
    end;
  end;
  RemoveDir(CandidateRoot);
end;

procedure DeinitializeSetup;
begin
  if CandidateFiles <> nil then CandidateFiles.Free;
end;

#ifdef ManifestFile
procedure VerifyInstalledEditor;
var
  ExitCode: Integer;
begin
  TrackCandidateFile;
  ExitCode := -1;
  EditorReady := Exec(ExpandConstant('{app}\app-{#GSpecVersion}\GSpec.exe'),
    '--gspec-verify-install "' + ExpandConstant('{tmp}\gspec-probe') + '"', '', SW_HIDE, ewWaitUntilTerminated, ExitCode) and (ExitCode = 0);
  if EditorReady then
    EditorReady := SaveStringToFile(ExpandConstant('{app}\app-{#GSpecVersion}\gspec-install-verified'), '{#GSpecVersion}', False);
  if not EditorReady then begin
    Log('The GSpec startup check failed: ' + IntToStr(ExitCode));
    RemoveFailedCandidate;
    RaiseException('The new GSpec editor did not pass its startup check.');
  end;
end;
#endif
