"""Аватарки: токен уходит только своему серверу OpenProject, на чужие сайты — нет.

Поднимаются два маленьких HTTP-сервера на 127.0.0.1: «OpenProject» и «чужой сайт».
"""
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from lazyop.op_client import OpenProjectClient

PNG = b"\x89PNG\r\n\x1a\nfake"
JPG = b"\xff\xd8\xff\xe0fake"
seen = []   # (сервер, путь, был ли Authorization)


def _handler(name, routes):
    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_GET(self):
            seen.append((name, self.path, bool(self.headers.get("Authorization"))))
            code, headers, body = routes(self)
            self.send_response(code)
            for k, v in headers.items():
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(body)
    return H


def _start(handler):
    srv = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


class AvatarTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        def other(h):
            return 200, {"Content-Type": "image/png"}, PNG
        cls.other = _start(_handler("other", other))
        other_url = f"http://127.0.0.1:{cls.other.server_address[1]}"

        def op(h):
            if h.path == "/api/v3/users/1/avatar":      # картинка загружена в OpenProject
                return 302, {"Location": "/api/v3/attachments/5/content"}, b""
            if h.path == "/api/v3/attachments/5/content":
                if not h.headers.get("Authorization"):
                    return 401, {}, b""
                return 200, {"Content-Type": "image/png"}, PNG
            if h.path == "/api/v3/users/4/avatar":      # JPEG с типом octet-stream, как отдаёт хранилище BRT
                return 200, {"Content-Type": "application/octet-stream"}, JPG
            if h.path == "/api/v3/users/5/avatar":      # не картинка
                return 200, {"Content-Type": "application/octet-stream"}, b"<html>"
            if h.path == "/api/v3/users/2/avatar":      # картинка на чужом сайте
                return 302, {"Location": other_url + "/avatar/2"}, b""
            return 404, {}, b""
        cls.op = _start(_handler("op", op))
        cls.client = OpenProjectClient(f"http://127.0.0.1:{cls.op.server_address[1]}", "secret")

    @classmethod
    def tearDownClass(cls):
        for s in (cls.op, cls.other):
            s.shutdown()
            s.server_close()

    def setUp(self):
        seen.clear()

    def test_uploaded_avatar_gets_token_on_own_server(self):
        self.assertEqual(self.client.avatar(1), ("image/png", PNG))
        self.assertIn(("op", "/api/v3/attachments/5/content", True), seen)

    def test_token_never_goes_to_other_site(self):
        # Чужой сайт по http — не ходим вовсе; в любом случае без токена
        self.client.avatar(2)
        self.assertFalse(any(name == "other" and auth for name, _, auth in seen))

    def test_jpeg_sent_as_octet_stream(self):
        self.assertEqual(self.client.avatar(4), ("image/jpeg", JPG))
        self.assertIsNone(self.client.avatar(5))

    def test_no_avatar(self):
        self.assertIsNone(self.client.avatar(3))


if __name__ == "__main__":
    unittest.main()
