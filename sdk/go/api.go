package browserpilot

import (
	"context"
	"fmt"
)

// 按用途分组的工具入口。每个方法就是一次工具调用，参数名和工具一致，
// 返回载荷里的字段，不额外包一层。
//
//	envs, err := bp.Envs().List(ctx)
//	_, err = bp.Plugins().Run(ctx, "page-title", nil)

type api struct{ bp *BrowserPilot }

func (a api) call(ctx context.Context, tool string, args map[string]any) (map[string]any, error) {
	clean := make(map[string]any, len(args))
	for key, value := range args {
		if value != nil {
			clean[key] = value
		}
	}
	return a.bp.Call(ctx, tool, clean)
}

func tabString(tab any) (string, error) {
	switch typed := tab.(type) {
	case string:
		return typed, nil
	case *Page:
		return typed.id, nil
	}
	return "", fmt.Errorf("需要一个 tab id 或者 *Page")
}

// Envs 是环境（一套 cookie 和登录态，对应一扇窗口）。
type Envs struct{ api }

func (bp *BrowserPilot) Envs() Envs { return Envs{api{bp: bp}} }

func (e Envs) List(ctx context.Context) ([]map[string]any, error) {
	data, err := e.call(ctx, "env_list", nil)
	if err != nil {
		return nil, err
	}
	return mapList(data["envs"]), nil
}

// Create 新建环境并打开窗口。remark 必填：写清楚这套环境是干什么的。
func (e Envs) Create(ctx context.Context, name, remark string) (map[string]any, error) {
	return e.call(ctx, "env_create", map[string]any{"name": name, "remark": remark})
}

func (e Envs) Open(ctx context.Context, env string, headless bool) (map[string]any, error) {
	return e.call(ctx, "env_open", map[string]any{"env": env, "headless": headless})
}

// Close 关窗口，但保留登录态和标签会话。
func (e Envs) Close(ctx context.Context, env string) (map[string]any, error) {
	return e.call(ctx, "env_close", map[string]any{"env": env})
}

func (e Envs) Front(ctx context.Context, env string) (map[string]any, error) {
	return e.call(ctx, "env_front", map[string]any{"env": env})
}

func (e Envs) Update(ctx context.Context, env string, fields map[string]any) (map[string]any, error) {
	args := map[string]any{"env": env}
	for key, value := range fields {
		args[key] = value
	}
	return e.call(ctx, "env_update", args)
}

func (e Envs) Headless(ctx context.Context, env string, headless bool) (map[string]any, error) {
	return e.call(ctx, "env_headless", map[string]any{"env": env, "headless": headless})
}

// Delete 删环境 = 删目录，登录态一起没。默认环境不能删。
func (e Envs) Delete(ctx context.Context, env string) (map[string]any, error) {
	return e.call(ctx, "env_delete", map[string]any{"env": env})
}

// Export 导出 cookie，用来在别的机器上复现登录态。
func (e Envs) Export(ctx context.Context, env string) (map[string]any, error) {
	return e.call(ctx, "env_export", map[string]any{"env": env})
}

func (e Envs) Import(ctx context.Context, path, env string) (map[string]any, error) {
	args := map[string]any{"path": path}
	if env != "" {
		args["env"] = env
	}
	return e.call(ctx, "env_import", args)
}

// Tabs 是所有窗口里的标签。
type Tabs struct{ api }

func (bp *BrowserPilot) Tabs() Tabs { return Tabs{api{bp: bp}} }

func (t Tabs) List(ctx context.Context) ([]map[string]any, error) {
	data, err := t.call(ctx, "tab_list", nil)
	if err != nil {
		return nil, err
	}
	return mapList(data["tabs"]), nil
}

func (t Tabs) Open(ctx context.Context, env, url string) (map[string]any, error) {
	if url == "" {
		url = "about:blank"
	}
	args := map[string]any{"url": url}
	if env != "" {
		args["env"] = env
	}
	return t.call(ctx, "tab_open", args)
}

func (t Tabs) Close(ctx context.Context, tab any) (map[string]any, error) {
	id, err := tabString(tab)
	if err != nil {
		return nil, err
	}
	return t.call(ctx, "tab_close", map[string]any{"tabId": id})
}

func (t Tabs) Activate(ctx context.Context, tab any) (map[string]any, error) {
	id, err := tabString(tab)
	if err != nil {
		return nil, err
	}
	return t.call(ctx, "tab_activate", map[string]any{"tabId": id})
}

