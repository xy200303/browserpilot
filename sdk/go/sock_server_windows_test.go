//go:build windows

package browserpilot

import (
	"bufio"
	"bytes"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"sync/atomic"
	"syscall"
	"testing"
	"time"
	"unsafe"
)

func serveSinglePipeConn(handle syscall.Handle, handler http.Handler) {
	file := os.NewFile(uintptr(handle), "test-pipe")
	if file == nil {
		return
	}
	req, err := http.ReadRequest(bufio.NewReader(file))
	if err != nil {
		return
	}
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	res := rec.Result()
	defer res.Body.Close()
	body, _ := io.ReadAll(res.Body)
	var out bytes.Buffer
	fmt.Fprintf(&out, "HTTP/1.1 %d %s\r\n", res.StatusCode, http.StatusText(res.StatusCode))
	for k, vals := range res.Header {
		for _, v := range vals {
			fmt.Fprintf(&out, "%s: %s\r\n", k, v)
		}
	}
	fmt.Fprintf(&out, "Content-Length: %d\r\nConnection: close\r\n\r\n", len(body))
	out.Write(body)
	_, _ = file.Write(out.Bytes())
}

var pipeSeq uint64

func startLocalSocketTestServer(t *testing.T, handler http.Handler) string {
	t.Helper()
	id := atomic.AddUint64(&pipeSeq, 1)
	pipeName := fmt.Sprintf(`\\.\pipe\bp-go-test-%d-%d-%d`, os.Getpid(), time.Now().UnixNano(), id)

	kernel32 := syscall.NewLazyDLL("kernel32.dll")
	procCreateNamedPipeW := kernel32.NewProc("CreateNamedPipeW")
	procConnectNamedPipe := kernel32.NewProc("ConnectNamedPipe")
	procDisconnectNamedPipe := kernel32.NewProc("DisconnectNamedPipe")
	procFlushFileBuffers := kernel32.NewProc("FlushFileBuffers")

	var stopped int32
	ready := make(chan struct{})

	createInstance := func() syscall.Handle {
		namePtr, err := syscall.UTF16PtrFromString(pipeName)
		if err != nil {
			return syscall.InvalidHandle
		}
		r1, _, _ := procCreateNamedPipeW.Call(
			uintptr(unsafe.Pointer(namePtr)),
			0x00000003,
			0x00000000,
			16,
			65536,
			65536,
			0,
			0,
		)
		return syscall.Handle(r1)
	}

	go func() {
		first := true
		var nextHandle syscall.Handle
		for atomic.LoadInt32(&stopped) == 0 {
			handle := nextHandle
			nextHandle = 0
			if handle == 0 || handle == syscall.InvalidHandle {
				handle = createInstance()
			}
			if handle == syscall.InvalidHandle || handle == 0 {
				if first {
					close(ready)
				}
				return
			}
			if first {
				first = false
				close(ready)
			}
			ok, _, callErr := procConnectNamedPipe.Call(uintptr(handle), 0)
			if ok == 0 && callErr != syscall.Errno(535) {
				_ = syscall.CloseHandle(handle)
				continue
			}
			if atomic.LoadInt32(&stopped) != 0 {
				_ = syscall.CloseHandle(handle)
				return
			}
			nextHandle = createInstance()
			go func(h syscall.Handle) {
				defer func() {
					procFlushFileBuffers.Call(uintptr(h))
					procDisconnectNamedPipe.Call(uintptr(h))
					_ = syscall.CloseHandle(h)
				}()
				serveSinglePipeConn(h, handler)
			}(handle)
		}
		if nextHandle != 0 && nextHandle != syscall.InvalidHandle {
			_ = syscall.CloseHandle(nextHandle)
		}
	}()

	<-ready
	t.Cleanup(func() {
		atomic.StoreInt32(&stopped, 1)
		if f, err := os.OpenFile(pipeName, os.O_RDWR, 0); err == nil {
			_ = f.Close()
		}
	})
	return pipeName
}
