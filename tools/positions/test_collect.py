"""Тесты сбора позиций Яндекс.Вебмастера (TDD, шаг 1 — RED)."""
from __future__ import annotations

import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from tools.positions import collect


SAMPLE_QUERIES = [
    {"query_id": "q1", "query_text": "продвижение сайта москва", "indicators": {
        "TOTAL_SHOWS": 340, "TOTAL_CLICKS": 18,
        "AVG_SHOW_POSITION": 7.2, "AVG_CLICK_POSITION": 6.1}},
    {"query_id": "q2", "query_text": "seo услуги", "indicators": {
        "TOTAL_SHOWS": 90, "TOTAL_CLICKS": 4,
        "AVG_SHOW_POSITION": 14.6}},
    {"query_id": "q3", "query_text": "совсем новая фраза", "indicators": {
        "TOTAL_SHOWS": 12, "TOTAL_CLICKS": 0,
        "AVG_SHOW_POSITION": 42.0}},
]

KEYWORDS = {"phrases": [
    {"phrase": "продвижение сайта москва", "cluster": "seo",
     "page": "/services/seo/", "priority": 1},
    {"phrase": "seo услуги", "cluster": "seo",
     "page": "/services/seo/", "priority": 2},
]}


class NormalizeTest(unittest.TestCase):
    def test_register_yo_and_spaces(self):
        self.assertEqual(
            collect.normalize_phrase("  Продвижёние  Сайта МОСКВА  "),
            "продвижение сайта москва",
        )
        self.assertEqual(collect.normalize_phrase(" SEO  Услуги "), "seo услуги")


class KeywordIndexTest(unittest.TestCase):
    def test_index_and_unknown(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "keywords.json"
            path.write_text(json.dumps(KEYWORDS), encoding="utf-8")
            idx = collect.load_keyword_index(path)
        self.assertEqual(idx["продвижение сайта москва"]["cluster"], "seo")
        self.assertNotIn("совсем новая фраза", idx)


class PositionWeightTest(unittest.TestCase):
    def test_buckets(self):
        self.assertEqual(collect.position_weight(1), 1.0)
        self.assertGreater(collect.position_weight(3), collect.position_weight(10))
        self.assertGreater(collect.position_weight(10), collect.position_weight(30))
        self.assertGreaterEqual(collect.position_weight(80), 0.0)


class SnapshotTest(unittest.TestCase):
    def setUp(self):
        self.keywords = collect.index_from_dict(KEYWORDS)
        self.prev = {
            "phrases": {
                "продвижение сайта москва": {"yandex": {"position": 4,
                                                          "impressions": 300}},
                "seo услуги": {"yandex": {"position": 10,
                                          "impressions": 100}},
            }
        }

    def test_build_snapshot_contract(self):
        snap = collect.build_snapshot(SAMPLE_QUERIES, self.keywords, "2026-12-01",
                                      self.prev, date_from="2026-11-24",
                                      date_to="2026-12-01")
        self.assertEqual(snap["date"], "2026-12-01")
        self.assertEqual(snap["region"], 213)
        phrases = {p["phrase"]: p for p in snap["phrases"]}
        first = phrases["продвижение сайта москва"]
        self.assertEqual(first["cluster"], "seo")
        self.assertEqual(first["page"], "/services/seo/")
        self.assertEqual(first["priority"], 1)
        self.assertEqual(first["yandex"]["position"], 7)
        self.assertEqual(first["yandex"]["prev"], 4)
        self.assertEqual(first["yandex"]["impressions"], 340)
        self.assertEqual(first["yandex"]["clicks"], 18)
        self.assertAlmostEqual(first["yandex"]["ctr"], 18 / 340, places=4)
        self.assertEqual(first["history"], [4, 7])
        self.assertEqual(first["source"], "webmaster")
        unknown = phrases["совсем новая фраза"]
        self.assertEqual(unknown["cluster"], "other")
        self.assertIsNone(unknown["page"])

    def test_clusters_and_alerts(self):
        snap = collect.build_snapshot(SAMPLE_QUERIES, self.keywords, "2026-12-01",
                                      self.prev, date_from="2026-11-24",
                                      date_to="2026-12-01")
        seo = next(c for c in snap["clusters"] if c["id"] == "seo")
        self.assertEqual(seo["top10"], 1)
        self.assertEqual(seo["top30"], 2)
        alerts = [a["text"] for a in snap["alerts"]]
        self.assertFalse(any("продвижение сайта москва" in a for a in alerts))
        self.assertTrue(any("seo услуги" in a for a in alerts))

    def test_empty_input(self):
        snap = collect.build_snapshot([], {}, "2026-12-01", None)
        self.assertEqual(snap["phrases"], [])
        self.assertEqual(snap["alerts"], [])
        self.assertEqual(snap["clusters"], [])


class ScopeErrorTest(unittest.TestCase):
    def test_hint(self):
        msg = collect.scope_hint(
            "Access to this resource is not allowed with scopes available "
            "for this application. Required scope: COMMON"
        )
        self.assertIn("webmaster:hostinfo", msg)


class HostNotLoadedTest(unittest.TestCase):
    def test_hint(self):
        msg = collect.api_error_hint(
            404,
            '{"error_code":"HOST_NOT_LOADED",'
            '"error_message":"Host is not loaded in Ya.Webmaster yet"}',
        )
        self.assertIn("HOST_NOT_LOADED", msg)
        self.assertIn("Данные скоро появятся", msg)
        self.assertIn("очередь Яндекса", msg)


if __name__ == "__main__":
    unittest.main()


class FetchQueriesLimitTest(unittest.TestCase):
    def test_default_limit_within_webmaster_max(self):
        calls = []
        original = collect.api_get

        def fake_api_get(token, base, params):
            calls.append(params)
            return {"queries": [], "count": 0}

        collect.api_get = fake_api_get
        try:
            collect.fetch_queries("token", 1, "host", "2026-12-01", "2026-12-01")
        finally:
            collect.api_get = original
        self.assertTrue(calls)
        self.assertLessEqual(calls[0]["limit"], 500)
