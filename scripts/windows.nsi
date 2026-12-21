Unicode true
RequestExecutionLevel user
!include "MUI2.nsh"
!include "FileFunc.nsh"

Name "clovapi ${VERSION}"
OutFile "${OUTPUT}"
InstallDir "$APPDATA\clovapi\bin"
SetCompressor /SOLID lzma
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "clovapi"
VIAddVersionKey "FileDescription" "clovapi Setup (${ARCH})"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "clovapi contributors"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\clovapi"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\clovapi.exe"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "SimpChinese"

Section "clovapi"
  ; The updater executes the verified installer in a private temporary directory.
  ; Extract-only mode must not touch shortcuts, registry or a running instance.
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/EXTRACT" $1
  IfErrors install
    StrCpy $INSTDIR "$EXEDIR"
    StrCpy $2 "extract"
  install:
  SetOutPath "$INSTDIR"
  File /oname=clovapi.new.exe "${BINARY}"
  StrCmp $2 "extract" replace
  IfFileExists "$INSTDIR\clovapi.exe" 0 replace
    ClearErrors
    Delete "$INSTDIR\clovapi.previous.exe"
    Rename "$INSTDIR\clovapi.exe" "$INSTDIR\clovapi.previous.exe"
    IfErrors failed
  replace:
    ClearErrors
    Rename "$INSTDIR\clovapi.new.exe" "$INSTDIR\clovapi.exe"
    IfErrors 0 installed
    Rename "$INSTDIR\clovapi.previous.exe" "$INSTDIR\clovapi.exe"
  failed:
    Delete "$INSTDIR\clovapi.new.exe"
    SetErrorLevel 1
    Abort "Cannot replace clovapi.exe. Close the running instance and retry."
  installed:
    StrCmp $2 "extract" done
    Delete "$INSTDIR\clovapi.previous.exe"
    FileOpen $0 "$INSTDIR\version.txt" w
    FileWrite $0 "${VERSION}"
    FileClose $0
    WriteUninstaller "$INSTDIR\Uninstall.exe"
    CreateShortcut "$SMPROGRAMS\clovapi.lnk" "$INSTDIR\clovapi.exe"
    WriteRegStr HKCU "${KEY}" "DisplayName" "clovapi"
    WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"
    WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"
    WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\clovapi.exe"
    WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
    WriteRegDWORD HKCU "${KEY}" "NoModify" 1
    WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
  done:
SectionEnd

Section "Uninstall"
  ClearErrors
  Delete "$INSTDIR\clovapi.exe"
  IfErrors 0 +3
    SetErrorLevel 1
    Abort "Close clovapi before uninstalling."
  Delete "$INSTDIR\clovapi.previous.exe"
  Delete "$INSTDIR\version.txt"
  Delete "$INSTDIR\Uninstall.exe"
  Delete "$SMPROGRAMS\clovapi.lnk"
  DeleteRegKey HKCU "${KEY}"
  RMDir "$INSTDIR"
SectionEnd
