#!/usr/bin/env python3
"""Один вызов умной модели через локальный шлюз — без инструментов и истории.

Читает готовый пакет фактов, отправляет его одним запросом и сохраняет ответ.
Ключ берётся из ~/.config/opencode/.env и никуда не выводится.
"""

import argparse
import json
import pathlib
import sys
import urllib.error
import urllib.request
# --- общая сеть проекта: игнор env-прокси + CA certifi (tools/net.py) ---
import pathlib as _pl
import sys as _sys

for _p in _pl.Path(__file__).resolve().parents:
    if (_p / "tools" / "net.py").is_file():
        _sys.path.insert(0, str(_p / "tools"))
        break
import net  # noqa: E402
# --- /общая сеть ---

ROOT = pathlib.Path(__file__).resolve().parents[1]
ENV = pathlib.Path.home() / ".config/opencode/.env"
URL = "http://127.0.0.1:20128/v1/chat/completions"
SYSTEM = (
    "Ты старший аудитор и стратег AI-бюро. Ответь одним сообщением на русском, "
    "без вызова инструментов. Различай Verified и гипотезу. Не обещай правки "
    "кода или публикации без одобрения владельца."
)


def get_key() -> str:
    for line in ENV.read_text(encoding="utf-8").splitlines():
        if line.startswith("OMNI_API_KEY="):
            return line.split("=", 1)[1].strip()
    raise SystemExit("OMNI_API_KEY not found in ~/.config/opencode/.env")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Один вызов fable с пакетом фактов; ответ пишется в файл.",
        epilog=(
            "Примеры:\n"
            "  python3 tools/ask_fable_once.py --dry-run\n"
            "  python3 tools/ask_fable_once.py --pack docs/audit/fact-pack-ai-bureau.md "
            "--out docs/audit/fable-answer-2026-11-24.md"
        ),
    )
    parser.add_argument("--pack", type=pathlib.Path, default=ROOT / "docs/audit/fact-pack-ai-bureau.md")
    parser.add_argument("--out", type=pathlib.Path, default=ROOT / "docs/audit/fable-answer-2026-11-24.md")
    parser.add_argument("--model", default="proxyapi/anthropic/claude-fable-5-2")
    parser.add_argument("--max-tokens", type=int, default=3000)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    if not args.pack.exists():
        raise SystemExit(f"Пакет не найден: {args.pack}")
    pack = args.pack.read_text(encoding="utf-8")
    if args.dry_run:
        print(f"dry-run: {args.model}, вход ~{len(pack)} символов, "
              f"потолок вывода {args.max_tokens}, ответ → {args.out}")
        return

    payload = {
        "model": args.model,
        "messages": [
            {"role": "system", "content": SYSTEM},
            {"role": "user", "content": pack},
        ],
        "max_completion_tokens": args.max_tokens,
        "stream": False,
    }
    req = urllib.request.Request(
        URL,
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={"Authorization": f"Bearer {get_key()}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with net.open_url(req, timeout=180) as resp:
            body = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "replace")[:600]
        print(f"HTTP {exc.code}: {detail}", file=sys.stderr)
        if exc.code == 402:
            print(
                "Не повторяйте запрос и не переключайте модель: 402 ничего не списывает, "
                "но каждый ретрай шлёт тот же пакет заново. Пополните ProxyAPI и "
                "запустите скрипт один раз (см. ADR-007 §8).",
                file=sys.stderr,
            )
        raise SystemExit(1)
    except OSError as exc:
        print(f"Шлюз недоступен: {exc}", file=sys.stderr)
        raise SystemExit(1)

    answer = body["choices"][0]["message"]["content"]
    usage = body.get("usage", {})
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(answer.strip() + "\n", encoding="utf-8")
    print(f"Ответ сохранён: {args.out} ({len(answer)} символов); "
          f"токены в/вы: {usage.get('prompt_tokens')}/{usage.get('completion_tokens')}")


if __name__ == "__main__":
    main()
