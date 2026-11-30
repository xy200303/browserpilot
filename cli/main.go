package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

type targetConfig struct {
	Sock  string
	API   string
	Token string
}

func (t targetConfig) isRemote() bool {
	return t.API != ""
}

func main() {
	enableUTF8Console()
	cfg, rest, err := extractGlobalFlags(os.Args[1:])
	if err != nil {
		exit(err)
	}
	if len(rest) < 1 {
		usage()
		os.Exit(2)
	}
	switch rest[0] {
	case "tools":
		exit(printTools(cfg))
	case "search":
		exit(searchTools(cfg, rest[1:]))
	case "schema":
		if len(rest) < 2 {
			usage()
			os.Exit(2)
		}
		exit(printSchema(cfg, rest[1]))
	case "call":
		if len(rest) < 2 {
			usage()
			os.Exit(2)
		}
		exit(callTool(cfg, rest[1], rest[2:]))
	default:
		usage()
		os.Exit(2)
	}
}

func usage() {
	fmt.Fprintln(os.Stderr, "用法: browserpilot [--sock 路径 | --api 地址 --token 令牌] <tools | search <关键词> [--page N] [--page-size N] [--json] | schema <工具> | call <工具> [--json '{}'] [--json-file 文件] [--env 环境] [--tabId 标签] [--name 名称]>")
}

func exit(err error) {
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func extractGlobalFlags(args []string) (targetConfig, []string, error) {
	cfg := targetConfig{
		Sock:  strings.TrimSpace(os.Getenv("BROWSERPILOT_SOCK")),
		API:   strings.TrimRight(strings.TrimSpace(os.Getenv("BROWSERPILOT_API")), "/"),
		Token: strings.TrimSpace(os.Getenv("BROWSERPILOT_TOKEN")),
	}
	var rest []string
	for i := 0; i < len(args); i++ {
		switch args[i] {
		case "--api":
			if i+1 >= len(args) {
				return cfg, nil, fmt.Errorf("--api 需要远程 /api 地址，例如 https://host/api")
			}
			i++
			cfg.API = strings.TrimRight(strings.TrimSpace(args[i]), "/")
		case "--token":
			if i+1 >= len(args) {
				return cfg, nil, fmt.Errorf("--token 需要 Bearer 令牌")
			}
			i++
			cfg.Token = strings.TrimSpace(args[i])
		case "--sock":
			if i+1 >= len(args) {
				return cfg, nil, fmt.Errorf("--sock 需要本地 Socket 路径")
			}
			i++
			cfg.Sock = strings.TrimSpace(args[i])
		default:
			rest = append(rest, args[i])
		}
	}
	if cfg.API != "" && cfg.Token == "" {
		return cfg, nil, fmt.Errorf("远程模式指定了 --api / BROWSERPILOT_API，还需提供 --token / BROWSERPILOT_TOKEN")
	}
	if cfg.API == "" && cfg.Sock == "" {
		cfg.Sock = defaultSockPath()
	}
	return cfg, rest, nil
}

const maxBodyBytes = 32 << 20

func readBodyLimited(r io.Reader) ([]byte, error) {
	return io.ReadAll(io.LimitReader(r, maxBodyBytes))
}

func userDataDir() string {
	home, _ := os.UserHomeDir()
	switch runtime.GOOS {
	case "windows":
		root := os.Getenv("APPDATA")
		if root == "" {
			root = filepath.Join(home, "AppData", "Roaming")
		}
		return filepath.Join(root, "BrowserPilot")
	case "darwin":
		return filepath.Join(home, "Library", "Application Support", "BrowserPilot")
	default:
		root := os.Getenv("XDG_CONFIG_HOME")
		if root == "" {
			root = filepath.Join(home, ".config")
		}
		return filepath.Join(root, "BrowserPilot")
	}
}

func defaultSockPath() string {
	dir := userDataDir()
	norm := strings.ToLower(strings.TrimRight(strings.ReplaceAll(dir, "\\", "/"), "/"))
	sum := sha256.Sum256([]byte(norm))
	hash := hex.EncodeToString(sum[:])[:12]
	if runtime.GOOS == "windows" {
		return `\\.\pipe\browserpilot-` + hash
	}
	candidate := filepath.Join(dir, "browserpilot.sock")
	if len(candidate) >= 100 {
		return "/tmp/browserpilot-" + hash + ".sock"
	}
	return candidate
}

func isLoopbackURL(raw string) bool {
	u, err := url.Parse(raw)
	if err != nil {
		return false
	}
	host := strings.ToLower(u.Hostname())
	return host == "127.0.0.1" || host == "localhost" || host == "::1"
}

func buildClient(cfg targetConfig, timeout time.Duration) (*http.Client, string) {
	if cfg.isRemote() {
		var proxyFunc func(*http.Request) (*url.URL, error)
		if !isLoopbackURL(cfg.API) {
			proxyFunc = http.ProxyFromEnvironment
		}
		return &http.Client{
			Timeout: timeout,
			Transport: &http.Transport{
				Proxy:               proxyFunc,
				MaxIdleConns:        8,
				MaxIdleConnsPerHost: 8,
				IdleConnTimeout:     30 * time.Second,
			},
		}, cfg.API
	}
	sock := cfg.Sock
	return &http.Client{
		Timeout: timeout,
		Transport: &http.Transport{
			DisableKeepAlives: true,
			DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
				return dialLocalSocket(ctx, sock)
			},
		},
	}, "http://browserpilot.local/api"
}

