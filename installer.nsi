; DeepSeek Harness Desktop — NSIS 安装脚本
; 用法: makensis /DAPP_DIR=... installer.nsi
Unicode true
!include "MUI2.nsh"
!include "FileFunc.nsh"

!define PRODUCT_NAME "DeepSeek Harness Desktop"
!define PRODUCT_VERSION "0.1.0"
!define PRODUCT_PUBLISHER "DeepSeek"
!define PRODUCT_WEB_SITE "https://github.com/deepseek-ai/deepseek-harness"
!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${PRODUCT_NAME}"
!define UNINST_ROOT_KEY "HKCU"

!ifndef APP_DIR
  !error "APP_DIR not defined"
!endif

Name "${PRODUCT_NAME}"
OutFile "dist\DSH-Desktop-Setup-${PRODUCT_VERSION}-x64.exe"
InstallDir "$LOCALAPPDATA\Programs\DeepSeek Harness Desktop"
InstallDirRegKey ${UNINST_ROOT_KEY} "${UNINST_KEY}" "InstallLocation"
RequestExecutionLevel user
SetCompressor /SOLID lzma

!define MUI_ABORTWARNING
!define MUI_ICON "${APP_DIR}\resources\dsh-desktop.ico"
!define MUI_UNICON "${APP_DIR}\resources\dsh-desktop.ico"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_COMPONENTS
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "SimpChinese"
!insertmacro MUI_LANGUAGE "English"

Section "MainSection" SEC01
  SetOutPath "$INSTDIR"
  File /r "${APP_DIR}\*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr ${UNINST_ROOT_KEY} "${UNINST_KEY}" "DisplayName" "${PRODUCT_NAME}"
  WriteRegStr ${UNINST_ROOT_KEY} "${UNINST_KEY}" "DisplayVersion" "${PRODUCT_VERSION}"
  WriteRegStr ${UNINST_ROOT_KEY} "${UNINST_KEY}" "Publisher" "${PRODUCT_PUBLISHER}"
  WriteRegStr ${UNINST_ROOT_KEY} "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\DSHDesktop.exe"
  WriteRegStr ${UNINST_ROOT_KEY} "${UNINST_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr ${UNINST_ROOT_KEY} "${UNINST_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegStr ${UNINST_ROOT_KEY} "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr ${UNINST_ROOT_KEY} "${UNINST_KEY}" "URLInfoAbout" "${PRODUCT_WEB_SITE}"
  WriteRegDWORD ${UNINST_ROOT_KEY} "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD ${UNINST_ROOT_KEY} "${UNINST_KEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD ${UNINST_ROOT_KEY} "${UNINST_KEY}" "EstimatedSize" "$0"

  CreateDirectory "$SMPROGRAMS\${PRODUCT_NAME}"
  CreateShortCut "$SMPROGRAMS\${PRODUCT_NAME}\${PRODUCT_NAME}.lnk" "$INSTDIR\DSHDesktop.exe" "" "$INSTDIR\DSHDesktop.exe" 0
  CreateShortCut "$SMPROGRAMS\${PRODUCT_NAME}\卸载 ${PRODUCT_NAME}.lnk" "$INSTDIR\Uninstall.exe"
  CreateShortCut "$DESKTOP\${PRODUCT_NAME}.lnk" "$INSTDIR\DSHDesktop.exe" "" "$INSTDIR\DSHDesktop.exe" 0
SectionEnd

Section "un.MainSection"
  ; 先结束正在运行的应用及其 dsh 服务器子进程(整个进程树),
  ; 避免文件占用导致程序目录删除残留、子进程变孤儿进程
  nsExec::Exec 'taskkill /F /T /IM DSHDesktop.exe'
  Sleep 1000

  Delete "$INSTDIR\Uninstall.exe"
  RMDir /r "$INSTDIR"
  ; 开始菜单目录含快捷方式文件,必须用 /r 才能删干净
  RMDir /r "$SMPROGRAMS\${PRODUCT_NAME}"
  Delete "$DESKTOP\${PRODUCT_NAME}.lnk"
  DeleteRegKey ${UNINST_ROOT_KEY} "${UNINST_KEY}"
SectionEnd

Section /o "同时删除用户数据(会话记录、模型配置、外观壁纸等)" un.Data
  ; 默认不勾选,与"卸载保留数据"的默认行为一致;
  ; 勾选后连 %APPDATA%\dsh-desktop 一并删除,实现完全干净卸载
  RMDir /r "$APPDATA\dsh-desktop"
SectionEnd
