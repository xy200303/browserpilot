package browserpilot

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"
)

// Endpoint 描述 `/api/*` 程序面的连接参数（本地读 mcp.json，或远程传入 API + Token）。
type Endpoint struct {
	URL   string `json:"url,omitempty"`
	API   string `json:"api"`
	Token string `json:"token"`
}

// Label 返回用于日志和报错提示的目标地址。
func (e Endpoint) Label() string {
	if e.API != "" {
		return e.API
	}
	if e.URL != "" {
		return e.URL
	}
	return "unknown"
}

// NormalizeAPIURL 规范化 `/api` 地址（若仅传了根域名如 http://host:39221 则自动补全 /api）。
func NormalizeAPIURL(raw string) string {
	trimmed := strings.TrimRight(strings.TrimSpace(raw), "/")
	if trimmed == "" {
		return ""
	}
	parsed, err := url.Parse(trimmed)
	if err == nil && parsed.Scheme != "" && parsed.Host != "" && (parsed.Path == "" || parsed.Path == "/") {
		return trimmed + "/api"
	}
	return trimmed
}

// RemoteEndpoint 构造远程 HTTP `/api` 端点。
func RemoteEndpoint(api, token string) (Endpoint, error) {
	cleanAPI := NormalizeAPIURL(api)
	cleanToken := strings.TrimSpace(token)
	if cleanAPI == "" || cleanToken == "" {
		return Endpoint{}, newTransportError("远程调用需要同时提供 api 地址和 token")
	}
	return Endpoint{API: cleanAPI, Token: cleanToken}, nil
}

// ImagePart 是截图类工具的图片内容。App 把它放在载荷的同级 image 字段里。
type ImagePart struct {
	MimeType string
	Data     []byte
}

// ToolInfo 是工具目录里的一项。
type ToolInfo struct {
	Name        string `json:"name"`
	Description string `json:"description"`
	InputSchema any    `json:"inputSchema"`
}

// CallResult 是一次工具调用的结果：载荷加上可选的图片。
type CallResult struct {
	Data  map[string]any
	Image *ImagePart
}

// EventRecord 是一条事件。
type EventRecord struct {
	Seq     int64          `json:"seq"`
	Type    string         `json:"type"`
	At      int64          `json:"at"`
	Env     string         `json:"env"`
	TabID   string         `json:"tabId"`
	Payload map[string]any `json:"payload"`
}

// EventWaitOptions 是长轮询的参数。Since 为 nil 表示只看新事件。
type EventWaitOptions struct {
	Since *int64
	Types []string
	Env   string
	TabID string
	Wait  time.Duration
	Limit int
}

// EventWaitResult 是一次长轮询的结果。
type EventWaitResult struct {
	Epoch   string        `json:"epoch"`
	Seq     int64         `json:"seq"`
	Events  []EventRecord `json:"events"`
	More    bool          `json:"more"`
	Timeout bool          `json:"timeout"`
	Reset   bool          `json:"reset"`
	Busy    bool          `json:"busy"`
}

const (
	defaultTimeout = 120 * time.Second
	maxEventWait   = 25 * time.Second
)

var (
	loopbackHTTPClient = &http.Client{
		Transport: &http.Transport{
			Proxy:               nil,
			MaxIdleConns:        32,
			MaxIdleConnsPerHost: 32,
			IdleConnTimeout:     60 * time.Second,
		},
	}
	remoteHTTPClient = &http.Client{
		Transport: &http.Transport{
			Proxy:               http.ProxyFromEnvironment,
			MaxIdleConns:        32,
			MaxIdleConnsPerHost: 32,
			IdleConnTimeout:     60 * time.Second,
		},
	}
	// httpClient 供包内下载 GitHub Release 产物等外部 HTTPS 请求共用（遵循环境代理配置）。
	httpClient = remoteHTTPClient
)

func isLoopbackAPI(raw string) bool {
	u, err := url.Parse(raw)
	if err != nil {
		return false
	}
	host := strings.ToLower(u.Hostname())
	return host == "127.0.0.1" || host == "localhost" || host == "::1"
}

