"""Playwright 风格的页面封装。

每个动作都直接落到 MCP 工具上，参数映射照 Node 版逐条对齐：
`page_click` 按 text → role+name → selector/xpath → testId/alt 排优先级，
`fill` 对 selector/xpath 一次 inject，其余靠「聚焦 → 全选 → 粘贴」三步。
"""

from __future__ import annotations

import json
import sys
import threading
import time
from collections.abc import Mapping
from pathlib import Path
from typing import Any, Callable, Dict, Iterator, List, Optional, Pattern, Union

from .errors import BrowserPilotError, NotFoundError, ToolError
from . import cookies as cookie_ops
from .locator import (
    Locator,
    LocatorSpec,
    action_args,
    coerce_spec,
    describe,
    type_plan,
    wait_args,
)
from .frame import Frame, _count_expr, _first_expr
from .transport import EventRecord, Transport

__all__ = ['Page', 'PageTarget', 'PAGE_EVENT_TYPES', 'DEFAULT_MODIFIER']

# 定位目标：CSS 选择器、Locator、或者直接给一份定位描述。
PageTarget = Union[str, Locator, LocatorSpec, Mapping[str, Any]]

# 页面能订阅的事件，映射到事件总线里的 type。
PAGE_EVENT_TYPES: Dict[str, List[str]] = {
    'response': ['net.response'],
    'request': ['net.request'],
    'navigation': ['tab.navigation'],
    'console': ['page.console'],
    'loading': ['tab.loading'],
}


def _url_matches(match: Union[str, Pattern[str]], url: str) -> bool:
    if isinstance(match, str):
        return match in url
    return match.search(url) is not None

# page_type 的底层是 Input.insertText，只在光标处插入，覆盖语义得先全选。
DEFAULT_MODIFIER = 'Meta+A' if sys.platform == 'darwin' else 'Control+A'


def _locate_fields(spec: LocatorSpec) -> Optional[Dict[str, Any]]:
    if spec.selector:
        fields: Dict[str, Any] = {'selector': spec.selector}
        if spec.pierce:
            fields['pierce'] = True
        return fields
    if spec.xpath:
        fields = {'xpath': spec.xpath}
        if spec.pierce:
            fields['pierce'] = True
        return fields
    return None


def _as_int(value: Any, default: int = 0) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _js(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False)


# 主文档里的 iframe：跨域也能列，因为读的是父文档里的 <iframe> 元素。
_FRAMES_SOURCE = """
(() => Array.from(document.querySelectorAll('iframe')).map((el) => ({
  src: el.src || el.getAttribute('src') || '',
  name: el.name || '',
  selector: el.id ? '#' + el.id : (el.name ? 'iframe[name="' + el.name + '"]' : 'iframe')
})))()
"""

_FRAME_RESOLVE_SOURCE = """
(() => {
  const el = document.querySelector(%s);
  if (!el) return null;
  return { src: el.src || el.getAttribute('src') || '', name: el.name || '' };
})()
"""


