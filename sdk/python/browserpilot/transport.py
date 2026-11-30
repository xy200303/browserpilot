"""程序面 `/api/*` 的 HTTP 传输层：
- 默认本地模式：读取 `mcp.json` 里的 `api` + `token` 直连 `127.0.0.1`（绕过系统代理）；
- 远程调用模式：传入 `api` + `token`（或环境变量 `BROWSERPILOT_API` + `BROWSERPILOT_TOKEN`）调用远端实例。
"""

from __future__ import annotations

import base64
import json
import socket
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, Iterator, List, Mapping, Optional, Union

from .errors import InstallError, ToolError, TransportError
from .install import APP_VERSION
from .paths import mcp_file

_LOOPBACK_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))

__all__ = [
    'DEFAULT_TIMEOUT',
    'Endpoint',
    'ImagePart',
    'CallResult',
    'EventRecord',
    'normalize_api_url',
    'remote_endpoint',
    'read_endpoint',
    'Transport',
]

DEFAULT_TIMEOUT = 120.0
MAX_WAIT_SECONDS = 25.0
MAX_RESPONSE_BYTES = 32 * 1024 * 1024


def normalize_api_url(raw: str) -> str:
    trimmed = (raw or '').strip().rstrip('/')
    if not trimmed:
        return ''
    parsed = urllib.parse.urlparse(trimmed)
    if parsed.scheme and parsed.netloc and parsed.path in ('', '/'):
        return f'{trimmed}/api'
    return trimmed


@dataclass(frozen=True)
class Endpoint:
    api: str
    token: str
    url: str = ''

    @property
    def label(self) -> str:
        return self.api or self.url or 'unknown'


@dataclass
class ImagePart:
    """截图类工具才有：App 把图片放在同级 `image` 字段里。"""

    mime_type: str
    data: bytes


@dataclass
class CallResult:
    data: Dict[str, Any] = field(default_factory=dict)
    image: Optional[ImagePart] = None


@dataclass
class EventRecord:
    seq: int
    type: str
    at: int
    payload: Dict[str, Any] = field(default_factory=dict)
    env: Optional[str] = None
    tab_id: Optional[str] = None

    @classmethod
    def of(cls, raw: Mapping[str, Any]) -> 'EventRecord':
        return cls(
            seq=int(raw.get('seq') or 0),
            type=str(raw.get('type') or ''),
            at=int(raw.get('at') or 0),
            payload=dict(raw.get('payload') or {}),
            env=raw.get('env'),
            tab_id=raw.get('tabId'),
        )


EndpointLike = Union[Endpoint, Mapping[str, Any]]


def remote_endpoint(api: str, token: str) -> Endpoint:
    clean_api = normalize_api_url(api)
    clean_token = (token or '').strip()
    if not clean_api or not clean_token:
        raise TransportError('远程调用需要同时提供 api 地址和 token')
    return Endpoint(api=clean_api, token=clean_token)


def _missing_api() -> str:
    return (
        f'本机装的 BrowserPilot 太旧，没有 /api（对应 SDK v{APP_VERSION}）。'
        '请升级，或用 BROWSERPILOT_EXE 指定新版本。'
    )


def _endpoint_of(value: EndpointLike) -> Endpoint:
    if isinstance(value, Endpoint):
        if value.token and not value.api:
            raise InstallError(_missing_api())
        if value.api and value.token:
            return Endpoint(api=normalize_api_url(value.api), token=value.token.strip(), url=value.url)
        raise TransportError('endpoint 需要同时提供 api 和 token')
    if isinstance(value, Mapping):
        token = value.get('token')
        api = value.get('api')
        if token and not api:
            raise InstallError(_missing_api())
        if api and token:
            return Endpoint(
                api=normalize_api_url(str(api)),
                token=str(token).strip(),
                url=str(value.get('url') or ''),
            )
    raise TransportError('endpoint 需要同时提供 api 和 token')


def read_endpoint(file=None) -> Endpoint:
    """读取 App 写下的 mcp.json。"""
    path = Path(file) if file is not None else Path(mcp_file())
    if not path.is_file():
        raise TransportError(
            f'没找到 {path}。要么 BrowserPilot 没启动过，要么 MCP 在设置里被关掉了。'
        )
    try:
        saved = json.loads(path.read_text(encoding='utf-8'))
    except (OSError, ValueError) as error:
        raise TransportError(f'{path} 不是合法的 JSON') from error
    if not isinstance(saved, Mapping):
        raise TransportError(f'{path} 里缺 token')
    return _endpoint_of(saved)


def _is_loopback(api_url: str) -> bool:
    try:
        host = (urllib.parse.urlparse(api_url).hostname or '').lower()
        return host in ('127.0.0.1', 'localhost', '::1')
    except ValueError:
        return False


