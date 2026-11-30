//go:build windows

package main

import (
	"os/exec"
	"syscall"
)

func enableUTF8Console() {
	kernel32 := syscall.NewLazyDLL("kernel32.dll")
	kernel32.NewProc("SetConsoleOutputCP").Call(65001)
	kernel32.NewProc("SetConsoleCP").Call(65001)
}

func detachProcess(cmd *exec.Cmd) {
	// DETACHED_PROCESS (0x08) | CREATE_NEW_PROCESS_GROUP (0x200)
	cmd.SysProcAttr = &syscall.SysProcAttr{CreationFlags: 0x00000008 | 0x00000200}
}