func (t Tabs) Mute(ctx context.Context, tab any) (map[string]any, error) {
	id, err := tabString(tab)
	if err != nil {
		return nil, err
	}
	return t.call(ctx, "tab_mute", map[string]any{"tabId": id})
}

func (t Tabs) Restore(ctx context.Context) (map[string]any, error) {
	return t.call(ctx, "tab_restore", nil)
}

func (t Tabs) Duplicate(ctx context.Context, tab any) (map[string]any, error) {
	id, err := tabString(tab)
	if err != nil {
		return nil, err
	}
	return t.call(ctx, "tab_duplicate", map[string]any{"tabId": id})
}

func (t Tabs) CloseOthers(ctx context.Context, tab any) (map[string]any, error) {
	id, err := tabString(tab)
	if err != nil {
		return nil, err
	}
	return t.call(ctx, "tab_close_others", map[string]any{"tabId": id})
}

// Groups 是标签分组管理。
type Groups struct{ api }

func (bp *BrowserPilot) Groups() Groups { return Groups{api{bp: bp}} }

func (g Groups) List(ctx context.Context) ([]map[string]any, error) {
	data, err := g.call(ctx, "group_list", nil)
	if err != nil {
		return nil, err
	}
	return mapList(data["groups"]), nil
}

func (g Groups) Create(ctx context.Context, env, name, color string) (map[string]any, error) {
	args := map[string]any{"name": name}
	if env != "" {
		args["env"] = env
	}
	if color != "" {
		args["color"] = color
	}
	return g.call(ctx, "group_create", args)
}

func (g Groups) Update(ctx context.Context, groupID, name, color string) (map[string]any, error) {
	args := map[string]any{"groupId": groupID}
	if name != "" {
		args["name"] = name
	}
	if color != "" {
		args["color"] = color
	}
	return g.call(ctx, "group_update", args)
}

func (g Groups) Delete(ctx context.Context, groupID string) (map[string]any, error) {
	return g.call(ctx, "group_delete", map[string]any{"groupId": groupID})
}

func (g Groups) Assign(ctx context.Context, tab any, groupID string) (map[string]any, error) {
	id, err := tabString(tab)
	if err != nil {
		return nil, err
	}
	args := map[string]any{"tabId": id}
	if groupID != "" {
		args["groupId"] = groupID
	}
	return g.call(ctx, "tab_group", args)
}

// Settings 是全局设置（语言、标签布局、并发数、休眠时间等）。
type Settings struct{ api }

func (bp *BrowserPilot) Settings() Settings { return Settings{api{bp: bp}} }

func (s Settings) Get(ctx context.Context) (map[string]any, error) {
	data, err := s.call(ctx, "settings_get", nil)
	if err != nil {
		return nil, err
	}
	if settings, ok := data["settings"].(map[string]any); ok {
		return settings, nil
	}
	return map[string]any{}, nil
}

func (s Settings) Update(ctx context.Context, fields map[string]any) (map[string]any, error) {
	return s.call(ctx, "settings_set", fields)
}

// Plugins 是安装在 BrowserPilot 本机的 .zip 插件包。
type Plugins struct{ api }

func (bp *BrowserPilot) Plugins() Plugins { return Plugins{api{bp: bp}} }

func (p Plugins) List(ctx context.Context) ([]map[string]any, error) {
	data, err := p.call(ctx, "plugin_list", nil)
	if err != nil {
		return nil, err
	}
	return mapList(data["plugins"]), nil
}

func (p Plugins) Install(ctx context.Context, path string) (map[string]any, error) {
	return p.call(ctx, "plugin_install", map[string]any{"path": path})
}

func (p Plugins) InstallURL(ctx context.Context, url string) (map[string]any, error) {
	return p.call(ctx, "plugin_install", map[string]any{"url": url})
}

func (p Plugins) Run(ctx context.Context, plugin string, inputs map[string]any) (map[string]any, error) {
	if inputs == nil {
		inputs = map[string]any{}
	}
	return p.call(ctx, "plugin_run", map[string]any{"plugin": plugin, "inputs": inputs})
}

// RunTask 执行多任务插件中的指定子任务。
func (p Plugins) RunTask(ctx context.Context, plugin, task string, inputs map[string]any) (map[string]any, error) {
	if inputs == nil {
		inputs = map[string]any{}
	}
	args := map[string]any{"plugin": plugin, "inputs": inputs}
	if task != "" {
		args["task"] = task
	}
	return p.call(ctx, "plugin_run", args)
}

