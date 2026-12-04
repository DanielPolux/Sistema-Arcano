Unicode true
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "FileFunc.nsh"
!include "x64.nsh"
!include "WinVer.nsh"
!ifndef PAYLOAD
!error "Define PAYLOAD"
!endif
!ifndef OUTPUT
!error "Define OUTPUT"
!endif
Name "Sistema Arcano"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\SistemaArcano"
RequestExecutionLevel user
SetCompressor /FINAL zlib
VIProductVersion "1.1.0.0"
VIAddVersionKey "ProductName" "Sistema Arcano"
VIAddVersionKey "FileDescription" "Instalador local de Sistema Arcano"
VIAddVersionKey "FileVersion" "1.1.0"
VIAddVersionKey "LegalCopyright" "Sistema Arcano"
Var TestMode
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TEXT "Este asistente instala Sistema Arcano para tu cuenta de Windows.$\r$\n$\r$\nFunciona sin internet. Incluye la base de datos y crea accesos directos.$\r$\n$\r$\nWindows puede pedir autorización para instalar un componente de Microsoft si falta en este equipo."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "Abrir Sistema Arcano"
!define MUI_FINISHPAGE_RUN_FUNCTION OpenArcano
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Spanish"
Function .onInit
  SetShellVarContext current
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "Se requiere Windows de 64 bits."
    Abort
  ${EndIf}
  ${IfNot} ${AtLeastWin10}
    MessageBox MB_ICONSTOP "Se requiere Windows 10 o posterior."
    Abort
  ${EndIf}
  ${GetParameters} $0
  ${GetOptions} $0 "/TEST=" $TestMode
FunctionEnd
Function OpenArcano
  Exec '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "$INSTDIR\runtime\launch.ps1"'
FunctionEnd
Section "Instalar"
  IfFileExists "$INSTDIR\runtime\maintenance.cjs" 0 fresh
    DetailPrint "Respaldando y cerrando la versión anterior..."
    nsExec::ExecToLog '"$INSTDIR\node\node.exe" "$INSTDIR\runtime\maintenance.cjs" stop'
    Pop $0
    ${If} $0 != 0
      MessageBox MB_ICONSTOP "No se pudo cerrar o respaldar la instalación anterior. No se reemplazaron los archivos."
      Abort
    ${EndIf}
  fresh:
  SetOutPath "$INSTDIR"
  File /r "${PAYLOAD}\*.*"
  nsExec::ExecToLog '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\runtime\prerequisites.ps1"'
  Pop $0
  ${If} $0 == 3010
    SetRebootFlag true
  ${ElseIf} $0 != 0
    MessageBox MB_ICONSTOP "No se pudo instalar el requisito Visual C++. Ejecuta nuevamente este instalador y acepta el permiso de Microsoft."
    Abort
  ${EndIf}
  WriteUninstaller "$INSTDIR\Desinstalar.exe"
  ${If} $TestMode == 1
    FileOpen $0 "$INSTDIR\test-install" w
    FileClose $0
  ${Else}
    CreateDirectory "$SMPROGRAMS\Sistema Arcano"
    CreateShortcut "$DESKTOP\Sistema Arcano.lnk" "$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "$INSTDIR\runtime\launch.ps1"'
    CreateShortcut "$SMPROGRAMS\Sistema Arcano\Sistema Arcano.lnk" "$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "$INSTDIR\runtime\launch.ps1"'
    CreateShortcut "$SMPROGRAMS\Sistema Arcano\Respaldos y ayuda.lnk" "$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "$INSTDIR\runtime\launch.ps1" -Maintenance'
    CreateShortcut "$SMPROGRAMS\Sistema Arcano\Restaurar respaldo.lnk" "$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "$INSTDIR\runtime\restore.ps1"'
    CreateShortcut "$SMPROGRAMS\Sistema Arcano\Guía del cliente.lnk" "$INSTDIR\GUIA-CLIENTE.html"
    CreateShortcut "$SMPROGRAMS\Sistema Arcano\Datos y registros.lnk" "$LOCALAPPDATA\SistemaArcano\datos"
    CreateShortcut "$SMPROGRAMS\Sistema Arcano\Desinstalar.lnk" "$INSTDIR\Desinstalar.exe"
    CreateShortcut "$SMSTARTUP\Sistema Arcano.lnk" "$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "$INSTDIR\runtime\launch.ps1" -Background'
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SistemaArcano" "DisplayName" "Sistema Arcano"
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SistemaArcano" "DisplayVersion" "1.1.0"
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SistemaArcano" "UninstallString" '$\"$INSTDIR\Desinstalar.exe$\"'
    WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SistemaArcano" "NoModify" 1
    WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SistemaArcano" "NoRepair" 1
  ${EndIf}
SectionEnd
Section "Uninstall"
  SetShellVarContext current
  nsExec::ExecToLog '"$INSTDIR\node\node.exe" "$INSTDIR\runtime\maintenance.cjs" stop'
  Pop $0
  ${If} $0 != 0
    MessageBox MB_ICONSTOP "No se pudo respaldar o cerrar el sistema. Se canceló la desinstalación."
    Abort
  ${EndIf}
  IfFileExists "$INSTDIR\test-install" skiplinks 0
    Delete "$SMSTARTUP\Sistema Arcano.lnk"
    Delete "$DESKTOP\Sistema Arcano.lnk"
    Delete "$SMPROGRAMS\Sistema Arcano\*.lnk"
    RMDir "$SMPROGRAMS\Sistema Arcano"
    DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\SistemaArcano"
  skiplinks:
  ; Only installed application directories are removed; database and backups live elsewhere.
  RMDir /r "$INSTDIR\backend"
  RMDir /r "$INSTDIR\web"
  RMDir /r "$INSTDIR\node"
  RMDir /r "$INSTDIR\postgres"
  RMDir /r "$INSTDIR\runtime"
  RMDir /r "$INSTDIR\prerequisites"
  Delete "$INSTDIR\GUIA-CLIENTE.html"
  Delete "$INSTDIR\TERCEROS.txt"
  Delete "$INSTDIR\version.json"
  Delete "$INSTDIR\test-install"
  Delete "$INSTDIR\Desinstalar.exe"
  RMDir "$INSTDIR"
SectionEnd
