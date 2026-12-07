; Preflight before the Tauri template copies files. Never choose NSIS Ignore on
; a locked binary: abort before copying instead, preserving the previous install.
!macro NSIS_HOOK_PREINSTALL
  InitPluginsDir
  SetOutPath "$PLUGINSDIR"
  File /oname=parley-close-existing.ps1 "${TAURIDIR}\installer\close-existing.ps1"
  SetOutPath "$INSTDIR"
  System::Call 'kernel32::SetEnvironmentVariableW(w "PARLEY_INSTALL_DIR", w "$INSTDIR") i.r0'
  ; Fresh installs do not need process enumeration at all.
  IfFileExists "$INSTDIR\parley-desktop.exe" parley_check_processes
  IfFileExists "$INSTDIR\resources\engine\llama-server.exe" parley_check_processes
  IfFileExists "$INSTDIR\engine\llama-server.exe" parley_check_processes parley_done

  parley_check_processes:
    nsExec::ExecToStack '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\parley-close-existing.ps1" -Action Scan'
    Pop $0
    Pop $1
    ${If} $0 == 2
      IfSilent parley_abort
      MessageBox MB_YESNOCANCEL|MB_ICONEXCLAMATION "Parley or its local model process is still running from this installation, even if no window is visible.$\r$\n$\r$\nAllow Setup to close only those processes? Unsaved work in Parley may be lost.$\r$\n$\r$\nChoose No to close them yourself, then retry; Cancel stops installation." IDYES parley_stop IDNO parley_retry_process
      Goto parley_abort
      parley_stop:
        nsExec::ExecToStack '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\parley-close-existing.ps1" -Action Stop'
        Pop $0
        Pop $1
        Sleep 500
        ${If} $0 == 0
          Goto parley_check_processes
        ${EndIf}
        MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Setup could not stop Parley. Close it in Task Manager, then retry. No application data has been deleted." IDRETRY parley_check_processes IDCANCEL parley_abort
      parley_retry_process:
        MessageBox MB_RETRYCANCEL|MB_ICONINFORMATION "Close the Parley and its local model processes from this installation, then choose Retry." IDRETRY parley_check_processes IDCANCEL parley_abort
    ${ElseIf} $0 != 0
      IfSilent parley_abort
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Setup could not check running processes. Close Parley and retry, or cancel. Windows PowerShell or process access may be restricted." IDRETRY parley_check_processes IDCANCEL parley_abort
    ${EndIf}

  ; A file can be locked by antivirus, another user, or permissions, even if no
  ; Parley process is visible. Probe before *any* application files are copied.
  parley_check_main:
    IfFileExists "$INSTDIR\parley-desktop.exe" 0 parley_check_engine
    System::Call 'kernel32::CreateFileW(w "$INSTDIR\parley-desktop.exe", i 0x40000000, i 0, p 0, i 3, i 0x80, p 0) p.r0'
    ${If} $0 == -1
      IfSilent parley_abort
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Windows cannot write to $INSTDIR\parley-desktop.exe. Close Parley in Task Manager, or check file permissions and antivirus. Retry after the file is unlocked; Cancel exits without replacing the app." IDRETRY parley_check_processes IDCANCEL parley_abort
    ${EndIf}
    System::Call 'kernel32::CloseHandle(p r0) i.r1'
  parley_check_engine:
    IfFileExists "$INSTDIR\resources\engine\llama-server.exe" 0 parley_check_engine_alt
    System::Call 'kernel32::CreateFileW(w "$INSTDIR\resources\engine\llama-server.exe", i 0x40000000, i 0, p 0, i 3, i 0x80, p 0) p.r0'
    ${If} $0 == -1
      IfSilent parley_abort
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "The installed local model engine is locked. Close Parley and retry, or cancel." IDRETRY parley_check_processes IDCANCEL parley_abort
    ${EndIf}
    System::Call 'kernel32::CloseHandle(p r0) i.r1'
  parley_check_engine_alt:
    IfFileExists "$INSTDIR\engine\llama-server.exe" 0 parley_ready
    System::Call 'kernel32::CreateFileW(w "$INSTDIR\engine\llama-server.exe", i 0x40000000, i 0, p 0, i 3, i 0x80, p 0) p.r0'
    ${If} $0 == -1
      IfSilent parley_abort
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "The installed local model engine is locked. Close Parley and retry, or cancel." IDRETRY parley_check_processes IDCANCEL parley_abort
    ${EndIf}
    System::Call 'kernel32::CloseHandle(p r0) i.r1'
  parley_ready:
    Goto parley_done
  parley_abort:
    SetErrorLevel 2
    Abort "Installation cancelled before replacing Parley files."
  parley_done:
!macroend
