Unicode true
!include "MUI2.nsh"
!include "x64.nsh"

!ifndef INPUT_EXE
  !error "Define INPUT_EXE as the path to the hosted fintrack.exe"
!endif
!ifndef NOTICES_ZIP
  !error "Define NOTICES_ZIP as the path to THIRD-PARTY-NOTICES.zip"
!endif

!define PRODUCT_NAME "FinTrack Rust"
!define PRODUCT_VERSION "1.0.1-rc.3"
!define PRODUCT_PUBLISHER "FinTrack"
!define PRODUCT_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\FinTrack Rust"

Name "${PRODUCT_NAME} ${PRODUCT_VERSION}"
OutFile "FinTrack-Setup-1.0.1-rc.3-x64.exe"
InstallDir "$LOCALAPPDATA\Programs\FinTrack Rust"
RequestExecutionLevel user
SetCompressor /SOLID lzma
ShowInstDetails show
ShowUninstDetails show

!define MUI_ABORTWARNING
!define MUI_LANGDLL_REGISTRY_ROOT "HKCU"
!define MUI_LANGDLL_REGISTRY_KEY "${PRODUCT_KEY}"
!define MUI_LANGDLL_REGISTRY_VALUENAME "InstallerLanguage"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Indonesian"

Function .onInit
  SetShellVarContext current
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\FinTrack Rust"
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP|MB_OK "Installer ini hanya mendukung Windows 64-bit."
    Abort
  ${EndIf}
  !insertmacro MUI_LANGDLL_DISPLAY
FunctionEnd

Function un.onInit
  SetShellVarContext current
FunctionEnd

Section "Aplikasi FinTrack Rust (wajib)" SEC_APP
  SectionIn RO
  SetOutPath "$INSTDIR"
  File /oname=fintrack.exe "${INPUT_EXE}"
  File /oname=THIRD-PARTY-NOTICES.zip "${NOTICES_ZIP}"
  WriteUninstaller "$INSTDIR\Uninstall.exe"

  CreateDirectory "$SMPROGRAMS\FinTrack Rust"
  CreateShortcut "$SMPROGRAMS\FinTrack Rust\FinTrack Rust.lnk" "$INSTDIR\fintrack.exe"

  WriteRegStr HKCU "${PRODUCT_KEY}" "DisplayName" "${PRODUCT_NAME}"
  WriteRegStr HKCU "${PRODUCT_KEY}" "DisplayVersion" "${PRODUCT_VERSION}"
  WriteRegStr HKCU "${PRODUCT_KEY}" "Publisher" "${PRODUCT_PUBLISHER}"
  WriteRegStr HKCU "${PRODUCT_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${PRODUCT_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${PRODUCT_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${PRODUCT_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${PRODUCT_KEY}" "NoRepair" 1
  WriteRegDWORD HKCU "${PRODUCT_KEY}" "EstimatedSize" 32000
SectionEnd

Section "Buat pintasan di Desktop" SEC_DESKTOP
  IfFileExists "$DESKTOP\FinTrack Rust.lnk" desktop_shortcut_preserve desktop_shortcut_create
  desktop_shortcut_preserve:
    ; Keep the previous installer's ownership bit when reinstalling over its shortcut.
    ReadRegDWORD $0 HKCU "${PRODUCT_KEY}" "DesktopShortcut"
    IfErrors desktop_shortcut_unowned
    WriteRegDWORD HKCU "${PRODUCT_KEY}" "DesktopShortcut" $0
    Goto desktop_shortcut_done
  desktop_shortcut_unowned:
    WriteRegDWORD HKCU "${PRODUCT_KEY}" "DesktopShortcut" 0
    Goto desktop_shortcut_done
  desktop_shortcut_create:
    CreateShortcut "$DESKTOP\FinTrack Rust.lnk" "$INSTDIR\fintrack.exe"
    WriteRegDWORD HKCU "${PRODUCT_KEY}" "DesktopShortcut" 1
  desktop_shortcut_done:
SectionEnd

Section "Uninstall"
  ; Delete only files and links created by this installer. RMDir is nonrecursive.
  ReadRegDWORD $0 HKCU "${PRODUCT_KEY}" "DesktopShortcut"
  Delete "$SMPROGRAMS\FinTrack Rust\FinTrack Rust.lnk"
  RMDir "$SMPROGRAMS\FinTrack Rust"
  StrCmp $0 1 0 +2
  Delete "$DESKTOP\FinTrack Rust.lnk"
  Delete "$INSTDIR\fintrack.exe"
  Delete "$INSTDIR\THIRD-PARTY-NOTICES.zip"
  Delete "$INSTDIR\Uninstall.exe"
  DeleteRegKey HKCU "${PRODUCT_KEY}"
  RMDir "$INSTDIR"
SectionEnd

LangString DESC_SEC_APP ${LANG_INDONESIAN} "Pasang aplikasi dan berkas pemberitahuan lisensi."
LangString DESC_SEC_DESKTOP ${LANG_INDONESIAN} "Buat pintasan FinTrack Rust di Desktop."
!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SEC_APP} $(DESC_SEC_APP)
  !insertmacro MUI_DESCRIPTION_TEXT ${SEC_DESKTOP} $(DESC_SEC_DESKTOP)
!insertmacro MUI_FUNCTION_DESCRIPTION_END
