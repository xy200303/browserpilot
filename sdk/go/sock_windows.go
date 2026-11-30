//go:build windows

package browserpilot

import (
	"context"
	"net"
	"os"
	"syscall"
	"time"
)

type pipeAddr string

func (p pipeAddr) Network() string { return "pipe" }
func (p pipeAddr) String() string  { return string(p) }

type pipeConn struct {
	*os.File
}

func (p pipeConn) LocalAddr() net.Addr  { return pipeAddr(p.Name()) }
func (p pipeConn) RemoteAddr() net.Addr { return pipeAddr(p.Name()) }

func dialLocalSocket(ctx context.Context, path string) (net.Conn, error) {
	ptr, err := syscall.UTF16PtrFromString(path)
	if err != nil {
		return nil, err
	}
	deadline := time.Now().Add(2 * time.Second)
	for {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		handle, openErr := syscall.CreateFile(
			ptr,
			syscall.GENERIC_READ|syscall.GENERIC_WRITE,
			0,
			nil,
			syscall.OPEN_EXISTING,
			syscall.FILE_FLAG_OVERLAPPED,
			0,
		)
		if openErr == nil {
			file := os.NewFile(uintptr(handle), path)
			if file == nil {
				_ = syscall.CloseHandle(handle)
				return nil, os.ErrInvalid
			}
			return pipeConn{File: file}, nil
		}
		// ERROR_PIPE_BUSY (231)：服务端正在轮转下一个管道实例，稍等重连
		if openErr != syscall.Errno(231) || time.Now().After(deadline) {
			return nil, openErr
		}
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-time.After(5 * time.Millisecond):
		}
	}
}