func (p Plugins) Cancel(ctx context.Context, runID string) (map[string]any, error) {
	args := map[string]any{}
	if runID != "" {
		args["runId"] = runID
	}
	return p.call(ctx, "plugin_cancel", args)
}

func (p Plugins) RunBatch(ctx context.Context, plugin string, rows []map[string]any) (map[string]any, error) {
	return p.call(ctx, "plugin_batch", map[string]any{"plugin": plugin, "rows": rows})
}

// RunBatchTask 批量并发执行多任务插件中的指定子任务。
func (p Plugins) RunBatchTask(ctx context.Context, plugin, task string, rows []map[string]any) (map[string]any, error) {
	args := map[string]any{"plugin": plugin, "rows": rows}
	if task != "" {
		args["task"] = task
	}
	return p.call(ctx, "plugin_batch", args)
}

func (p Plugins) Export(ctx context.Context, plugin string) (map[string]any, error) {
	return p.call(ctx, "plugin_export", map[string]any{"plugin": plugin})
}

func (p Plugins) Delete(ctx context.Context, plugin string) (map[string]any, error) {
	return p.call(ctx, "plugin_delete", map[string]any{"plugin": plugin})
}

// DeleteKeepData 卸载插件（触发 onUninstall）但保留持久化存储目录。
func (p Plugins) DeleteKeepData(ctx context.Context, plugin string, keepData bool) (map[string]any, error) {
	return p.call(ctx, "plugin_delete", map[string]any{"plugin": plugin, "keepData": keepData})
}

func (p Plugins) Record(ctx context.Context, action string, name string, outDir string) (map[string]any, error) {
	args := map[string]any{"action": action}
	if name != "" {
		args["name"] = name
	}
	if outDir != "" {
		args["outDir"] = outDir
	}
	return p.call(ctx, "plugin_record", args)
}

// Net 是按标签抓包与近期请求观测，抓包和 page.CDP 共用同一个 debugger 租约。
type Net struct{ api }

func (bp *BrowserPilot) Net() Net { return Net{api{bp: bp}} }

func (n Net) CaptureStart(ctx context.Context, tab any) (map[string]any, error) {
	id, err := tabString(tab)
	if err != nil {
		return nil, err
	}
	return n.call(ctx, "net_capture_start", map[string]any{"tabId": id})
}

func (n Net) CaptureStop(ctx context.Context, tab any) (map[string]any, error) {
	id, err := tabString(tab)
	if err != nil {
		return nil, err
	}
	return n.call(ctx, "net_capture_stop", map[string]any{"tabId": id})
}

func (n Net) CaptureList(ctx context.Context, tab any, urlContains string) ([]map[string]any, error) {
	id, err := tabString(tab)
	if err != nil {
		return nil, err
	}
	args := map[string]any{"tabId": id}
	if urlContains != "" {
		args["urlContains"] = urlContains
	}
	data, err := n.call(ctx, "net_capture_list", args)
	if err != nil {
		return nil, err
	}
	return mapList(data["requests"]), nil
}

// Recent 只读查看该标签最近的 XHR / Fetch 请求（免开启抓包，自动脱敏 Cookie 与 Authorization 等鉴权头）。
func (n Net) Recent(ctx context.Context, tab any, options map[string]any) (map[string]any, error) {
	id, err := tabString(tab)
	if err != nil {
		return nil, err
	}
	args := map[string]any{"tabId": id}
	for k, v := range options {
		args[k] = v
	}
	return n.call(ctx, "net_recent", args)
}

func (n Net) Get(ctx context.Context, reqID string) (map[string]any, error) {
	return n.call(ctx, "net_get", map[string]any{"reqId": reqID})
}

func (n Net) Export(ctx context.Context, tab any) (map[string]any, error) {
	id, err := tabString(tab)
	if err != nil {
		return nil, err
	}
	return n.call(ctx, "net_export", map[string]any{"tabId": id})
}

// Mock 拦截这个标签的请求并返回假数据；rules 的字段和 net_mock 工具一致。
func (n Net) Mock(ctx context.Context, tab any, rules []map[string]any) (map[string]any, error) {
	id, err := tabString(tab)
	if err != nil {
		return nil, err
	}
	return n.call(ctx, "net_mock", map[string]any{"tabId": id, "rules": rules})
}

func (n Net) MockOff(ctx context.Context, tab any) (map[string]any, error) {
	id, err := tabString(tab)
	if err != nil {
		return nil, err
	}
	return n.call(ctx, "net_mock_off", map[string]any{"tabId": id})
}