// Transport 负责和程序面 `/api/*` 通信。
type Transport struct {
	Endpoint Endpoint
	Timeout  time.Duration

	mu     sync.Mutex
	closed bool
}

// NewTransport 用给定端点建一个传输层。
func NewTransport(endpoint Endpoint) *Transport {
	endpoint.API = NormalizeAPIURL(endpoint.API)
	endpoint.Token = strings.TrimSpace(endpoint.Token)
	return &Transport{Endpoint: endpoint, Timeout: defaultTimeout}
}

// ReadEndpoint 读取 App 写下的 mcp.json。
func ReadEndpoint(file string) (Endpoint, error) {
	if file == "" {
		file = MCPFilePath()
	}
	raw, err := os.ReadFile(file)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return Endpoint{}, newTransportError(
				fmt.Sprintf("没找到 %s。要么 BrowserPilot 没启动过，要么 MCP 在设置里被关掉了。", file), err)
		}
		return Endpoint{}, newTransportError("读不了 "+file, err)
	}
	var saved Endpoint
	if err := json.Unmarshal(raw, &saved); err != nil {
		return Endpoint{}, newTransportError(file+" 不是合法的 JSON", err)
	}
	if saved.Token == "" {
		return Endpoint{}, newTransportError(file + " 里缺 token")
	}
	if saved.API == "" {
		return Endpoint{}, newInstallError(fmt.Sprintf(
			"本机装的 BrowserPilot 太旧，没有 /api（对应 SDK v%s）。请升级，或用 BROWSERPILOT_EXE 指定新版本。",
			APPVersion))
	}
	saved.API = NormalizeAPIURL(saved.API)
	saved.Token = strings.TrimSpace(saved.Token)
	return saved, nil
}

// Ping 探活：App 没起来、端口被占、token 过期都返回 false。
func (t *Transport) Ping(ctx context.Context) bool {
	return t.ping(ctx, 2*time.Second)
}

func (t *Transport) ping(ctx context.Context, timeout time.Duration) bool {
	_, err := t.request(ctx, http.MethodGet, "/tools", nil, timeout)
	return err == nil
}

// Tools 拿全量工具目录（不受 toolMode 影响）。
func (t *Transport) Tools(ctx context.Context) []ToolInfo {
	var payload struct {
		Tools []ToolInfo `json:"tools"`
	}
	if _, err := t.request(ctx, http.MethodGet, "/tools", nil, 10*time.Second, &payload); err != nil {
		return nil
	}
	return payload.Tools
}

// Call 调用一个工具。
func (t *Transport) Call(ctx context.Context, name string, args map[string]any) (*CallResult, error) {
	return t.CallWithTimeout(ctx, name, args, t.Timeout)
}

// CallWithTimeout 用指定超时调用一个工具。
func (t *Transport) CallWithTimeout(ctx context.Context, name string, args map[string]any, timeout time.Duration) (*CallResult, error) {
	return t.call(ctx, name, args, timeout)
}

func (t *Transport) call(ctx context.Context, name string, args map[string]any, timeout time.Duration) (*CallResult, error) {
	if args == nil {
		args = map[string]any{}
	}
	payload := map[string]any{}
	if _, err := t.request(ctx, http.MethodPost, "/call", map[string]any{"tool": name, "args": args}, timeout, &payload); err != nil {
		return nil, err
	}
	image := (*ImagePart)(nil)
	if raw, ok := payload["image"].(map[string]any); ok {
		if encoded, ok := raw["data"].(string); ok && encoded != "" {
			data, decodeErr := base64.StdEncoding.DecodeString(encoded)
			if decodeErr != nil {
				return nil, newTransportError(name+" 的图片不是合法 base64", decodeErr)
			}
			mime, _ := raw["mimeType"].(string)
			if mime == "" {
				mime = "image/png"
			}
			image = &ImagePart{MimeType: mime, Data: data}
		}
	}
	delete(payload, "image")
	if ok, exists := payload["ok"].(bool); exists && !ok {
		return nil, newToolError(name, payload)
	}
	return &CallResult{Data: payload, Image: image}, nil
}

