//go:build !windows

package main

import (
	"os/exec"
	"syscall"
)

func enableUTF8Console() {}

func detachProcess(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
}