// History 是每套环境自己的浏览记录。
type History struct{ api }

func (bp *BrowserPilot) History() History { return History{api{bp: bp}} }

func (h History) List(ctx context.Context, env, query string, limit int) ([]map[string]any, error) {
	args := map[string]any{"env": env}
	if query != "" {
		args["query"] = query
	}
	if limit > 0 {
		args["limit"] = limit
	}
	data, err := h.call(ctx, "history_list", args)
	if err != nil {
		return nil, err
	}
	return mapList(data["history"]), nil
}

func (h History) Remove(ctx context.Context, env string, filter map[string]any) (int, error) {
	args := map[string]any{"env": env}
	for key, value := range filter {
		args[key] = value
	}
	data, err := h.call(ctx, "history_remove", args)
	if err != nil {
		return 0, err
	}
	return toInt(data["removed"]), nil
}

// Bookmarks 是每套环境自己的书签。
type Bookmarks struct{ api }

func (bp *BrowserPilot) Bookmarks() Bookmarks { return Bookmarks{api{bp: bp}} }

func (b Bookmarks) List(ctx context.Context, env, query string) ([]map[string]any, error) {
	args := map[string]any{"env": env}
	if query != "" {
		args["query"] = query
	}
	data, err := b.call(ctx, "bookmark_list", args)
	if err != nil {
		return nil, err
	}
	return mapList(data["bookmarks"]), nil
}

func (b Bookmarks) Add(ctx context.Context, env, url, title string) (map[string]any, error) {
	args := map[string]any{"env": env, "url": url}
	if title != "" {
		args["title"] = title
	}
	return b.call(ctx, "bookmark_add", args)
}

func (b Bookmarks) Remove(ctx context.Context, env string, filter map[string]any) (int, error) {
	args := map[string]any{"env": env}
	for key, value := range filter {
		args[key] = value
	}
	data, err := b.call(ctx, "bookmark_remove", args)
	if err != nil {
		return 0, err
	}
	return toInt(data["removed"]), nil
}

// Downloads 是下载记录和下载目录。
type Downloads struct{ api }

func (bp *BrowserPilot) Downloads() Downloads { return Downloads{api{bp: bp}} }

// List 的 wait 是等活跃下载完成的秒数，最多 120。
func (d Downloads) List(ctx context.Context, wait float64) ([]map[string]any, error) {
	args := map[string]any{"action": "list"}
	if wait > 0 {
		args["wait"] = wait
	}
	data, err := d.call(ctx, "download_manage", args)
	if err != nil {
		return nil, err
	}
	return mapList(data["downloads"]), nil
}

func (d Downloads) Directory(ctx context.Context) (map[string]any, error) {
	return d.call(ctx, "download_manage", map[string]any{"action": "dir"})
}

func (d Downloads) SetDirectory(ctx context.Context, path string) (map[string]any, error) {
	return d.call(ctx, "download_manage", map[string]any{"action": "dir", "path": path})
}

// Expect 将指定标签（或环境）的下一次下载绑定到 path，不修改全局下载目录。
func (d Downloads) Expect(ctx context.Context, path string, options map[string]any) (map[string]any, error) {
	args := map[string]any{"action": "expect", "path": path}
	for k, v := range options {
		args[k] = v
	}
	return d.call(ctx, "download_manage", args)
}

// Await 等待 expectId 或下载 id 完成并返回 path、bytes、md5 与 sha256。
func (d Downloads) Await(ctx context.Context, id string, waitSeconds float64) (map[string]any, error) {
	if waitSeconds <= 0 {
		waitSeconds = 60
	}
	return d.call(ctx, "download_manage", map[string]any{"action": "await", "id": id, "wait": waitSeconds})
}

func (d Downloads) Act(ctx context.Context, action, id string) (map[string]any, error) {
	args := map[string]any{"action": action}
	if id != "" {
		args["id"] = id
	}
	return d.call(ctx, "download_manage", args)
}

// Network 是每套环境自己的出口：代理、UA、语言、WebRTC 策略。
type Network struct{ api }

func (bp *BrowserPilot) Network() Network { return Network{api{bp: bp}} }

func (n Network) Get(ctx context.Context, env string) (map[string]any, error) {
	return n.call(ctx, "network_get", map[string]any{"env": env})
}

func (n Network) Set(ctx context.Context, env string, fields map[string]any) (map[string]any, error) {
	args := map[string]any{"env": env}
	for key, value := range fields {
		args[key] = value
	}
	return n.call(ctx, "network_set", args)
}
