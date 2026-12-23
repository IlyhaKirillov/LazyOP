; Установщик LazyOP (Inno Setup 6). Собирается из build.ps1:
;   ISCC.exe /DAppVersion=1.0.0 installer\LazyOP.iss
; Ставит программу только для текущего пользователя, без прав администратора,
; в %LOCALAPPDATA%\Programs\LazyOP. Там же программа хранит config.json (токен) и lazyop_data.

#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif

[Setup]
; AppId не менять: по нему установщик находит прошлую версию для обновления
AppId={{6F3C2B8E-4C71-4E0B-9A3D-6C1E5B2A7D41}
AppName=LazyOP
AppVersion={#AppVersion}
AppVerName=LazyOP {#AppVersion}
AppPublisher=Bauman Racing Team
DefaultDirName={localappdata}\Programs\LazyOP
DefaultGroupName=LazyOP
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=..\dist
OutputBaseFilename=LazyOP-Setup-{#AppVersion}
SetupIconFile=..\lazyop\static\img\app.ico
; иконка LazyOP в шапке мастера (обычный и увеличенный размер для экранов с масштабом 200%)
WizardSmallImageFile=wizard-small.bmp,wizard-small-2x.bmp
UninstallDisplayIcon={app}\LazyOP.exe
UninstallDisplayName=LazyOP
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
Source: "..\dist\LazyOP.exe"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\LazyOP"; Filename: "{app}\LazyOP.exe"
Name: "{group}\Удалить LazyOP"; Filename: "{uninstallexe}"
Name: "{autodesktop}\LazyOP"; Filename: "{app}\LazyOP.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\LazyOP.exe"; Description: "Запустить LazyOP"; Flags: nowait postinstall skipifsilent

[Code]
// Установщик, запущенный из LazyOP, наследует служебные переменные PyInstaller (_PYI_*). С ними новый LazyOP.exe
// (путь тот же) считал себя дочерним процессом старого и брал страницы из его временной папки: после обновления
// открывался прежний вид, новый — только со второго запуска. Эта переменная велит exe начать с чистого листа.
// Нужна именно здесь: установщик запускают и старые версии, которые сами окружение не чистят.
function SetEnv(Name, Value: String): Boolean;
  external 'SetEnvironmentVariableW@kernel32.dll stdcall';

function InitializeSetup(): Boolean;
begin
  SetEnv('PYINSTALLER_RESET_ENVIRONMENT', '1');
  Result := True;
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
    Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /IM LazyOP.exe', '', SW_HIDE, ewWaitUntilTerminated, RC);
    // 128 — процесса нет, значит, всё закрыто
    if RC = 128 then Break;
    Sleep(700);
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  CloseLazyOP();
  Result := '';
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