// WaitEvents 长轮询取一批事件。
func (t *Transport) WaitEvents(ctx context.Context, opts EventWaitOptions) (*EventWaitResult, error) {
	wait := opts.Wait
	if wait <= 0 {
		wait = maxEventWait
	}
	if wait > maxEventWait {
		wait = maxEventWait
	}
	body := map[string]any{"wait": wait.Milliseconds()}
	if opts.Since != nil {
		body["since"] = *opts.Since
	}
	if len(opts.Types) > 0 {
		body["types"] = opts.Types
	}
	if opts.Env != "" {
		body["env"] = opts.Env
	}
	if opts.TabID != "" {
		body["tabId"] = opts.TabID
	}
	if opts.Limit > 0 {
		body["limit"] = opts.Limit
	}
	result := &EventWaitResult{}
	if _, err := t.request(ctx, http.MethodPost, "/events", body, wait+10*time.Second, result); err != nil {
		return nil, err
	}
	return result, nil
}

// Close 关闭传输层。
func (t *Transport) Close() error {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.closed = true
	return nil
}

func (t *Transport) request(ctx context.Context, method, path string, body any, timeout time.Duration, out ...any) ([]byte, error) {
	t.mu.Lock()
	closed := t.closed
	ep := t.Endpoint
	t.mu.Unlock()
	if closed {
		return nil, newTransportError("连接已经关了")
	}
	if ep.API == "" || ep.Token == "" {
		return nil, newTransportError("端点需要同时提供 api 和 token")
	}
	reqCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	var reader io.Reader
	if body != nil {
		encoded, err := json.Marshal(body)
		if err != nil {
			return nil, newTransportError("参数序列化失败", err)
		}
		reader = bytes.NewReader(encoded)
	}

	client := remoteHTTPClient
	if isLoopbackAPI(ep.API) {
		client = loopbackHTTPClient
	}
	urlStr := strings.TrimRight(ep.API, "/") + path
	request, err := http.NewRequestWithContext(reqCtx, method, urlStr, reader)
	if err != nil {
		return nil, newTransportError("拼不出请求", err)
	}
	request.Header.Set("Authorization", "Bearer "+ep.Token)
	if body != nil {
		request.Header.Set("Content-Type", "application/json")
	}

	response, err := client.Do(request)
	if err != nil {
		if errors.Is(err, context.DeadlineExceeded) || errors.Is(reqCtx.Err(), context.DeadlineExceeded) {
			return nil, newTransportError(fmt.Sprintf("等了 %dms 没回应", timeout.Milliseconds()))
		}
		return nil, newTransportError("连不上 "+urlStr, err)
	}
	defer response.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(response.Body, 32<<20))
	if err != nil {
		if errors.Is(err, context.DeadlineExceeded) || errors.Is(reqCtx.Err(), context.DeadlineExceeded) {
			return nil, newTransportError(fmt.Sprintf("等了 %dms 没回应", timeout.Milliseconds()))
		}
		return nil, newTransportError("读响应失败 "+urlStr, err)
	}

	switch {
	case response.StatusCode == http.StatusUnauthorized:
		return nil, newTransportError("token 不对，请检查 token 或重新读一遍 mcp.json")
	case response.StatusCode == http.StatusForbidden:
		return nil, newTransportError("被 Origin 校验挡下了")
	case response.StatusCode >= 400:
		return nil, newTransportError(fmt.Sprintf("HTTP %d %s", response.StatusCode, clip(string(raw), 200)))
	}

	if len(out) > 0 && out[0] != nil {
		if err := json.Unmarshal(raw, out[0]); err != nil {
			return nil, newTransportError(path+" 返回的不是 JSON："+clip(string(raw), 200), err)
		}
	}
	return raw, nil
}

func clip(text string, limit int) string {
	runes := []rune(text)
	if len(runes) <= limit {
		return text
	}
	return string(runes[:limit])
}