class Page:
    """一个标签页。构造时拿到的 transport 和 env 就定下来了。"""

    def __init__(self, transport: Transport, id: str, env: str):
        self._transport = transport
        self.id = id
        self.env = env
        # 这个 Page 当前有几路订阅要抓包；0 时才真的 net_stop
        self._capture_users = 0
        self._capture_lock = threading.Lock()
        self._subscriptions: List[threading.Event] = []
        self._sub_lock = threading.Lock()

    def __enter__(self) -> 'Page':
        return self

    def __exit__(self, exc_type, exc, traceback) -> bool:
        # with 结束就关掉这个标签；后台的 App 不受影响。
        self.close()
        return False

    def __str__(self) -> str:
        return f'Page({self.id})'

    def call(
        self,
        tool: str,
        args: Optional[Mapping[str, Any]] = None,
        timeout: Optional[float] = None,
    ) -> Dict[str, Any]:
        """原始工具调用，参数里自动带上 tabId。SDK 没封装的工具都从这里走。"""
        return self._raw(tool, dict(args or {}), timeout=timeout).data

    # ---------- 导航 ----------

    def goto(self, url: str) -> Dict[str, Any]:
        """打开地址。page_navigate 内部已经等到 load 完成，不用再补等待。"""
        return self._raw('page_navigate', {'url': url}).data

    def reload(self) -> Dict[str, Any]:
        return self._raw('page_reload', {}).data

    def back(self) -> Dict[str, Any]:
        return self._raw('page_back', {}).data

    def forward(self) -> Dict[str, Any]:
        return self._raw('page_forward', {}).data

    def wait_for_load(self, timeout: float = 15) -> Dict[str, Any]:
        """等加载完成。跳转和点链接之后比 sleep 可靠。"""
        return self._raw('page_wait', {'state': 'load', 'timeout': timeout}).data

    def url(self) -> str:
        return self._info()['url']

    def title(self) -> str:
        return self._info()['title']

    # ---------- 定位 ----------

    def get_by_role(self, role: str, name: Optional[str] = None, exact: Optional[bool] = None) -> Locator:
        return Locator(
            self,
            LocatorSpec(
                role=role,
                name=name,
                name_match=None if exact is None else ('exact' if exact else 'contains'),
            ),
        )

    def get_by_text(self, text: str, exact: Optional[bool] = None) -> Locator:
        return Locator(
            self,
            LocatorSpec(text=text, text_match=None if exact is None else ('exact' if exact else 'contains')),
        )

    def get_by_label(self, label: str) -> Locator:
        return Locator(self, LocatorSpec(label=label))

    def get_by_placeholder(self, placeholder: str) -> Locator:
        return Locator(self, LocatorSpec(placeholder=placeholder))

    def get_by_test_id(self, test_id: str) -> Locator:
        return Locator(self, LocatorSpec(test_id=test_id))

    def locator(self, selector: str) -> Locator:
        return Locator(self, LocatorSpec(selector=selector))

    def xpath(self, xpath: str) -> Locator:
        return Locator(self, LocatorSpec(xpath=xpath))

    # ---------- iframe ----------

    def frames(self) -> List['Frame']:
        """列出主文档里的 iframe（跨域的也能列）。"""
        items = self.evaluate(_FRAMES_SOURCE)
        if not isinstance(items, (list, tuple)):
            return []
        return [
            Frame(
                self,
                url=str(item.get('src') or ''),
                name=str(item.get('name') or ''),
                selector=str(item.get('selector') or ''),
            )
            for item in items
            if isinstance(item, Mapping)
        ]

    def frame_locator(self, selector: str) -> 'Frame':
        """按 iframe 元素的选择器进入它，例如 page.frame_locator('iframe#editor')。"""
        info = self.evaluate(_FRAME_RESOLVE_SOURCE % _js(selector))
        if not isinstance(info, Mapping):
            known = '、'.join(str(frame.url or frame.name or 'about:blank') for frame in self.frames())
            raise NotFoundError(f'没找到 iframe「{selector}」；页面现有 frame：{known or "（没有）"}')
        return Frame(
            self,
            url=str(info.get('src') or ''),
            name=str(info.get('name') or ''),
            selector=selector,
        )

    def frame(self, match: str) -> 'Frame':
        """按 URL 片段直接取 frame，等价于 App 工具的 frame 参数。"""
        return Frame(self, url=match)

    # ---------- 条件等待 ----------

    def wait_for_function(
        self,
        expression: str,
        timeout: float = 10,
        poll: float = 0.1,
        frame: Optional[str] = None,
    ) -> Any:
        """轮询 JS 表达式，直到它返回真值；返回那个值。

        `expression` 写成表达式（`document.readyState === 'complete'`），
        或者写成函数（`() => document.body.innerText.includes('已保存')`）——函数会被调用。
        """
        if not isinstance(expression, str):
            raise TypeError('wait_for_function 只接受 JS 源码字符串')
        wrapped = (
            '(() => { const value = (' + expression + ');'
            ' return typeof value === "function" ? value() : value; })()'
        )
        deadline = time.monotonic() + timeout
        while True:
            value = self.evaluate(wrapped, frame=frame)
            if value:
                return value
            if time.monotonic() > deadline:
                where = f'iframe「{frame}」里' if frame else '页面里'
                raise NotFoundError(f'等了 {timeout}s，{where}条件一直没成立：{expression}')
            time.sleep(poll)

    # ---------- 弹窗 ----------

    def dialogs(self) -> List[Dict[str, Any]]:
        """看最近的弹窗和当前处理策略（App 默认自动应答，标签不会卡住）。"""
        data = self.call('page_dialog', {'action': 'list'})
        return list(data.get('dialogs') or data.get('list') or [])

    def accept_dialog(self, once: bool = False, prompt_text: Optional[str] = None) -> Dict[str, Any]:
        """让下一个确认框点「确定」；`once` 只作用于下一个弹窗。"""
        args: Dict[str, Any] = {'action': 'accept'}
        if once:
            args['once'] = True
        if prompt_text is not None:
            args['promptText'] = prompt_text
        return self.call('page_dialog', args)

    def dismiss_dialog(self, once: bool = False) -> Dict[str, Any]:
        args: Dict[str, Any] = {'action': 'dismiss'}
        if once:
            args['once'] = True
        return self.call('page_dialog', args)

    # ---------- 文件上传 ----------

    def upload(self, paths: Union[str, List[str]], target: Optional[PageTarget] = None) -> Dict[str, Any]:
        """把本地文件塞进 file input，不弹系统选择框。"""
        files = [paths] if isinstance(paths, str) else list(paths)
        args: Dict[str, Any] = {'paths': files}
        if target is not None:
            fields = self._frame_free_fields('page_upload', target)
            if fields is None:
                raise NotFoundError(f'page_upload 只支持 selector / xpath，收到 {describe(self._spec_of(target))}')
            args.update(fields)
        return self.call('page_upload', args)

    # ---------- 遮罩 ----------

    def overlays(self) -> List[Dict[str, Any]]:
        """列出挡住页面的广告 iframe、全屏遮罩、弹层。"""
        return list(self.call('page_overlay', {'action': 'list'}).get('overlays') or [])

    def dismiss_overlays(self) -> Dict[str, Any]:
        """隐藏常见广告 iframe 并点掉常见关闭按钮；不动页面内容。"""
        return self.call('page_overlay', {'action': 'dismiss'})

    # ---------- 查找 ----------

    def find(self, text: str, forward: bool = True, find_next: bool = False) -> Dict[str, Any]:
        """页面内查找（相当于 Ctrl+F），返回匹配数；`find_next` 跳到下一个。"""
        args: Dict[str, Any] = {'text': text, 'forward': forward}
        if find_next:
            args['findNext'] = True
        return self.call('page_find', args)

    def find_stop(self) -> Dict[str, Any]:
        """清掉查找高亮。"""
        return self.call('page_find', {'stop': True})

    # ---------- 识别与监听 ----------

    def inspect(
        self,
        target: Optional[PageTarget] = None,
        x: Optional[float] = None,
        y: Optional[float] = None,
    ) -> Dict[str, Any]:
        """识别元素是什么（video / image / canvas / audio / link / input / text），也可以按坐标反查。"""
        args: Dict[str, Any] = {}
        if target is not None:
            args.update(self._frame_free_fields('page_inspect', target) or {})
        if x is not None:
            args['x'] = x
        if y is not None:
            args['y'] = y
        if not args:
            raise NotFoundError('inspect 需要 selector / xpath，或者 x 和 y 两个坐标')
        return self.call('page_inspect', args)

    def watch(self, target: PageTarget, timeout: float = 30, interval: float = 0.5) -> Dict[str, Any]:
        """盯住元素，文字或位置变化时返回前后快照；超时返回变化前的那份。"""
        args = self._frame_free_fields('page_watch', target)
        if args is None:
            raise NotFoundError(f'watch 只支持 selector 或 xpath，收到 {describe(self._spec_of(target))}')
        args['timeout'] = timeout
        args['interval'] = interval
        return self.call('page_watch', args)

    # ---------- 人工交接 ----------

    def lock(self) -> Dict[str, Any]:
        """罩一层「Agent 正在操作」遮罩，用户可点按钮接管。"""
        return self.call('page_lock', {})

    def unlock(self) -> Dict[str, Any]:
        return self.call('page_unlock', {})

    def handoff(self, message: Optional[str] = None) -> Dict[str, Any]:
        """暂停，把这一步交给人。"""
        # App 的 page_handoff 必填 message，空也得发，否则会判成缺参数。
        return self.call('page_handoff', {'message': message or ''})

    # ---------- 动作 ----------

    def click(
        self,
        target: PageTarget,
        button: Optional[str] = None,
        count: Optional[int] = None,
        timeout: Optional[float] = None,
        via: Optional[str] = None,
    ) -> Dict[str, Any]:
        spec = self._spec_of(target)
        args = action_args(spec)
        if button:
            args['button'] = button
        if count:
            args['count'] = count
        if via:
            args['via'] = via
        try:
            return self._raw('page_click', args, timeout=timeout).data
        except ToolError as error:
            raise self._hinted('page_click', spec, error) from None

    def fill(self, target: PageTarget, value: str) -> Dict[str, Any]:
        """覆盖式输入。

        selector/xpath 一次 inject 搞定；label / placeholder / role 走
        「聚焦 → 全选 → 粘贴」三步，因为 page_type 只在光标处插入、不清空。
        """
        spec = self._spec_of(target)
        try:
            plan = type_plan(spec)
            if plan.mode == 'inject':
                return self._raw('page_type', {**plan.args, 'text': value, 'via': 'inject'}).data
            self._raw('page_type', {**plan.args, 'text': ''})
            self.press(DEFAULT_MODIFIER)
            if value == '':
                return self.press('Backspace')
            return self._raw('page_type', {**plan.args, 'text': value, 'entry': 'paste'}).data
        except ToolError as error:
            raise self._hinted('page_type', spec, error) from None

    def type(self, target: PageTarget, value: str) -> Dict[str, Any]:
        """在光标处追加，不清空。"""
        spec = self._spec_of(target)
        try:
            plan = type_plan(spec)
            # inject 只给 fill 用，所以这里不带 via。
            return self._raw('page_type', {**plan.args, 'text': value}).data
        except ToolError as error:
            raise self._hinted('page_type', spec, error) from None

    def press(self, shortcut: str, via: Optional[str] = None) -> Dict[str, Any]:
        """快捷键进页面，例如 Control+Enter；不会触发窗口自己的新建/关闭标签。"""
        args: Dict[str, Any] = {'shortcut': shortcut}
        if via:
            args['via'] = via
        return self._raw('page_key', args).data

    def hover(self, target: PageTarget) -> Dict[str, Any]:
        spec = self._spec_of(target)
        try:
            return self._raw('page_hover', action_args(spec)).data
        except ToolError as error:
            raise self._hinted('page_hover', spec, error) from None

    def select(self, target: PageTarget, option: str) -> Dict[str, Any]:
        spec = self._spec_of(target)
        if spec.frame:
            # page_select 不进 frame，直接在 frame 里改 value 再派发事件。
            expr = _first_expr(spec)
            value = self.evaluate(
                '(() => { const el = ' + expr + ';'
                f' if (!el) return null; el.value = {_js(option)};'
                " el.dispatchEvent(new Event('input', { bubbles: true }));"
                " el.dispatchEvent(new Event('change', { bubbles: true }));"
                ' return el.value; })()',
                frame=spec.frame,
            )
            if value is None:
                raise NotFoundError(f'iframe「{spec.frame}」里没找到 {describe(spec)}')
            return {'ok': True, 'value': value}
        fields = _locate_fields(spec)
        if fields is None:
            raise NotFoundError(f'selectOption 只支持 selector 或 xpath，收到 {describe(spec)}')
        return self._raw('page_select', {**fields, 'option': option}).data

    def scroll(
        self,
        direction: str = 'down',
        target: Optional[PageTarget] = None,
        until: Optional[PageTarget] = None,
    ) -> Dict[str, Any]:
        args: Dict[str, Any] = {'direction': direction}
        if target is not None:
            args.update(_locate_fields(self._spec_of(target)) or {})
        if until is not None:
            until_spec = self._spec_of(until)
            if until_spec.selector:
                args['untilSelector'] = until_spec.selector
            if until_spec.xpath:
                args['untilXpath'] = until_spec.xpath
        return self._raw('page_scroll', args).data

    def scroll_to(self, target: PageTarget) -> Dict[str, Any]:
        """滚到目标能被点到为止。"""
        spec = self._spec_of(target)
        args: Dict[str, Any] = {'direction': 'down'}
        if spec.selector:
            args['untilSelector'] = spec.selector
        elif spec.xpath:
            args['untilXpath'] = spec.xpath
        else:
            raise NotFoundError(f'scrollTo 只支持 selector 或 xpath，收到 {describe(spec)}')
        return self._raw('page_scroll', args).data

    # ---------- 等待 ----------

    def wait_for(
        self,
        target: PageTarget,
        state: str = 'appear',
        timeout: float = 10,
        poll: Optional[float] = None,
    ) -> None:
        """等元素出现/消失。

        selector/xpath 走 page_wait（原生，最快）；文本走 page_find 轮询；
        role+name 走无障碍树轮询。label / placeholder 没有对应通道，请用 selector。
        """
        spec = self._spec_of(target)
        if spec.frame:
            Frame(self, url=spec.frame).wait_for(spec, state=state, timeout=timeout, poll=poll or 0.2)
            return
        native = wait_args(spec, state, timeout)
        if native is not None:
            self._raw('page_wait', native)
            return
        if spec.text:
            self._poll_text(spec.text, state, timeout, poll if poll is not None else 0.3)
            return
        if spec.role and spec.name:
            self._poll_tree(spec.name, state, timeout, poll if poll is not None else 0.5)
            return
        raise NotFoundError(
            f'waitFor 不支持 {describe(spec)}：用 selector / xpath / getByText / getByRole 都能等，'
            'label 和 placeholder 请改写成 selector。'
        )

    def wait_for_text(self, text: str, state: str = 'appear', timeout: float = 10, poll: float = 0.3) -> None:
        """等页面上出现这段文字，用 Ctrl+F 的原生查找，不走 DOM。"""
        self._poll_text(text, state, timeout, poll)

    def expect_text(self, text: str, state: str = 'appear', timeout: float = 10, poll: float = 0.3) -> None:
        """wait_for_text 的别名，读起来更像断言。"""
        self.wait_for_text(text, state=state, timeout=timeout, poll=poll)

    # ---------- 读取 ----------

    def count(self, target: PageTarget) -> int:
        spec = self._spec_of(target)
        if spec.frame:
            return Frame(self, url=spec.frame).count(spec)
        fields = _locate_fields(spec)
        if fields is None:
            raise NotFoundError(f'count 只支持 selector 或 xpath，收到 {describe(spec)}')
        return _as_int(self.call('page_query', fields).get('total'))

    def is_visible(self, target: PageTarget) -> bool:
        spec = self._spec_of(target)
        if spec.frame:
            return Frame(self, url=spec.frame).is_visible(spec)
        fields = _locate_fields(spec)
        if fields is None:
            raise NotFoundError(f'isVisible 只支持 selector 或 xpath，收到 {describe(spec)}')
        matches = self.call('page_query', fields).get('matches') or []
        return any(item.get('hittable') is True for item in matches)

    def text_content(self, target: PageTarget) -> str:
        spec = self._spec_of(target)
        if spec.frame:
            return Frame(self, url=spec.frame).text_content(spec)
        fields = _locate_fields(spec)
        if fields is None:
            raise NotFoundError(f'textContent 只支持 selector 或 xpath，收到 {describe(spec)}')
        text = self.call('page_inspect', fields).get('text')
        return '' if text is None else str(text)

    def content(self, kind: str = 'dom') -> str:
        """dom 是当前文档，response 是这次导航的原始 HTML。"""
        html = self.call('page_source', {'kind': kind}).get('html')
        return '' if html is None else str(html)

    def tree(
        self,
        mode: Optional[str] = None,
        viewport_only: Optional[bool] = None,
        within: Optional[str] = None,
        diff: Optional[bool] = None,
        max_lines: Optional[int] = None,
    ) -> str:
        """读取无障碍元素树（非截图），支持 interactive 过滤、视口裁剪与增量 diff。"""
        args: Dict[str, Any] = {}
        if mode is not None:
            args['mode'] = mode
        if viewport_only is not None:
            args['viewportOnly'] = viewport_only
        if within is not None:
            args['within'] = within
        if diff is not None:
            args['diff'] = diff
        if max_lines is not None:
            args['maxLines'] = max_lines
        tree_str = self.call('page_tree', args).get('tree')
        return '' if tree_str is None else str(tree_str)

    def batch(
        self,
        steps: List[Mapping[str, Any]],
        stop_on_error: Optional[bool] = None,
        final_tree: Optional[Union[str, bool]] = None,
    ) -> Dict[str, Any]:
        """单次往返顺序批量执行多步原子工具，可选在末尾顺带返回无障碍元素树。"""
        args: Dict[str, Any] = {'steps': [dict(s) for s in steps]}
        if stop_on_error is not None:
            args['stopOnError'] = stop_on_error
        if final_tree is not None:
            args['finalTree'] = 'none' if final_tree is False else final_tree
        return self.call('page_batch', args)

    def cdp(self, method: str, params: Optional[Dict[str, Any]] = None) -> Any:
        """直接下发一条 CDP 命令，返回原始结果。

            page.cdp('Emulation.setTimezoneOverride', {'timezoneId': 'America/New_York'})
            metrics = page.cdp('Page.getLayoutMetrics')
        """
        results = self.cdp_batch([{'method': method, 'params': params or {}}])
        return results[0] if results else None

    def cdp_batch(self, commands: List[Dict[str, Any]]) -> List[Any]:
        """一次下发多条命令，共用同一个 debugger 会话。

        ``delay_ms`` 是每条之后等多久（上限 5 秒）。工具那边 delay 的单位是秒，这里换算。
        """
        payload = []
        for command in commands:
            item: Dict[str, Any] = {'method': command['method'], 'params': command.get('params') or {}}
            if command.get('delay') is not None:
                delay_sec = min(max(float(command['delay']), 0.0), 5.0)
                if delay_sec > 0:
                    item['delay'] = delay_sec
            else:
                delay_ms = float(command.get('delay_ms') or 0)
                if delay_ms > 0:
                    item['delay'] = min(delay_ms, 5000.0) / 1000.0
            payload.append(item)
        data = self.call('page_cdp_batch', {'commands': payload})
        results = data.get('results')
        return list(results or [])

    def evaluate(self, source: str, frame: Optional[str] = None) -> Any:
        """在页面里执行 JS，返回值原样回来。

        只收 JS 源码：Python 函数没法序列化进页面，这一点和 Node 版不同。
        """
        if not isinstance(source, str):
            raise TypeError('evaluate 只接受 JS 源码字符串；Python 函数没法送进页面执行')
        args: Dict[str, Any] = {'source': source}
        if frame is not None:
            args['frame'] = frame
        return self.call('page_script', args).get('value')

    def console_logs(self, clear: bool = False, limit: int = 100) -> List[Dict[str, Any]]:
        if clear:
            self.call('page_console', {'action': 'clear'})
            return []
        messages = self.call('page_console', {'limit': limit}).get('messages')
        return list(messages or [])

    # ---------- cookie ----------

    def cookies(self, domain: Optional[str] = None) -> List[Dict[str, Any]]:
        """导出这个标签所属环境的 cookie（可以 json.dump 存起来）。"""
        return cookie_ops.list_cookies(self._cookie_call, env=self.env, domain=domain)

    def add_cookies(self, cookies: Any) -> int:
        """把导出的 cookie 注回去，返回写入条数。"""
        return cookie_ops.add_cookies(self._cookie_call, cookies, env=self.env)

    def clear_cookies(
        self,
        name: Optional[str] = None,
        domain: Optional[str] = None,
        url: Optional[str] = None,
        all: bool = False,
    ) -> None:
        cookie_ops.clear_cookies(self._cookie_call, name=name, domain=domain, url=url, all=all, env=self.env)

    def _cookie_call(self, tool: str, args: Mapping[str, Any]) -> Dict[str, Any]:
        # cookie 工具不认 tabId，不能走 self.call。
        return self._transport.call(tool, dict(args)).data

    # ---------- 事件 ----------

    def on(self, event: str, handler: Callable[[EventRecord], None]) -> Callable[[], None]:
        """订阅这个标签的事件，返回取消函数。

            seen = []
            off = page.on('response', lambda e: seen.append(e.payload.get('url')))
            page.goto('https://example.com')
            off()

        ``response`` / ``request`` 会自动开抓包（net_capture_start），最后一个订阅取消时关掉。
        事件在后台线程里回调；取消后最多一次长轮询（约 1 秒）内收手。
        """
        if event not in PAGE_EVENT_TYPES:
            raise ValueError(f"不认识的事件 {event!r}；可选：{', '.join(PAGE_EVENT_TYPES)}")
        stop = threading.Event()
        capture = event in ('response', 'request')
        if capture:
            # 先把抓包挂上再返回，调用方紧接着导航不会漏掉首批请求
            self._acquire_capture()
        with self._sub_lock:
            self._subscriptions.append(stop)
        thread = threading.Thread(
            target=self._run_events,
            args=(PAGE_EVENT_TYPES[event], handler, stop, capture),
            name=f'browserpilot-{self.id}-{event}',
            daemon=True,
        )
        try:
            thread.start()
        except RuntimeError:
            with self._sub_lock:
                if stop in self._subscriptions:
                    self._subscriptions.remove(stop)
            if capture:
                self._release_capture()
            raise
        return stop.set

    def wait_for_response(
        self,
        match: Union[str, Pattern[str]],
        timeout: float = 30.0,
    ) -> EventRecord:
        """等第一个 URL 匹配的响应，返回事件本身。

            res = page.wait_for_response('api/user', timeout=10)
            print(res.payload['status'])

        ``match`` 是字符串时按子串匹配，正则用 ``re.compile(...)``。
        超时抛 :class:`NotFoundError`，不会一直等下去。
        """
        deadline = time.monotonic() + float(timeout)
        stop = threading.Event()
        self._acquire_capture()
        try:
            stream = self._stream(['net.response'], stop, deadline=deadline)
            for record in stream:
                if _url_matches(match, str(record.payload.get('url') or '')):
                    return record
            raise NotFoundError(f'等了 {timeout}s，没等到匹配 {match} 的响应')
        finally:
            self._release_capture()

    def _run_events(
        self,
        types: List[str],
        handler: Callable[[EventRecord], None],
        stop: threading.Event,
        capture: bool,
    ) -> None:
        try:
            for record in self._stream(types, stop):
                if stop.is_set():
                    return
                handler(record)
        except Exception:  # noqa: BLE001 - 取消/断线/handler 抛错都只结束这一路订阅
            pass
        finally:
            with self._sub_lock:
                if stop in self._subscriptions:
                    self._subscriptions.remove(stop)
            if capture:
                self._release_capture()

    def _stream(
        self,
        types: List[str],
        stop: threading.Event,
        deadline: Optional[float] = None,
    ) -> Iterator[EventRecord]:
        """标签级事件流：长轮询续传，直到 stop 或 deadline。

        每次最多挂 1 秒，这样取消和超时都在一秒内生效。
        """
        since: Optional[int] = None
        while not stop.is_set():
            if deadline is None:
                wait = 1.0
            else:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    return
                wait = min(1.0, remaining)
            result = self._transport.events(since=since, types=types, tab_id=self.id, wait=wait)
            if stop.is_set():
                return
            if result.get('busy'):
                stop.wait(0.1)
                continue
            floor = since
            since = int(result.get('seq') or 0)
            for raw in result.get('events') or []:
                if stop.is_set():
                    return
                record = EventRecord.of(raw)
                # 位置失效时服务端会重放缓冲，比自己拿到的位置还旧的丢掉
                if floor is not None and record.seq <= floor:
                    continue
                yield record

    def _acquire_capture(self) -> None:
        # 在锁里做 net_capture_start：并发订阅共用一次握手，后来的不用抢跑
        with self._capture_lock:
            if self._capture_users == 0:
                try:
                    self.call('net_capture_start', {})
                except BrowserPilotError:
                    pass
            self._capture_users += 1

    def _release_capture(self) -> None:
        with self._capture_lock:
            self._capture_users = max(0, self._capture_users - 1)
            if self._capture_users == 0:
                try:
                    self.call('net_capture_stop', {})
                except BrowserPilotError:
                    pass

    # ---------- 截图 ----------

    def screenshot(
        self,
        path: Optional[str] = None,
        target: Optional[PageTarget] = None,
        clip: Optional[Mapping[str, Any]] = None,
        grid: Union[bool, int] = True,
        edge_only: bool = False,
        format: Optional[str] = None,
        return_image: Optional[bool] = None,
    ) -> bytes:
        """返回图片字节，给了 path 就顺手写一份。

        grid 默认开：和 App 的 page_screenshot 一致，叠 100px 坐标网格，
        照着刻度就能直接算点击坐标。传 False / 0 关掉，传数字改间距（10–500）。
        """
        args: Dict[str, Any] = {'grid': grid}
        if edge_only:
            args['edgeOnly'] = True
        if format is not None:
            args['format'] = format
        if return_image is not None:
            args['returnImage'] = return_image
        if target is not None:
            spec = self._spec_of(target)
            if spec.frame:
                # page_screenshot 没有 frame 参数：别静默截主文档里同名元素。
                raise NotFoundError(
                    'frame 里的元素截图还不支持：page_screenshot 没有 frame 参数。'
                    '需要的话先 frame.evaluate 算出元素矩形，再用 page.screenshot(clip={...}) 截那块。'
                )
            args.update(_locate_fields(spec) or {})
        if clip:
            args.update(dict(clip))
        result = self._raw('page_screenshot', args)
        if return_image is False:
            return b''
        if result.image is None:
            raise ToolError('page_screenshot', {'ok': False, 'error': '截图没有返回图片内容'})
        if path:
            Path(path).write_bytes(result.image.data)
        return result.image.data

    # ---------- 生命周期 ----------

    def fetch(
        self,
        url: str,
        method: Optional[str] = None,
        headers: Optional[Mapping[str, str]] = None,
        json: Any = None,
        body: Optional[str] = None,
        form: Optional[Mapping[str, Any]] = None,
        multipart_files: Optional[List[Mapping[str, Any]]] = None,
        credentials: Optional[str] = None,
        save_to: Optional[str] = None,
        max_bytes: Optional[int] = None,
        timeout: Optional[float] = None,
    ) -> Dict[str, Any]:
        """在当前标签真实浏览器上下文中代发请求（自动继承登录态与同站策略，无需暴露明文 Cookie）。

        multipart_files 每项为 ``{'field': 'file', 'localPath': '/abs/path.zip'}``（或 ``local_path`` 键，自动转换）。
        """
        args: Dict[str, Any] = {'url': url}
        if method is not None:
            args['method'] = method
        if headers is not None:
            args['headers'] = dict(headers)
        if json is not None:
            args['json'] = json
        if body is not None:
            args['body'] = body
        if form is not None:
            args['form'] = dict(form)
        if multipart_files is not None:
            normalized_files: List[Dict[str, Any]] = []
            for item in multipart_files:
                entry = dict(item)
                if 'local_path' in entry and 'localPath' not in entry:
                    entry['localPath'] = entry.pop('local_path')
                if 'mime_type' in entry and 'mimeType' not in entry:
                    entry['mimeType'] = entry.pop('mime_type')
                normalized_files.append(entry)
            args['multipartFiles'] = normalized_files
        if credentials is not None:
            args['credentials'] = credentials
        if save_to is not None:
            args['saveTo'] = save_to
        if max_bytes is not None:
            args['maxBytes'] = max_bytes
        if timeout is not None:
            args['timeout'] = timeout
        rpc_timeout = max(timeout + 15, 30.0) if timeout is not None else None
        return self._raw('page_fetch', args, timeout=rpc_timeout).data

    def extract_doc(
        self,
        selector: Optional[str] = None,
        frame: Optional[str] = None,
        max_steps: Optional[int] = None,
        settle_ms: Optional[int] = None,
        include_links: Optional[bool] = None,
        restore_scroll: Optional[bool] = None,
        clipboard_fallback: Optional[bool] = None,
        save_path: Optional[str] = None,
        max_chars: Optional[int] = None,
    ) -> Dict[str, Any]:
        """一键提取虚拟滚动或 Canvas 在线文档（腾讯文档、飞书文档、Notion、在线表格等）的完整 Markdown 与表格。"""
        args: Dict[str, Any] = {}
        if selector is not None:
            args['selector'] = selector
        if frame is not None:
            args['frame'] = frame
        if max_steps is not None:
            args['maxSteps'] = max_steps
        if settle_ms is not None:
            args['settleMs'] = settle_ms
        if include_links is not None:
            args['includeLinks'] = include_links
        if restore_scroll is not None:
            args['restoreScroll'] = restore_scroll
        if clipboard_fallback is not None:
            args['clipboardFallback'] = clipboard_fallback
        if save_path is not None:
            args['savePath'] = save_path
        if max_chars is not None:
            args['maxChars'] = max_chars
        return self._raw('page_extract_doc', args, timeout=320.0).data

    def net_recent(
        self,
        filter: Optional[str] = None,
        status: Optional[Union[int, str]] = None,
        types: Optional[List[str]] = None,
        limit: Optional[int] = None,
    ) -> Dict[str, Any]:
        """查看当前标签最近的 XHR / Fetch 请求（免开启抓包，敏感头自动脱敏）。"""
        args: Dict[str, Any] = {}
        if filter is not None:
            args['filter'] = filter
        if status is not None:
            args['status'] = status
        if types is not None:
            args['types'] = list(types)
        if limit is not None:
            args['limit'] = limit
        return self._raw('net_recent', args).data

    def expect_download(
        self,
        save_path: str,
        url_contains: Optional[str] = None,
        overwrite: Optional[bool] = None,
        timeout: float = 60.0,
    ) -> '_ExpectedDownload':
        """Playwright 风格单次下载上下文管理器（并发安全，不改全局下载目录）：

            with page.expect_download('/abs/report.xlsx') as dl:
                page.click('导出')
            print(dl.value['path'], dl.value['md5'])
        """
        return _ExpectedDownload(self, save_path, url_contains=url_contains, overwrite=overwrite, timeout=timeout)

    def bring_to_front(self) -> None:
        self._raw('tab_activate', {'tabId': self.id})

    def close(self) -> None:
        with self._sub_lock:
            subs = list(self._subscriptions)
            self._subscriptions.clear()
        for stop in subs:
            stop.set()
        self._raw('tab_close', {'tabId': self.id})

    # ---------- 内部 ----------

    def _frame_free_fields(self, tool: str, target: PageTarget) -> Optional[Dict[str, Any]]:
        """page_upload / page_inspect / page_watch 都没有 frame 参数，别静默落到主文档。"""
        spec = self._spec_of(target)
        if spec.frame:
            raise NotFoundError(f'{tool} 没有 frame 参数，进不了 iframe：请在主文档里定位，或改用 Frame 的读取方法')
        return _locate_fields(spec)

    def _spec_of(self, target: PageTarget) -> LocatorSpec:
        if isinstance(target, Locator):
            return target.spec
        return coerce_spec(target)

    def _info(self) -> Dict[str, str]:
        tabs = self._transport.call('tab_list', {}).data.get('tabs') or []
        for tab in tabs:
            if tab.get('id') == self.id:
                return {'url': str(tab.get('url') or ''), 'title': str(tab.get('title') or '')}
        raise NotFoundError(f'标签 {self.id} 已经不在了')

    def _raw(self, tool: str, args: Mapping[str, Any], timeout: Optional[float] = None):
        # tabId 放前面，这样显式传进来的 tabId 仍然能覆盖。
        return self._transport.call(tool, {'tabId': self.id, **dict(args)}, timeout=timeout)

    # ---------- 失败解释 ----------

    def _hinted(self, tool: str, spec: LocatorSpec, error: ToolError) -> ToolError:
        """主文档里找不到时补一句原因：在 iframe 里、被遮罩挡住，还是单纯没有。"""
        hint = self._missing_hint(spec)
        if not hint:
            return error
        payload = dict(error.payload)
        payload['error'] = f'{payload.get("error") or error}；{hint}'
        return ToolError(tool, payload)

    def _missing_hint(self, spec: LocatorSpec) -> str:
        if spec.frame:
            return f'已经在 iframe「{spec.frame}」里找过：确认 frame 没跳转，或换一段更长的 URL 片段'
        try:
            frames = self.frames()
        except BrowserPilotError:
            frames = []
        if frames:
            where = self._probe_frames(spec, frames)
            if where is not None:
                label = where.url or where.name or where.selector or 'about:blank'
                return (
                    f'元素不在主文档，它在 iframe「{label}」里：'
                    f'用 page.frame_locator({where.selector or "iframe"!r}).locator(...) 进 frame 再操作'
                )
            urls = '、'.join((frame.url or frame.name or 'about:blank') for frame in frames[:4])
            return f'主文档里没有；页面有 {len(frames)} 个 iframe（{urls}），元素可能在其中一个里'
        overlays = self._overlay_count()
        if overlays:
            return (
                f'页面上有 {overlays} 个遮罩/弹层，元素可能被挡住：'
                '先 page.call("page_overlay", {"action": "list"}) 看清楚再 dismiss'
            )
        return ''

    def _probe_frames(self, spec: LocatorSpec, frames: List['Frame']) -> Optional['Frame']:
        """只在失败时跑：挨个 frame 找一下这个选择器，用来判断「元素在 iframe 里」。"""
        if not (spec.selector or spec.xpath):
            return None
        for frame in frames[:4]:
            try:
                if frame.count(spec) > 0:
                    return frame
            except BrowserPilotError:
                continue
        return None

    def _overlay_count(self) -> int:
        try:
            data = self._raw('page_overlay', {'action': 'list'}).data
        except BrowserPilotError:
            return 0
        return len(data.get('overlays') or [])

    def _poll_text(self, text: str, state: str, timeout: float, poll: float) -> None:
        deadline = time.monotonic() + timeout
        try:
            while True:
                found = self.call('page_find', {'text': text})
                # page_find 返回 { matches, active }；total 兜底兼容旧载荷
                present = _as_int(found.get('matches', found.get('total'))) > 0
                if present != (state == 'gone'):
                    return
                if time.monotonic() > deadline:
                    raise NotFoundError(
                        f"等了 {timeout}s，页面上{'还' if state == 'gone' else '没'}出现「{text}」"
                    )
                time.sleep(poll)
        finally:
            # 原生查找会高亮，收尾一定要清掉。
            try:
                self.call('page_find', {'stop': True})
            except BrowserPilotError:
                pass

    def _poll_tree(self, name: str, state: str, timeout: float, poll: float) -> None:
        """page_wait 不认 role，只能轮询无障碍元素树。"""
        deadline = time.monotonic() + timeout
        while True:
            present = name in self.tree(mode='interactive')
            if present != (state == 'gone'):
                return
            if time.monotonic() > deadline:
                raise NotFoundError(
                    f"等了 {timeout}s，无障碍树里{'还' if state == 'gone' else '没'}出现「{name}」"
                )
            time.sleep(poll)