func pingTarget(cfg targetConfig) error {
	client, base := buildClient(cfg, 2*time.Second)
	req, err := http.NewRequest(http.MethodGet, base+"/tools", nil)
	if err != nil {
		return err
	}
	if cfg.isRemote() {
		req.Header.Set("Authorization", "Bearer "+cfg.Token)
	}
	res, err := client.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, 64<<10))
	if res.StatusCode == http.StatusUnauthorized {
		return fmt.Errorf("远程鉴权失败 (401)：请检查 --token / BROWSERPILOT_TOKEN")
	}
	if res.StatusCode >= 400 {
		return fmt.Errorf("状态 %d", res.StatusCode)
	}
	return nil
}

var (
	launched bool
	started  = time.Now()
)

func ensureReady(cfg targetConfig) error {
	// 远程模式直接连，绝不在本机拉起桌面进程
	if cfg.isRemote() {
		return nil
	}
	if pingTarget(cfg) == nil {
		return nil
	}
	deadline := time.Now().Add(45 * time.Second)
	for {
		if pingTarget(cfg) == nil {
			return nil
		}
		if time.Now().After(deadline) {
			return fmt.Errorf("BrowserPilot 本地通道 %s 未就绪", cfg.Sock)
		}
		if time.Since(started) > 1200*time.Millisecond && !launched {
			launched = true
			startApp()
		}
		time.Sleep(350 * time.Millisecond)
	}
}

func findAppExecutable() string {
	if exe := strings.TrimSpace(os.Getenv("BROWSERPILOT_EXE")); exe != "" {
		return exe
	}
	if self, err := os.Executable(); err == nil {
		dir := filepath.Dir(self)
		var rels []string
		switch runtime.GOOS {
		case "windows":
			rels = []string{filepath.Join(dir, "..", "..", "BrowserPilot.exe")}
		case "darwin":
			rels = []string{filepath.Join(dir, "..", "..", "MacOS", "BrowserPilot")}
		default:
			rels = []string{filepath.Join(dir, "..", "..", "BrowserPilot")}
		}
		for _, candidate := range rels {
			if info, statErr := os.Stat(candidate); statErr == nil && !info.IsDir() {
				return candidate
			}
		}
	}
	home, _ := os.UserHomeDir()
	var candidates []string
	switch runtime.GOOS {
	case "windows":
		local := os.Getenv("LOCALAPPDATA")
		if local == "" {
			local = filepath.Join(home, "AppData", "Local")
		}
		candidates = []string{filepath.Join(local, "Programs", "BrowserPilot", "BrowserPilot.exe")}
	case "darwin":
		candidates = []string{
			"/Applications/BrowserPilot.app/Contents/MacOS/BrowserPilot",
			filepath.Join(home, "Applications", "BrowserPilot.app", "Contents", "MacOS", "BrowserPilot"),
		}
	default:
		candidates = []string{
			"/opt/BrowserPilot/BrowserPilot",
			"/usr/local/bin/browserpilot-desktop",
		}
	}
	for _, candidate := range candidates {
		if info, err := os.Stat(candidate); err == nil && !info.IsDir() {
			return candidate
		}
	}
	return ""
}

func spawnDetached(command *exec.Cmd) {
	detachProcess(command)
	if err := command.Start(); err == nil && command.Process != nil {
		_ = command.Process.Release()
	}
}

