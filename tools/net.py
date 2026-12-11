#!/usr/bin/env python3
"""Единая сеть проекта: без env-прокси + рабочий CA-бандл.

Зачем: `~/.zshrc` и `~/.proxy_funcs.sh` экспортируют глобальные HTTP(S)/ALL_PROXY
на внешний 172.120.21.141:64468/64469 (в самом `.zshrc` отмечено, что с мака он
не работает) и socks5h-схему, которую urllib не понимает вообще. Любой скрипт с
голым `urllib.request.urlopen` наследует это окружение и падает по таймауту или
с `unknown url type: socks5h`.

Вторая причина на этой машине: у python.org 3.12 отсутствует
`/Library/Frameworks/Python.framework/Versions/3.12/etc/openssl/cert.pem`, поэтому
любой https даёт `CERTIFICATE_VERIFY_FAILED`. Здесь CA берётся из `certifi`.

Использование:
    import net
    with net.open_url(req, timeout=30) as r:      # вместо urllib.request.urlopen
        data = r.read()
    data = net.get_json(req, timeout=30)

Прокси при необходимости передаётся явно — ADR-002: только точечно, не глобально.
"""

import json
import os
import ssl
import urllib.request

try:
    import certifi
except ImportError:  # без certifi остаётся системный бандл
    certifi = None


def default_context():
    cafile = certifi.where() if certifi else None
    return ssl.create_default_context(cafile=cafile)


DEFAULT_CONTEXT = default_context()


def build_opener(context=None):
    """Opener без env-прокси; TLS-контекст — переданный или общий certifi."""
    return urllib.request.build_opener(
        urllib.request.ProxyHandler({}),
        urllib.request.HTTPSHandler(context=context or DEFAULT_CONTEXT),
    )


OPENER = build_opener()


def open_url(req, timeout=60, context=None, proxy_url=None):
    """urlopen без env-прокси; TLS — certifi.

    Прокси только явно: open_url(req, proxy_url=net.env_proxy()).
    Прямой доступ к внешним хостам с этой машины проверен (OpenRouter — 200),
    поэтому наследовать env-прокси по умолчанию не нужно и вредно.
    """
    if proxy_url:
        handler = urllib.request.ProxyHandler({"http": proxy_url, "https": proxy_url})
        opener = urllib.request.build_opener(
            handler, urllib.request.HTTPSHandler(context=context or DEFAULT_CONTEXT)
        )
        return opener.open(req, timeout=timeout)
    opener = OPENER if context is None else build_opener(context)
    return opener.open(req, timeout=timeout)


def env_proxy():
    """Живой http(s)-прокси из окружения или None.

    Только для скриптов, которым нужен обход блокировки (OpenRouter, Gemini):
    вызывать явно — open_url(req, proxy_url=env_proxy()). Схему socks5h urllib
    не поддерживает и PySocks на машине нет, поэтому socks-переменные игнорируются.
    """
    for key in ("HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy", "ALL_PROXY", "all_proxy"):
        value = os.environ.get(key, "")
        if value.startswith(("http://", "https://")):
            return value
    return None


def get_json(req, timeout=60, context=None, **kwargs):
    with open_url(req, timeout=timeout, context=context, **kwargs) as r:
        return json.load(r)
