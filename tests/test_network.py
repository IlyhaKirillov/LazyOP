"""Сетевые сбои: обрыв и таймаут при чтении ответа OpenProject дают понятную ошибку, а не рвут соединение."""
import http.client
import io
import json
import unittest
from unittest import mock

from lazyop.op_client import OpenProjectClient, OpenProjectError
from lazyop.server import Handler


class ClientNetworkErrorTest(unittest.TestCase):
    def _client(self):
        return OpenProjectClient("https://op.example.test", "token")

    def test_timeout_while_reading(self):
        with mock.patch("urllib.request.urlopen", side_effect=TimeoutError("timed out")):
            with self.assertRaises(OpenProjectError) as cm:
                self._client()._request("GET", "/api/v3/projects")
        self.assertEqual(cm.exception.status, 0)
        self.assertIn("нет связи", cm.exception.message)

    def test_remote_disconnected(self):
        with mock.patch("urllib.request.urlopen", side_effect=http.client.RemoteDisconnected("closed")):
            with self.assertRaises(OpenProjectError):
                self._client()._request("GET", "/api/v3/projects")

    def test_connection_reset(self):
        with mock.patch("urllib.request.urlopen", side_effect=ConnectionResetError(10054, "reset")):
            with self.assertRaises(OpenProjectError):
                self._client()._request("GET", "/api/v3/projects")


class RelationsTest(unittest.TestCase):
    def test_parts_together_without_repeats(self):
        """Связи запрашиваются частями по 100 задач одновременно; связь из двух частей — один раз."""
        c, asked = OpenProjectClient("https://op.example.test", "token"), []

        def get_all(path, params):
            ids = json.loads(params["filters"])[0]["involved"]["values"]
            asked.append(len(ids))
            return [{"id": 1}, {"id": int(ids[0])}]
        with mock.patch.object(c, "_get_all", side_effect=get_all):
            got = c.relations_for(range(1000, 1250))
        self.assertEqual(sorted(asked), [50, 100, 100])
        self.assertEqual([r["id"] for r in got], [1, 1000, 1100, 1200])


class GuardTest(unittest.TestCase):
    def test_unexpected_error_gives_500_json(self):
        h = Handler.__new__(Handler)
        sent = {}
        h._send = lambda status, payload, *a: sent.update(status=status, payload=payload)
        with mock.patch("sys.stderr", io.StringIO()):
            h._guard(lambda: (_ for _ in ()).throw(RuntimeError("сломалось")))
        self.assertEqual(sent["status"], 500)
        self.assertIn("сломалось", json.dumps(sent["payload"], ensure_ascii=False))


if __name__ == "__main__":
    unittest.main()
