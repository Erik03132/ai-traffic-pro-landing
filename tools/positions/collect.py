#!/usr/bin/env python3
"""Сбор позиций ai-traffic-pro.ru из API Яндекс.Вебмастера.

Источник — метод search-queries/popular (ТОП-3000 запросов с показами за период).
Секрет читается из .env (YANDEX_WM_TOKEN) и никуда не выводится.

Контракт выхода совпадает с разделом 3 дорожной карты:
docs/seo/position-monitoring-roadmap.md

Примеры:
    python3 tools/positions/collect.py --check
    python3 tools/positions/collect.py --dry-run --days 7
    python3 tools/positions/collect.py --date 2026-12-01 --out-dir data/positions
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import date as date_cls, datetime, timedelta, timezone
from pathlib import Path
# --- общая сеть проекта: игнор env-прокси + CA certifi (tools/net.py) ---
import pathlib as _pl
import sys as _sys

for _p in _pl.Path(__file__).resolve().parents:
    if (_p / "tools" / "net.py").is_file():
        _sys.path.insert(0, str(_p / "tools"))
        break
import net  # noqa: E402
# --- /общая сеть ---

ROOT = Path(__file__).resolve().parents[2]
API = "https://api.webmaster.yandex.net"
DEFAULT_ENV = ROOT / ".env"
DEFAULT_KEYWORDS = ROOT / "data/keywords-monitoring.json"
DEFAULT_OUT = ROOT / "data/positions"
DEFAULT_HOST = "ai-traffic-pro.ru"
REGION = 213  # Москва
MSK = timezone(timedelta(hours=3))
INDICATORS = (
    "TOTAL_SHOWS", "TOTAL_CLICKS", "AVG_SHOW_POSITION", "AVG_CLICK_POSITION",
)
DATE_FILE = re.compile(r"^\d{4}-\d{2}-\d{2}\.json$")


class CollectError(Exception):
    """Ошибка, которую нужно показать агенту/человеку без traceback."""


def normalize_phrase(value: str) -> str:
    return re.sub(r"\s+", " ", str(value).replace("ё", "е").strip().lower())


def parse_env(path: Path) -> dict[str, str]:
    if not path.exists():
        raise CollectError(f"нет файла окружения: {path}")
    result: dict[str, str] = {}
    for raw in path.read_text(encoding="utf-8", errors="replace").splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[len("export "):]
        if "=" not in line:
            continue
        key, value = line.split("=", 1)
        result[key.strip()] = value.strip().strip("\"'")
    return result


def read_token(env_path: Path) -> str:
    token = parse_env(env_path).get("YANDEX_WM_TOKEN", "")
    if not token:
        raise CollectError(f"в {env_path} нет YANDEX_WM_TOKEN")
    return token


def scope_hint(message: str) -> str:
    if "scope" not in message.lower() and "COMMON" not in message:
        return message
    return (
        "Не хватает прав токена Яндекс.Вебмастера (нужен scope COMMON). "
        "Откройте приложение на oauth.yandex.ru, включите права "
        "«Яндекс.Вебмастер API» — webmaster:hostinfo и webmaster:verify, "
        "заново получите токен и замените YANDEX_WM_TOKEN в .env. "
        "Список сайтов при этом уже виден — дело именно в scopes."
    )


def api_error_hint(code: int, body: str) -> str:
    if code == 403:
        return scope_hint(body)
    if "HOST_NOT_LOADED" in body or "is not loaded in Ya.Webmaster" in body:
        return (
            "Яндекс ещё не загрузил данные по сайту (HOST_NOT_LOADED). "
            "В Вебмастере пишет «Данные скоро появятся». Это очередь Яндекса, "
            "не ошибка токена и не права. Повторите --check через несколько дней."
        )
    return body


def api_get(token: str, path: str, params: dict | None = None) -> dict:
    url = API + path
    if params:
        url += "?" + urllib.parse.urlencode(params, doseq=True)
    request = urllib.request.Request(
        url,
        headers={"Authorization": "OAuth " + token, "Accept": "application/json"},
    )
    try:
        with net.open_url(request, timeout=30) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", "replace")
        try:
            message = json.loads(body).get("error_message", body)
        except (ValueError, AttributeError):
            message = body[:200]
        raise CollectError(
            f"API {path.split('?')[0]}: HTTP {exc.code}: "
            f"{api_error_hint(exc.code, body)}"
        ) from None
    except urllib.error.URLError as exc:
        raise CollectError(f"API недоступен: {exc.reason}") from None
    except (ValueError, json.JSONDecodeError) as exc:
        raise CollectError(f"API вернул не JSON: {exc}") from None


def resolve_host(token: str, host: str) -> tuple[int, str]:
    user = api_get(token, "/v4/user")
    uid = user.get("user_id")
    if not uid:
        raise CollectError("API не вернул user_id")
    hosts = api_get(token, f"/v4/user/{uid}/hosts").get("hosts", [])
    target = host.lower().rstrip("/")
    for item in hosts:
        url = str(item.get("ascii_host_url", "")).lower().rstrip("/")
        if target in url:
            return int(uid), str(item["host_id"])
    available = ", ".join(str(i.get("ascii_host_url")) for i in hosts) or "нет"
    raise CollectError(f"сайт {host} не найден в Вебмастере. Доступные: {available}")


def fetch_queries(token: str, uid: int, host_id: str,
                  date_from: str, date_to: str, limit: int = 500) -> list[dict]:
    base = f"/v4/user/{uid}/hosts/{host_id}/search-queries/popular"
    collected: list[dict] = []
    total = None
    for page in range(20):
        params = {
            "order_by": "TOTAL_SHOWS",
            "query_indicator": list(INDICATORS),
            "date_from": date_from,
            "date_to": date_to,
            "offset": len(collected),
            "limit": limit,
        }
        payload = api_get(token, base, params)
        batch = payload.get("queries", [])
        collected.extend(batch)
        if total is None:
            total = int(payload.get("count") or 0)
        if not batch or len(collected) >= total:
            break
    return collected


def index_from_dict(keywords: dict) -> dict[str, dict]:
    result: dict[str, dict] = {}
    for item in keywords.get("phrases", []):
        key = normalize_phrase(item.get("phrase", ""))
        if key:
            result[key] = item
    return result


def load_keyword_index(path: Path) -> dict[str, dict]:
    if not path.exists():
        raise CollectError(f"нет файла фраз: {path}")
    try:
        return index_from_dict(json.loads(path.read_text(encoding="utf-8")))
    except (ValueError, OSError) as exc:
        raise CollectError(f"не удалось прочитать {path}: {exc}") from None


def position_weight(position: int | None) -> float:
    if not position or position <= 0:
        return 0.0
    if position <= 3:
        return 1.0
    if position <= 10:
        return 0.6
    if position <= 30:
        return 0.25
    if position <= 50:
        return 0.1
    return 0.02


def _prev_index(prev: dict | None) -> dict[str, dict]:
    if not prev:
        return {}
    entries = prev.get("phrases", {})
    if isinstance(entries, list):
        return {normalize_phrase(e.get("phrase", "")): e for e in entries}
    return {normalize_phrase(k): v for k, v in entries.items()}


def build_snapshot(raw_queries: list[dict], keywords: dict[str, dict], day: str,
                   prev: dict | None = None, date_from: str | None = None,
                   date_to: str | None = None, host: str = DEFAULT_HOST) -> dict:
    previous = _prev_index(prev)
    phrases = []
    cluster_rows: dict[str, list[dict]] = {}
    landing_rows: dict[str, dict] = {}
    alerts = []

    for row in raw_queries:
        phrase = normalize_phrase(row.get("query_text", ""))
        if not phrase:
            continue
        indicators = row.get("indicators", {}) or {}
        raw_position = indicators.get("AVG_SHOW_POSITION")
        position = int(round(float(raw_position))) if raw_position else 0
        shows = int(round(float(indicators.get("TOTAL_SHOWS") or 0)))
        clicks = int(round(float(indicators.get("TOTAL_CLICKS") or 0)))
        ctr = round(clicks / shows, 4) if shows else 0.0

        meta = keywords.get(phrase, {})
        cluster = meta.get("cluster") or "other"
        page = meta.get("page")
        priority = meta.get("priority")

        old = previous.get(phrase, {})
        old_yandex = old.get("yandex", {}) if isinstance(old, dict) else {}
        old_position = old_yandex.get("position") or 0
        old_history = old.get("history") or ([old_position] if old_position else [])
        history = list(old_history) + ([position] if position else [])
        history = history[-90:]

        item = {
            "phrase": row.get("query_text", "").strip(),
            "cluster": cluster,
            "page": page,
            "priority": priority,
            "yandex": {
                "position": position or None,
                "prev": old_position or None,
                "impressions": shows,
                "clicks": clicks,
                "ctr": ctr,
            },
            "source": "webmaster",
            "history": history,
        }
        phrases.append(item)
        cluster_rows.setdefault(cluster, []).append(item)
        if page:
            landing = landing_rows.setdefault(page, {
                "page": page, "impressions": 0, "clicks": 0, "leads": None,
            })
            landing["impressions"] += shows
            landing["clicks"] += clicks

        if priority in (1, 2) and old_position:
            drop = position - old_position if position else 99
            if drop >= 5 or (priority == 1 and old_position <= 10 < (position or 99)):
                alerts.append({
                    "level": "warn",
                    "text": (f"«{item['phrase']}»: {old_position} → "
                             f"{position or 'вне топа'}"),
                })

    clusters = []
    for cluster_id, rows in sorted(cluster_rows.items()):
        shows_sum = sum(r["yandex"]["impressions"] for r in rows)
        weighted = sum(
            r["yandex"]["impressions"] * position_weight(r["yandex"]["position"])
            for r in rows
        )
        positions = [r["yandex"]["position"] for r in rows if r["yandex"]["position"]]
        clusters.append({
            "id": cluster_id,
            "top3": sum(1 for p in positions if p <= 3),
            "top10": sum(1 for p in positions if p <= 10),
            "top30": sum(1 for p in positions if p <= 30),
            "visibility": round(weighted / shows_sum, 3) if shows_sum else 0.0,
        })

    phrases.sort(key=lambda p: (-p["yandex"]["impressions"], p["phrase"]))
    now = datetime.now(MSK).replace(microsecond=0).isoformat()
    return {
        "date": day,
        "generatedAt": now,
        "region": REGION,
        "period": {"from": date_from, "to": date_to},
        "source": "webmaster",
        "host": host,
        "clusters": clusters,
        "phrases": phrases,
        "landing": sorted(landing_rows.values(), key=lambda r: -r["impressions"]),
        "alerts": alerts,
    }


def load_previous(out_dir: Path, day: str) -> dict | None:
    files = sorted(
        p for p in out_dir.glob("*.json")
        if DATE_FILE.match(p.name) and p.name[:10] < day
    )
    if not files:
        return None
    try:
        return json.loads(files[-1].read_text(encoding="utf-8"))
    except (ValueError, OSError):
        return None


def write_json(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def format_summary(snapshot: dict) -> str:
    lines = [
        f"Срез {snapshot['date']} ({snapshot['period']['from']} — "
        f"{snapshot['period']['to']}), Источник: Яндекс.Вебмастер",
        f"Фраз с показами: {len(snapshot['phrases'])}; "
        f"показов: {sum(p['yandex']['impressions'] for p in snapshot['phrases'])}",
    ]
    for cluster in snapshot["clusters"]:
        lines.append(
            f"  {cluster['id']}: топ-3 {cluster['top3']}, топ-10 {cluster['top10']}, "
            f"топ-30 {cluster['top30']}, видимость {cluster['visibility']}"
        )
    lines.extend(f"  ! {a['text']}" for a in snapshot["alerts"])
    return "\n".join(lines)


def check_access(token: str, host: str) -> dict:
    uid, host_id = resolve_host(token, host)
    today = datetime.now(MSK).date()
    queries = fetch_queries(token, uid, host_id,
                            (today - timedelta(days=7)).isoformat(),
                            today.isoformat(), limit=10)
    return {"user_id": uid, "host_id": host_id, "queries": len(queries)}


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Сбор позиций сайта из API Яндекс.Вебмастера.",
        epilog=(
            "Примеры:\n"
            "  python3 tools/positions/collect.py --check\n"
            "  python3 tools/positions/collect.py --dry-run --days 7\n"
            "  python3 tools/positions/collect.py --date 2026-12-01 "
            "--out-dir data/positions\n"
            "Ошибки пишутся в stderr, код выхода отличен от нуля."
        ),
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("--check", action="store_true",
                        help="только проверить доступ к API, ничего не писать")
    parser.add_argument("--dry-run", action="store_true",
                        help="показать срез, не записывать файлы")
    parser.add_argument("--date", help="дата среза YYYY-MM-DD (по умолчанию сегодня МСК)")
    parser.add_argument("--from", dest="date_from", help="начало периода YYYY-MM-DD")
    parser.add_argument("--to", dest="date_to", help="конец периода YYYY-MM-DD")
    parser.add_argument("--days", type=int, default=7,
                        help="глубина периода, если --from/--to не заданы (по умолчанию 7)")
    parser.add_argument("--host", default=DEFAULT_HOST, help="домен сайта в Вебмастере")
    parser.add_argument("--env-file", type=Path, default=DEFAULT_ENV,
                        help="файл с YANDEX_WM_TOKEN")
    parser.add_argument("--keywords", type=Path, default=DEFAULT_KEYWORDS,
                        help="список фраз с кластерами и посадочными")
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT,
                        help="каталог для срезов")
    parser.add_argument("--json", action="store_true",
                        help="вывести срез в JSON вместо человекочитаемого вида")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        if args.days <= 0:
            raise CollectError("--days должно быть больше нуля")
        token = read_token(args.env_file)
        if args.check:
            info = check_access(token, args.host)
            print(f"Доступ есть: user_id={info['user_id']}, "
                  f"host_id={info['host_id']}, запросов за неделю={info['queries']}")
            return 0

        day = args.date or datetime.now(MSK).date().isoformat()
        try:
            end = date_cls.fromisoformat(args.date_to or day)
            start = date_cls.fromisoformat(
                args.date_from or (end - timedelta(days=args.days - 1)).isoformat()
            )
        except ValueError as exc:
            raise CollectError(f"неверная дата: {exc}") from None
        date_from, date_to = start.isoformat(), end.isoformat()

        uid, host_id = resolve_host(token, args.host)
        raw = fetch_queries(token, uid, host_id, date_from, date_to)
        keywords = load_keyword_index(args.keywords)
        previous = load_previous(args.out_dir, day)
        snapshot = build_snapshot(raw, keywords, day, previous, date_from, date_to,
                                  args.host)

        if args.json:
            print(json.dumps(snapshot, ensure_ascii=False, indent=2))
        else:
            print(format_summary(snapshot))
        if not args.dry_run:
            write_json(args.out_dir / f"{day}.json", snapshot)
            write_json(args.out_dir / "latest.json", snapshot)
            print(f"Записано: {args.out_dir / (day + '.json')}, "
                  f"{args.out_dir / 'latest.json'}")
        return 0
    except CollectError as exc:
        print(f"Ошибка: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
