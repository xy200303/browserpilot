"""cookie 的导出与注入。掉登录时不用重扫，把上次导出的 cookie 注回去就行。

Client 和 Page 都调这里，只是传进来的 call 不一样（Page 不能带 tabId，cookie 工具不认）。
"""

from __future__ import annotations

from typing import Any, Callable, Dict, List, Optional

__all__ = ['list_cookies', 'add_cookies', 'clear_cookies']

Call = Callable[[str, Dict[str, Any]], Dict[str, Any]]

_ALLOWED_FIELDS = ('name', 'value', 'domain', 'path', 'secure', 'httpOnly', 'expirationDate', 'url')


def _cookie_url(cookie: Dict[str, Any]) -> str:
    host = str(cookie.get('domain') or '').lstrip('.')
    path = str(cookie.get('path') or '/')
    if not path.startswith('/'):
        path = '/' + path
    scheme = 'https' if cookie.get('secure') else 'http'
    return f'{scheme}://{host}{path}'


def list_cookies(call: Call, env: Optional[str] = None, domain: Optional[str] = None) -> List[Dict[str, Any]]:
    args: Dict[str, Any] = {}
    if env:
        args['env'] = env
    if domain:
        args['domain'] = domain
    data = call('cookie_list', args)
    return list(data.get('cookies') or [])


def add_cookies(call: Call, cookies: Any, env: Optional[str] = None) -> int:
    items = list(cookies) if isinstance(cookies, (list, tuple)) else [cookies]
    written = 0
    for item in items:
        payload: Dict[str, Any] = {}
        for key in _ALLOWED_FIELDS:
            val = item.get(key)
            if val is not None and val != '':
                payload[key] = val
        if item.get('value') == '':
            payload['value'] = ''
        if not payload.get('name') or payload.get('value') is None:
            raise ValueError('cookie 至少要 name 和 value')
        if env:
            payload['env'] = env
        call('cookie_set', payload)
        written += 1
    return written


def clear_cookies(
    call: Call,
    name: Optional[str] = None,
    domain: Optional[str] = None,
    url: Optional[str] = None,
    all: bool = False,
    env: Optional[str] = None,
) -> None:
    if not any((name, domain, url, all)):
        raise ValueError('clear_cookies 至少要给 name / domain / url，或者 all=True')
    scope: Dict[str, Any] = {'name': name} if name else {}
    if domain:
        scope['domain'] = domain
    if url:
        scope['url'] = url
    if all:
        scope['all'] = True
    if env:
        scope['env'] = env
    if name and not (url or all):
        # 按 url + name 精确删除单条 cookie，避免旧版服务端把同域所有登录态一并清掉
        urls = sorted(
            {
                _cookie_url(item)
                for item in list_cookies(call, env=env, domain=domain)
                if item.get('name') == name and item.get('domain')
            }
        )
        for target_url in urls:
            scoped: Dict[str, Any] = {'name': name, 'url': target_url}
            if env:
                scoped['env'] = env
            call('cookie_remove', scoped)
        return
    call('cookie_remove', scope)
