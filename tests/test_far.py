"""Концы связей из других проектов: board["far"] (без сети)."""
import unittest

from lazyop.op_client import OpenProjectClient, OpenProjectError
from lazyop.server import App


def rel(i, a, b):
    return {"id": i, "type": "relates", "_links": {"from": {"href": f"/api/v3/work_packages/{a}"}, "to": {"href": f"/api/v3/work_packages/{b}"}}}


class FarTasks(unittest.TestCase):
    def board(self, brief):
        app = App.__new__(App)
        app.meta = lambda pid: {"fields": {}, "types": []}
        app.statuses = lambda: []

        class Client:
            base_url = "http://x"
            def project_work_packages(self, pid): return []
            def relations_for(self, ids): return [rel(1, 5, 7), rel(2, 9, 5)]
        c = Client()
        c.work_packages_brief = brief
        c.project_work_packages = lambda pid: [{"id": 5, "subject": "A", "_links": {}}]
        app.client = c
        return app.board(99)

    def setUp(self):
        import lazyop.server as s
        self.real, s.build_board = s.build_board, lambda w, r, *a: {"items": [], "relations": [s.normalize_relation(x) for x in r]}
        self.addCleanup(setattr, s, "build_board", self.real)

    def test_only_ends_outside_the_project_are_asked(self):
        self.assertEqual(self.board(lambda ids: [{"id": i} for i in ids])["far"], [{"id": 7}, {"id": 9}])

    def test_refusal_does_not_break_the_board(self):
        def no(ids):
            raise OpenProjectError(403, "нет")
        got = self.board(no)
        self.assertEqual((got["far"], len(got["relations"])), ([], 2))

    def test_brief(self):
        w = {"id": 3, "subject": "Жгут", "date": "2027-01-10", "_links": {"project": {"href": "/api/v3/projects/98", "title": "Другой"}}}
        got = OpenProjectClient._brief(w)
        self.assertEqual((got["projectId"], got["project"], got["start"], got["due"]), (98, "Другой", "2027-01-10", "2027-01-10"))


if __name__ == "__main__":
    unittest.main()