class Transport:
    """程序面 `/api/*` 的 HTTP 传输通道。"""

    def __init__(self, endpoint: EndpointLike, timeout: float = DEFAULT_TIMEOUT):
        self.endpoint = _endpoint_of(endpoint)
        self.timeout = timeout
        self._closed = False

    # ---------- 探活 / 目录 ----------

    def ping(self, timeout: float = 2.0) -> bool:
        try:
            self._request('GET', '/tools', timeout)
            return True
        except Exception:  # noqa: BLE001
            return False

    def tools(self) -> List[Dict[str, Any]]:
        try:
            payload = self._request('GET', '/tools', 10)
        except TransportError:
            return []
        tools = payload.get('tools') if isinstance(payload, Mapping) else None
        return list(tools or [])

    # ---------- 调用 ----------

    def call(
        self,
        name: str,
        args: Optional[Mapping[str, Any]] = None,
        timeout: Optional[float] = None,
    ) -> CallResult:
        payload = self._request(
            'POST',
            '/call',
            self.timeout if timeout is None else timeout,
            {'tool': name, 'args': dict(args or {})},
        )
        if not isinstance(payload, Mapping):
            raise TransportError(f'{name} 返回的不是 JSON 对象')
        data = dict(payload)
        image = None
        raw_image = data.pop('image', None)
        if isinstance(raw_image, Mapping) and raw_image.get('data'):
            image = ImagePart(
                mime_type=str(raw_image.get('mimeType') or 'image/png'),
                data=base64.b64decode(str(raw_image['data'])),
            )
        if data.get('ok') is False:
            raise ToolError(name, data)
        return CallResult(data=data, image=image)

    # ---------- 事件 ----------

    def events(
        self,
        since: Optional[int] = None,
        types: Optional[List[str]] = None,
        env: Optional[str] = None,
        tab_id: Optional[str] = None,
        wait: float = MAX_WAIT_SECONDS,
        limit: Optional[int] = None,
    ) -> Dict[str, Any]:
        body: Dict[str, Any] = {'wait': round(max(0.0, min(MAX_WAIT_SECONDS, float(wait))) * 1000)}
        if since is not None:
            body['since'] = since
        if types:
            body['types'] = list(types)
        if env:
            body['env'] = env
        if tab_id:
            body['tabId'] = tab_id
        if limit is not None:
            body['limit'] = limit
        payload = self._request('POST', '/events', body['wait'] / 1000 + 10, body)
        return dict(payload or {})

    def event_stream(
        self,
        types: Optional[List[str]] = None,
        env: Optional[str] = None,
        tab_id: Optional[str] = None,
        since: Optional[int] = None,
    ) -> Iterator[EventRecord]:
        while True:
            result = self.events(since=since, types=types, env=env, tab_id=tab_id)
            if result.get('busy'):
                time.sleep(0.1)
                continue
            since = result.get('seq', since)
            for raw in result.get('events') or []:
                yield EventRecord.of(raw)

    def close(self) -> None:
        self._closed = True

    # ---------- 内部 ----------

    def _request(self, method: str, path: str, timeout: float, body: Optional[Mapping[str, Any]] = None):
        if self._closed:
            raise TransportError('连接已经关了')
        url = f'{self.endpoint.api}{path}'
        data = None if body is None else json.dumps(body, ensure_ascii=False).encode('utf-8')
        headers = {'Authorization': f'Bearer {self.endpoint.token}'}
        if data is not None:
            headers['Content-Type'] = 'application/json'
        request = urllib.request.Request(url, data=data, method=method, headers=headers)
        opener = _LOOPBACK_OPENER if _is_loopback(self.endpoint.api) else urllib.request.build_opener()
        try:
            with opener.open(request, timeout=timeout) as response:
                text = response.read(MAX_RESPONSE_BYTES).decode('utf-8', 'replace')
        except urllib.error.HTTPError as error:
            if error.code == 401:
                raise TransportError('token 不对，请检查 token 或重新读一遍 mcp.json') from error
            if error.code == 403:
                raise TransportError('被 Origin 校验挡下了') from error
            detail = error.read().decode('utf-8', 'replace')[:200]
            raise TransportError(f'HTTP {error.code} {detail}') from error
        except (socket.timeout, TimeoutError) as error:
            raise TransportError(f'等了 {int(timeout * 1000)}ms 没回应') from error
        except urllib.error.URLError as error:
            if isinstance(error.reason, (socket.timeout, TimeoutError)):
                raise TransportError(f'等了 {int(timeout * 1000)}ms 没回应') from error
            raise TransportError(f'连不上 {self.endpoint.api}') from error
        except OSError as error:
            raise TransportError(f'连不上 {self.endpoint.api}') from error
        try:
            return json.loads(text) if text else {}
        except ValueError as error:
            raise TransportError(f'{path} 返回的不是 JSON：{text[:200]}') from error
