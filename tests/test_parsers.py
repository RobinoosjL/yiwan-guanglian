"""行情解析器回归测试：腾讯、新浪、东方财富、麦蕊智数与通用自定义源."""

from __future__ import annotations

import datetime as dt
import json
import unittest

from yiwan.market.custom import parse_custom_payload, render_url_template
from yiwan.market.eastmoney import parse_eastmoney_snapshot, to_secid
from yiwan.market.mairui import parse_mairui_snapshot
from yiwan.market.sina import parse_sina_snapshots
from yiwan.market.tencent import parse_tencent_snapshots


class TestMarketParsers(unittest.TestCase):
    def test_sina_five_level_orderbook_and_timestamp_fixed(self) -> None:
        # 构造标准新浪 33 列行情串：买一(10=量股,11=价)..买五(18,19)，卖一(20,21)..卖五(28,29)，30=日期，31=时间
        cols = [""] * 33
        cols[0] = "贵州茅台"
        cols[1] = "1500.00"  # open
        cols[2] = "1495.00"  # preClose
        cols[3] = "1510.00"  # price
        cols[4] = "1520.00"  # high
        cols[5] = "1490.00"  # low
        cols[8] = "250000"  # volume (股) -> 2500 手
        cols[9] = "377500000.00"  # amount
        # 买一到买五
        for i in range(5):
            cols[10 + i * 2] = str((i + 1) * 1000)  # 10..50 手
            cols[11 + i * 2] = f"{1509 - i}.00"
        # 卖一到卖五
        for i in range(5):
            cols[20 + i * 2] = str((i + 1) * 2000)  # 20..100 手
            cols[21 + i * 2] = f"{1511 + i}.00"
        cols[30] = "2026-04-10"
        cols[31] = "14:35:20"
        raw = f'var hq_str_sh600519="{",".join(cols)}";\n'

        snaps = parse_sina_snapshots(raw)
        self.assertEqual(len(snaps), 1)
        s = snaps[0]
        self.assertEqual(s["symbol"], "sh600519")
        self.assertEqual(s["price"], 1510.0)
        self.assertEqual(s["volume"], 2500)
        self.assertEqual(s["bids"][0], [1509.0, 10])
        self.assertEqual(s["bids"][4], [1505.0, 50])
        self.assertEqual(s["asks"][0], [1511.0, 20])
        self.assertEqual(s["asks"][4], [1515.0, 100])
        expected_ts = int(dt.datetime(2026, 4, 10, 14, 35, 20).timestamp() * 1000)
        self.assertEqual(s["time"], expected_ts)

    def test_tencent_snapshot_parser(self) -> None:
        cols = ["0"] * 40
        cols[1] = "宁德时代"
        cols[2] = "300750"
        cols[3] = "215.50"
        cols[4] = "210.00"
        cols[5] = "211.00"
        cols[6] = "18000"
        cols[9], cols[10] = "215.40", "120"
        cols[19], cols[20] = "215.60", "85"
        cols[30] = "20260410143000"
        cols[33], cols[34], cols[37] = "218.00", "210.50", "388000"
        raw = f'v_sz300750="{"~".join(cols)}";\n'

        snaps = parse_tencent_snapshots(raw)
        self.assertEqual(len(snaps), 1)
        self.assertEqual(snaps[0]["name"], "宁德时代")
        self.assertEqual(snaps[0]["bids"][0], [215.4, 120])
        self.assertEqual(snaps[0]["asks"][0], [215.6, 85])

    def test_eastmoney_snapshot_and_secid(self) -> None:
        self.assertEqual(to_secid("sh600519"), "1.600519")
        self.assertEqual(to_secid("sz300750"), "0.300750")
        doc = {
            "data": {
                "f43": 151250,
                "f44": 152000,
                "f45": 149500,
                "f46": 150000,
                "f47": 32000,
                "f48": 480000000.0,
                "f57": "600519",
                "f58": "贵州茅台",
                "f60": 150100,
                "f86": 1712731200,
                "f19": 151200,
                "f20": 45,
                "f39": 151300,
                "f40": 60,
            }
        }
        snap = parse_eastmoney_snapshot("sh600519", doc)
        self.assertIsNotNone(snap)
        assert snap is not None
        self.assertEqual(snap["price"], 1512.5)
        self.assertEqual(snap["preClose"], 1501.0)
        self.assertEqual(snap["bids"][0], [1512.0, 45])
        self.assertEqual(snap["asks"][0], [1513.0, 60])

    def test_mairui_snapshot_parser(self) -> None:
        doc = {"mc": "平安银行", "p": 11.25, "o": 11.10, "yc": 11.05, "h": 11.35, "l": 11.02, "v": 42000, "cje": 47000000}
        snap = parse_mairui_snapshot("sz000001", doc)
        self.assertEqual(snap["symbol"], "sz000001")
        self.assertEqual(snap["price"], 11.25)
        self.assertEqual(snap["preClose"], 11.05)

    def test_custom_json_and_splitter_parsers(self) -> None:
        url = render_url_template("https://example.com/q/{market}/{code}?tk={token}", "sh600519", token="abc")
        self.assertEqual(url, "https://example.com/q/sh/600519?tk=abc")

        json_cfg = {
            "parserType": "json",
            "priceScale": 0.01,
            "fieldMapping": {
                "name": "data.name",
                "price": "data.last",
                "preClose": "data.prev",
                "volume": "data.vol",
            },
        }
        payload = json.dumps({"data": {"name": "示例股", "last": 1234, "prev": 1200, "vol": 999}})
        snap = parse_custom_payload("sh600000", payload, json_cfg)  # type: ignore[arg-type]
        self.assertEqual(snap["name"], "示例股")
        self.assertAlmostEqual(snap["price"], 12.34)
        self.assertAlmostEqual(snap["preClose"], 12.00)
        self.assertEqual(snap["volume"], 999)

        split_cfg = {
            "parserType": "splitter",
            "delimiter": "|",
            "priceScale": 1.0,
            "fieldMapping": {"name": 0, "price": 1, "preClose": 2},
        }
        snap2 = parse_custom_payload("sz000001", '"测试股|15.6|15.0"', split_cfg)  # type: ignore[arg-type]
        self.assertEqual(snap2["name"], "测试股")
        self.assertEqual(snap2["price"], 15.6)


if __name__ == "__main__":
    unittest.main()
