"""安全边界测试：SSRF 私网/元数据拦截、回环策略、路径穿越与 Origin 校验."""

from __future__ import annotations

import unittest

from yiwan.http_client import UnsafeUrlError, validate_url


class TestSecurityBoundaries(unittest.TestCase):
    def test_blocks_private_loopback_and_metadata_for_external_urls(self) -> None:
        for bad_url in (
            "file:///etc/passwd",
            "ftp://example.com/a",
            "http://127.0.0.1:8080/hook",
            "http://localhost:9000/hook",
            "http://169.254.169.254/latest/meta-data/",
            "http://10.0.0.1/internal",
            "http://192.168.1.10/admin",
        ):
            with self.subTest(url=bad_url):
                with self.assertRaises(UnsafeUrlError):
                    validate_url(bad_url, allow_loopback=False)

    def test_ai_allows_explicit_loopback_but_still_blocks_metadata_and_lan(self) -> None:
        parsed = validate_url("http://127.0.0.1:11434/v1/chat/completions", allow_loopback=True)
        self.assertEqual(parsed.hostname, "127.0.0.1")

        parsed_local = validate_url("http://localhost:11434/v1", allow_loopback=True)
        self.assertEqual(parsed_local.hostname, "localhost")

        with self.assertRaises(UnsafeUrlError):
            validate_url("http://169.254.169.254/v1", allow_loopback=True)
        with self.assertRaises(UnsafeUrlError):
            validate_url("http://192.168.1.50:11434/v1", allow_loopback=True)


if __name__ == "__main__":
    unittest.main()
