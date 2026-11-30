//go:build !windows

package browserpilot

import (
	"context"
	"net"
)

func dialLocalSocket(ctx context.Context, path string) (net.Conn, error) {
	var d net.Dialer
	return d.DialContext(ctx, "unix", path)
}
