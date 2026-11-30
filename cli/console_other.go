//go:build !windows

package main

import (
	"context"
	"net"
	"os/exec"
	"syscall"
)

func enableUTF8Console() {}

func detachProcess(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
}

func dialLocalSocket(ctx context.Context, path string) (net.Conn, error) {
	var d net.Dialer
	return d.DialContext(ctx, "unix", path)
}