class _ExpectedDownload:
    """并发安全的单次下载预约句柄：进入时向主进程预约落盘路径，退出时自动等待完成并计算校验值。"""

    def __init__(
        self,
        page: Page,
        save_path: str,
        url_contains: Optional[str] = None,
        overwrite: Optional[bool] = None,
        timeout: float = 60.0,
    ) -> None:
        self._page = page
        self._save_path = save_path
        self._url_contains = url_contains
        self._overwrite = overwrite
        self._timeout = timeout
        self.expect_id: str = ''
        self.value: Dict[str, Any] = {}

    def __enter__(self) -> '_ExpectedDownload':
        args: Dict[str, Any] = {
            'action': 'expect',
            'tabId': self._page.id,
            'env': self._page.env,
            'path': self._save_path,
        }
        if self._url_contains is not None:
            args['urlContains'] = self._url_contains
        if self._overwrite is not None:
            args['overwrite'] = self._overwrite
        armed = self._page._transport.call('download_manage', args).data
        self.expect_id = str(armed.get('expectId') or '')
        return self

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> bool:
        if exc_type is not None or not self.expect_id:
            return False
        self.value = self._page._transport.call(
            'download_manage',
            {'action': 'await', 'id': self.expect_id, 'wait': self._timeout},
            timeout=max(self._timeout + 15.0, 30.0),
        ).data
        return False
