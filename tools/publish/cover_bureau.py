#!/usr/bin/env python3
"""Обложка статьи AI Bureau по общему шаблону (бренд: AI BUREAU, #B95433).

Обёртка над cover.py: та же вёрстка и рендер (Chrome headless), подставлен
брендовый шаблон cover-template-bureau.svg (AI BUREAU, #B95433,
ai-bureau.online). Все флаги те же, что у cover.py (--help там).

Пример:
  python3 tools/publish/cover_bureau.py --slug pilot-2-4-nedeli --word ПИЛОТ \
      --number 2–4 --label НЕДЕЛИ --line1 "от входа до решения" \
      --line2 "продолжать или стоп" --dry-run
"""
from __future__ import annotations

from pathlib import Path

import cover

ROOT = Path(__file__).resolve().parents[2]
cover.TEMPLATE = ROOT / "docs" / "design" / "cover-template-bureau.svg"

if __name__ == "__main__":
    raise SystemExit(cover.main())