func startApp() {
	if exe := findAppExecutable(); exe != "" {
		spawnDetached(exec.Command(exe))
		return
	}
	root := findRepo()
	if root == "" {
		return
	}
	command := exec.Command("npm", "run", "dev")
	if runtime.GOOS == "windows" {
		command = exec.Command("cmd", "/c", "npm", "run", "dev")
	}
	command.Dir = root
	spawnDetached(command)
}

func findRepo() string {
	cwd, err := os.Getwd()
	if err != nil {
		return ""
	}
	dir := cwd
	for i := 0; i < 6; i++ {
		if _, err := os.Stat(filepath.Join(dir, "package.json")); err == nil {
			raw, _ := os.ReadFile(filepath.Join(dir, "package.json"))
			if bytes.Contains(raw, []byte(`"browserpilot"`)) {
				return dir
			}
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			break
		}
		dir = parent
	}
	return ""
}

func apiCall(cfg targetConfig, name string, args map[string]any) (map[string]any, error) {
	if err := ensureReady(cfg); err != nil {
		return nil, err
	}
	client, base := buildClient(cfg, 3800*time.Second)
	body, _ := json.Marshal(map[string]any{"tool": name, "args": args})
	req, err := http.NewRequest(http.MethodPost, base+"/call", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	if cfg.isRemote() {
		req.Header.Set("Authorization", "Bearer "+cfg.Token)
	}
	req.Header.Set("Content-Type", "application/json")
	res, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	raw, err := readBodyLimited(res.Body)
	if err != nil {
		return nil, err
	}
	if res.StatusCode == http.StatusUnauthorized {
		return nil, fmt.Errorf("远程鉴权失败 (401)：请检查 --token / BROWSERPILOT_TOKEN")
	}
	if res.StatusCode >= 400 {
		return nil, fmt.Errorf("状态 %d: %s", res.StatusCode, strings.TrimSpace(string(raw)))
	}
	var payload map[string]any
	if err := json.Unmarshal(raw, &payload); err != nil {
		return nil, fmt.Errorf("%s", string(raw))
	}
	return payload, nil
}

func fullTools(cfg targetConfig) ([]any, error) {
	if err := ensureReady(cfg); err != nil {
		return nil, err
	}
	client, base := buildClient(cfg, 15*time.Second)
	req, err := http.NewRequest(http.MethodGet, base+"/tools", nil)
	if err != nil {
		return nil, err
	}
	if cfg.isRemote() {
		req.Header.Set("Authorization", "Bearer "+cfg.Token)
	}
	res, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	raw, err := readBodyLimited(res.Body)
	if err != nil {
		return nil, err
	}
	if res.StatusCode == http.StatusUnauthorized {
		return nil, fmt.Errorf("远程鉴权失败 (401)：请检查 --token / BROWSERPILOT_TOKEN")
	}
	if res.StatusCode >= 400 {
		return nil, fmt.Errorf("状态 %d: %s", res.StatusCode, strings.TrimSpace(string(raw)))
	}
	var payload struct {
		Tools []any `json:"tools"`
	}
	if err := json.Unmarshal(raw, &payload); err != nil {
		return nil, err
	}
	if len(payload.Tools) == 0 {
		return nil, fmt.Errorf("没有拿到工具列表")
	}
	return payload.Tools, nil
}

func printTools(cfg targetConfig) error {
	tools, err := fullTools(cfg)
	if err != nil {
		return err
	}
	for _, item := range tools {
		tool, _ := item.(map[string]any)
		fmt.Printf("%s\t%s\n", tool["name"], tool["description"])
	}
	return nil
}

func searchTools(cfg targetConfig, args []string) error {
	page := 1
	size := 10
	jsonOut := false
	var words []string
	for i := 0; i < len(args); i++ {
		switch args[i] {
		case "--page", "-p":
			if i+1 >= len(args) {
				return fmt.Errorf("--page 需要一个数字")
			}
			i++
			page = atoiOr(args[i], 1)
		case "--page-size", "-n", "--size":
			if i+1 >= len(args) {
				return fmt.Errorf("--page-size 需要一个数字")
			}
			i++
			size = atoiOr(args[i], 10)
		case "--json":
			jsonOut = true
		default:
			words = append(words, args[i])
		}
	}
	if len(words) == 0 {
		return fmt.Errorf("用法: browserpilot search <关键词> [--page N] [--page-size N] [--json]")
	}
	if page < 1 {
		page = 1
	}
	if size < 1 {
		size = 10
	}
	if size > 50 {
		size = 50
	}
	query := strings.Join(words, " ")
	data, err := apiCall(cfg, "search_tools", map[string]any{
		"query":     query,
		"page":      page,
		"page_size": size,
	})
	if err != nil {
		return err
	}
	encoded, _ := json.Marshal(data)
	if jsonOut {
		fmt.Println(string(encoded))
		return nil
	}
	var payload struct {
		Total    int `json:"total"`
		Page     int `json:"page"`
		Pages    int `json:"pages"`
		PageSize int `json:"page_size"`
		Tools    []struct {
			Name        string `json:"name"`
			Group       string `json:"group"`
			Description string `json:"description"`
		} `json:"tools"`
	}
	if err := json.Unmarshal(encoded, &payload); err != nil {
		return err
	}
	if payload.Total == 0 {
		fmt.Printf("没有匹配「%s」的工具\n", query)
		return nil
	}
	from := (payload.Page-1)*payload.PageSize + 1
	to := from + len(payload.Tools) - 1
	fmt.Printf("「%s」第 %d/%d 页，%d-%d / %d 个\n\n", query, payload.Page, payload.Pages, from, to, payload.Total)
	for _, tool := range payload.Tools {
		desc := shorten(strings.ReplaceAll(tool.Description, "\n", " "), 100)
		fmt.Printf("%s\t[%s]\t%s\n", tool.Name, tool.Group, desc)
	}
	if payload.Page < payload.Pages {
		fmt.Printf("\n下一页: browserpilot search %s --page %d --page-size %d\n", query, payload.Page+1, size)
	}
	fmt.Println("\n看参数: browserpilot schema <工具>")
	return nil
}

func shorten(text string, limit int) string {
	runes := []rune(text)
	if len(runes) <= limit {
		return text
	}
	return string(runes[:limit]) + "…"
}

func atoiOr(text string, fallback int) int {
	value := 0
	ok := true
	for _, c := range text {
		if c < '0' || c > '9' {
			ok = false
			break
		}
		value = value*10 + int(c-'0')
	}
	if !ok {
		return fallback
	}
	return value
}

func printSchema(cfg targetConfig, name string) error {
	tools, err := fullTools(cfg)
	if err != nil {
		return err
	}
	for _, item := range tools {
		tool, _ := item.(map[string]any)
		if tool["name"] == name {
			encoded, _ := json.MarshalIndent(tool, "", "  ")
			fmt.Println(string(encoded))
			return nil
		}
	}
	return fmt.Errorf("没有这个工具 %s", name)
}

func callTool(cfg targetConfig, name string, args []string) error {
	payload := map[string]any{}
	for i := 0; i < len(args); i++ {
		switch args[i] {
		case "--json":
			if i+1 >= len(args) {
				return fmt.Errorf("--json 需要一段 JSON 对象字符串")
			}
			i++
			var parsed map[string]any
			if err := json.Unmarshal([]byte(args[i]), &parsed); err != nil {
				return err
			}
			if parsed == nil {
				return fmt.Errorf("--json 必须是 JSON 对象")
			}
			for key, value := range parsed {
				payload[key] = value
			}
		case "--json-file":
			if i+1 >= len(args) {
				return fmt.Errorf("--json-file 需要文件路径")
			}
			i++
			raw, err := os.ReadFile(args[i])
			if err != nil {
				return err
			}
			var parsed any
			if err := json.Unmarshal(raw, &parsed); err != nil {
				return err
			}
			if rows, ok := parsed.([]any); ok {
				payload["rows"] = rows
			} else if object, ok := parsed.(map[string]any); ok {
				for key, value := range object {
					payload[key] = value
				}
			} else {
				return fmt.Errorf("--json-file 内容必须是 JSON 对象或数组")
			}
		case "--env", "--tabId", "--name":
			flag := args[i]
			if i+1 >= len(args) {
				return fmt.Errorf("%s 需要参数值", flag)
			}
			key := flag[2:]
			i++
			payload[key] = args[i]
		default:
			return fmt.Errorf("未知参数: %s", args[i])
		}
	}
	data, err := apiCall(cfg, name, payload)
	if err != nil {
		return err
	}
	encoded, _ := json.MarshalIndent(data, "", "  ")
	fmt.Println(string(encoded))
	if ok, exists := data["ok"].(bool); exists && !ok {
		os.Exit(1)
	}
	return nil
}
