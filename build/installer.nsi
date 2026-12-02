; Xfiler Windows installer — AntonInnovaticA Labs, Tirunelveli, Tamil Nadu, India
Unicode true
!include "MUI2.nsh"
!include "FileFunc.nsh"
!define APP "Xfiler"
!define COMPANY "AntonInnovaticA Labs"
!ifndef VERSION
  !define VERSION "1.0.0"
!endif
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\com.antoninnovatica.xfiler"
Name "${APP}"
OutFile "..\dist\Xfiler-Setup-${VERSION}.exe"
InstallDir "$LOCALAPPDATA\Programs\${APP}"
InstallDirRegKey HKCU "Software\${COMPANY}\${APP}" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64
BrandingText "${APP} ${VERSION} · ${COMPANY}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${APP}"
VIAddVersionKey "CompanyName" "${COMPANY}"
VIAddVersionKey "LegalCopyright" "© 2026 ${COMPANY}, Tirunelveli, Tamil Nadu, India"
VIAddVersionKey "FileDescription" "${APP} Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"

!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_BITMAP "header.bmp"
!define MUI_WELCOMEFINISHPAGE_BITMAP "wizard.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "wizard.bmp"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Welcome to ${APP}"
!define MUI_WELCOMEPAGE_TEXT "Xfiler is a file manager with password encryption, a hidden vault, archives, a space analyzer and a crystal image viewer.$\r$\n$\r$\nMade by ${COMPANY}, Tirunelveli, Tamil Nadu, India.$\r$\n$\r$\nClick Next to continue."
!define MUI_FINISHPAGE_RUN "$INSTDIR\Xfiler.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Open Xfiler now"
!define MUI_FINISHPAGE_SHOWREADME "$INSTDIR\USER_MANUAL.html"
!define MUI_FINISHPAGE_SHOWREADME_TEXT "Read the user manual"
!define MUI_FINISHPAGE_SHOWREADME_NOTCHECKED

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "LICENSE.txt"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Section "Xfiler (required)" SecMain
  SectionIn RO
  nsExec::Exec 'taskkill /F /IM Xfiler.exe'
  SetOutPath "$INSTDIR"
  File /r "..\dist\win-unpacked\*.*"
  File "..\dist\USER_MANUAL.html"
  WriteUninstaller "$INSTDIR\Uninstall Xfiler.exe"
  CreateDirectory "$SMPROGRAMS\${APP}"
  CreateShortCut "$SMPROGRAMS\${APP}\${APP}.lnk" "$INSTDIR\Xfiler.exe" "" "$INSTDIR\Xfiler.exe" 0 "" "" "File manager by ${COMPANY}"
  CreateShortCut "$SMPROGRAMS\${APP}\User manual.lnk" "$INSTDIR\USER_MANUAL.html"
  CreateShortCut "$SMPROGRAMS\${APP}\Uninstall ${APP}.lnk" "$INSTDIR\Uninstall Xfiler.exe"
  WriteRegStr HKCU "Software\${COMPANY}\${APP}" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayName" "${APP}"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTKEY}" "Publisher" "${COMPANY}"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayIcon" "$INSTDIR\Xfiler.exe"
  WriteRegStr HKCU "${UNINSTKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTKEY}" "UninstallString" '"$INSTDIR\Uninstall Xfiler.exe"'
  WriteRegStr HKCU "${UNINSTKEY}" "URLInfoAbout" "https://github.com/A6Git"
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${UNINSTKEY}" "EstimatedSize" $0
SectionEnd

Section "Desktop shortcut" SecDesk
  CreateShortCut "$DESKTOP\${APP}.lnk" "$INSTDIR\Xfiler.exe"
SectionEnd

Section "Open .xflr encrypted files with Xfiler" SecAssoc
  WriteRegStr HKCU "Software\Classes\.xflr" "" "Xfiler.Encrypted"
  WriteRegStr HKCU "Software\Classes\Xfiler.Encrypted" "" "Xfiler encrypted file"
  WriteRegStr HKCU "Software\Classes\Xfiler.Encrypted\DefaultIcon" "" "$INSTDIR\Xfiler.exe,0"
  WriteRegStr HKCU "Software\Classes\Xfiler.Encrypted\shell\open\command" "" '"$INSTDIR\Xfiler.exe" "%1"'
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd

LangString DESC_Main ${LANG_ENGLISH} "The Xfiler app and its user manual."
LangString DESC_Desk ${LANG_ENGLISH} "Put an Xfiler icon on the desktop."
LangString DESC_Assoc ${LANG_ENGLISH} "Double-click .xflr files to decrypt them in Xfiler."
!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SecMain} $(DESC_Main)
  !insertmacro MUI_DESCRIPTION_TEXT ${SecDesk} $(DESC_Desk)
  !insertmacro MUI_DESCRIPTION_TEXT ${SecAssoc} $(DESC_Assoc)
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Section "Uninstall"
  nsExec::Exec 'taskkill /F /IM Xfiler.exe'
  RMDir /r "$INSTDIR"
  Delete "$DESKTOP\${APP}.lnk"
  RMDir /r "$SMPROGRAMS\${APP}"
  DeleteRegKey HKCU "${UNINSTKEY}"
  DeleteRegKey HKCU "Software\${COMPANY}\${APP}"
  DeleteRegKey HKCU "Software\Classes\Xfiler.Encrypted"
  DeleteRegKey HKCU "Software\Classes\.xflr"
  MessageBox MB_OK "Xfiler was removed. Your vault, recycle bin and settings are kept in %APPDATA%\Xfiler — restore hidden files before deleting that folder."
SectionEnd
