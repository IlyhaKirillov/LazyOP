; Установщик LazyOP (Inno Setup 6). Собирается из build.ps1:
;   ISCC.exe /DAppVersion=1.0.0 installer\LazyOP.iss
; Ставит программу только для текущего пользователя, без прав администратора,
; в %LOCALAPPDATA%\Programs\LazyOP. Там же программа хранит config.json (токен) и lazyop_data.

#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif
; Имя, exe и AppId подменяются только для проверки обновления, чтобы не задеть настоящую установку
#ifndef App
  #define App "LazyOP"
#endif
#ifndef Id
  #define Id "{6F3C2B8E-4C71-4E0B-9A3D-6C1E5B2A7D41}"
#endif
#ifndef Dist
  #define Dist "..\dist"
#endif

[Setup]
; AppId не менять: по нему установщик находит прошлую версию для обновления
AppId={{#Id}
AppName={#App}
AppVersion={#AppVersion}
AppVerName={#App} {#AppVersion}
AppPublisher=Bauman Racing Team
DefaultDirName={localappdata}\Programs\{#App}
DefaultGroupName={#App}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir={#Dist}
OutputBaseFilename=LazyOP-Setup-{#AppVersion}
SetupIconFile=..\lazyop\static\img\app.ico
; иконка LazyOP в шапке мастера (обычный и увеличенный размер для экранов с масштабом 200%)
WizardSmallImageFile=wizard-small.bmp,wizard-small-2x.bmp
UninstallDisplayIcon={app}\{#App}.exe
UninstallDisplayName={#App}
WizardStyle=modern
Compression=lzma2
SolidCompression=yes
; Открытый LazyOP закрывается сам в [Code] (PrepareToInstall), окно Restart Manager не нужно
CloseApplications=no
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible

[Languages]
Name: "ru"; MessagesFile: "compiler:Languages\Russian.isl"

[Tasks]
Name: "desktopicon"; Description: "Создать ярлык на рабочем столе"; GroupDescription: "Ярлыки:"

[Files]
Source: "{#Dist}\{#App}.exe"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\{#App}"; Filename: "{app}\{#App}.exe"
Name: "{group}\Удалить {#App}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#App}"; Filename: "{app}\{#App}.exe"; Tasks: desktopicon; Check: NeedDesktopIcon

[Run]
; Обновление из самой программы (1.19.0): открыть новую версию без вопросов. Обычная установка — с галочкой
Filename: "{app}\{#App}.exe"; Parameters: "--updated"; Flags: nowait; Check: IsUpdate
Filename: "{app}\{#App}.exe"; Description: "Запустить {#App}"; Flags: nowait postinstall skipifsilent; Check: not IsUpdate

[Code]
// Установщик, запущенный из LazyOP, наследует служебные переменные PyInstaller (_PYI_*). С ними новый LazyOP.exe
// (путь тот же) считал себя дочерним процессом старого и брал страницы из его временной папки: после обновления
// открывался прежний вид, новый — только со второго запуска. Эта переменная велит exe начать с чистого листа.
// Нужна именно здесь: установщик запускают и старые версии, которые сами окружение не чистят.
function SetEnv(Name, Value: String): Boolean;
  external 'SetEnvironmentVariableW@kernel32.dll stdcall';

// Обновление из LazyOP: программа передаёт свой номер процесса и файл-сигнал, по которому она закроется
var
  Installed: Boolean;

function IsUpdate(): Boolean;
begin
  Result := ExpandConstant('{param:UPDATEPID|}') <> '';
end;

function InitializeSetup(): Boolean;
var
  Ready: String;
begin
  SetEnv('PYINSTALLER_RESET_ENVIRONMENT', '1');
  Installed := False;
  Ready := ExpandConstant('{param:UPDATEREADY|}');
  if IsUpdate() and (Ready <> '') then SaveStringToFile(Ready, 'ok', False);
  Result := True;
end;

// Ярлык на рабочем столе уже ведёт на эту программу — не трогаем (1.19.4, просьба пользователя). Иначе установщик
// удаляет его и создаёт заново, и Windows ставит «новый» ярлык на первое свободное место слева.
function NeedDesktopIcon(): Boolean;
var
  Link: String;
  Shell, Shortcut: Variant;
begin
  Result := True;
  Link := ExpandConstant('{autodesktop}\{#App}.lnk');
  if not FileExists(Link) then Exit;
  try
    Shell := CreateOleObject('WScript.Shell');
    Shortcut := Shell.CreateShortcut(Link);
    Result := CompareText(Shortcut.TargetPath, ExpandConstant('{app}\{#App}.exe')) <> 0;
  except
    Result := True;
  end;
end;

// Свободен ли exe: запущенный файл Windows на запись не открывает
function ExeFree(): Boolean;
var
  F: TFileStream;
begin
  Result := True;
  if not FileExists(ExpandConstant('{app}\{#App}.exe')) then Exit;
  try
    F := TFileStream.Create(ExpandConstant('{app}\{#App}.exe'), fmOpenReadWrite or fmShareExclusive);
    F.Free;
  except
    Result := False;
  end;
end;

function WaitExe(Seconds: Integer): Boolean;
var
  I: Integer;
begin
  for I := 1 to Seconds * 4 do
  begin
    if ExeFree() then Break;
    Sleep(250);
  end;
  Result := ExeFree();
end;

// Окно LazyOP (pywebview) не отвечает на просьбу Windows закрыться (Restart Manager),
// поэтому открытая программа держала LazyOP.exe и обновление не ставилось.
// Перед установкой и удалением закрываем её принудительно.
procedure CloseLazyOP();
var
  RC, I: Integer;
begin
  for I := 1 to 3 do
  begin
    // Без /T: установщик часто запущен из самого LazyOP («Скачать и установить»), и /T («с потомками»)
    // закрывал вместе с программой и сам установщик. Оба процесса LazyOP.exe и так находятся по имени.
    Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /IM {#App}.exe', '', SW_HIDE, ewWaitUntilTerminated, RC);
    // 128 — процесса нет, значит, всё закрыто
    if RC = 128 then Break;
    Sleep(700);
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := '';
  // Программа, начавшая обновление, закрывается сама; не успела — закрываем, как при обычной установке
  if IsUpdate() and WaitExe(25) then Exit;
  CloseLazyOP();
  if IsUpdate() and not WaitExe(10) then Result := 'LazyOP не закрылся, файлы не менялись.';
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then Installed := True;
end;

// Обновление сорвалось — открыть ту версию, что есть; она покажет, где журнал
procedure DeinitializeSetup();
var
  RC: Integer;
begin
  if IsUpdate() and not Installed then
    Exec(ExpandConstant('{param:DIR|}') + '\{#App}.exe', '--update-failed', '', SW_SHOWNORMAL, ewNoWait, RC);
end;

function InitializeUninstall(): Boolean;
begin
  CloseLazyOP();
  Result := True;
end;

[UninstallDelete]
; При удалении стираем токен и данные окна: токен — как пароль, оставлять его незачем
Type: files; Name: "{app}\config.json"
Type: filesandordirs; Name: "{app}\lazyop_data"
Type: filesandordirs; Name: "{app}\updates"
; Голосовой ввод: «Мои слова» и скачанная модель (lazyop/voice.py)
Type: files; Name: "{app}\voice_words.json"
Type: filesandordirs; Name: "{localappdata}\LazyOP\voice"
Type: dirifempty; Name: "{localappdata}\LazyOP"
