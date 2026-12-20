"""Совещания (только чтение): нормализация ответов OpenProject, разбивка на предстоящие и прошедшие, файлы вложений."""
import unittest
from unittest import mock

from lazyop.board import IMAGE_TYPES, normalize_attachment, normalize_meeting, split_meetings
from lazyop.op_client import OpenProjectClient

BASE = "https://op.example.test"
JPG = b"\xff\xd8\xff\xe0fake"
PNG = b"\x89PNG\r\n\x1a\nfake"

MEETING = {
    "_type": "Meeting", "id": 843, "title": "Собрание отдела Тест", "location": "Лаба + телемост", "lockVersion": 1,
    "startTime": "2026-12-19T16:00:00.000Z", "endTime": "2026-12-19T17:00:00.000Z", "duration": 1,
    "createdAt": "2026-12-01T10:00:00.000Z", "updatedAt": "2026-12-18T10:00:00.000Z",
    "_links": {"attachments": {"href": "/api/v3/meetings/843/attachments"},
               "self": {"href": "/api/v3/meetings/843"},
               "author": {"href": "/api/v3/users/1", "title": "Иван Тестов"},
               "project": {"href": "/api/v3/projects/99", "title": "Проект"}},
}


def attachment(id=7, ctype="image/png", **kw):
    a = {"_type": "Attachment", "id": id, "fileName": "схема.png", "fileSize": 1234, "contentType": ctype,
         "createdAt": "2026-12-19T18:00:00.000Z", "description": {"raw": " подпись "},
         "_links": {"author": {"href": "/api/v3/users/2", "title": "Пётр Тестов"},
                    "downloadLocation": {"href": f"/api/v3/attachments/{id}/content"}}}
    a.update(kw)
    return a


class NormalizeMeetingTest(unittest.TestCase):
    def test_fields(self):
        m = normalize_meeting(MEETING, 99, BASE)
        self.assertEqual(m["id"], 843)
        self.assertEqual(m["title"], "Собрание отдела Тест")
        self.assertEqual(m["start"], "2026-12-19T16:00:00.000Z")
        self.assertEqual(m["end"], "2026-12-19T17:00:00.000Z")
        self.assertEqual(m["hours"], 1.0)
        self.assertIsInstance(m["hours"], float)
        self.assertEqual(m["location"], "Лаба + телемост")
        self.assertEqual(m["author"], "Иван Тестов")
        self.assertEqual(m["url"], f"{BASE}/projects/99/meetings/843")

    def test_base_url_trailing_slash(self):
        self.assertEqual(normalize_meeting(MEETING, 99, BASE + "/")["url"], f"{BASE}/projects/99/meetings/843")

    def test_empty_location(self):
        for loc in (None, ""):
            m = dict(MEETING, location=loc)
            self.assertEqual(normalize_meeting(m, 99, BASE)["location"], "")
        m = dict(MEETING)
        del m["location"]
        self.assertEqual(normalize_meeting(m, 99, BASE)["location"], "")

    def test_fractional_and_missing_duration(self):
        self.assertEqual(normalize_meeting(dict(MEETING, duration=1.5), 99, BASE)["hours"], 1.5)
        self.assertIsNone(normalize_meeting(dict(MEETING, duration=None), 99, BASE)["hours"])

    def test_missing_links_and_title(self):
        m = normalize_meeting({"id": 1, "startTime": "2026-12-19T16:00:00.000Z"}, 99, BASE)
        self.assertEqual(m["title"], "")
        self.assertEqual(m["author"], "")
        self.assertIsNone(m["end"])


class NormalizeAttachmentTest(unittest.TestCase):
    def test_image_types(self):
        for ctype in IMAGE_TYPES:
            self.assertTrue(normalize_attachment(attachment(ctype=ctype), BASE)["image"], ctype)

    def test_not_images(self):
        for ctype in ("image/svg+xml", "text/html", "application/pdf", "", None):
            self.assertFalse(normalize_attachment(attachment(ctype=ctype), BASE)["image"], ctype)

    def test_type_case_insensitive(self):
        self.assertTrue(normalize_attachment(attachment(ctype="IMAGE/PNG"), BASE)["image"])

    def test_fields(self):
        a = normalize_attachment(attachment(), BASE)
        self.assertEqual(a["id"], 7)
        self.assertEqual(a["name"], "схема.png")
        self.assertEqual(a["size"], 1234)
        self.assertEqual(a["type"], "image/png")
        self.assertEqual(a["author"], "Пётр Тестов")
        self.assertEqual(a["description"], "подпись")

    def test_relative_url_gets_base(self):
        self.assertEqual(normalize_attachment(attachment(), BASE)["url"], f"{BASE}/api/v3/attachments/7/content")
        self.assertEqual(normalize_attachment(attachment(), BASE + "/")["url"], f"{BASE}/api/v3/attachments/7/content")

    def test_absolute_url_kept(self):
        a = attachment()
        a["_links"]["downloadLocation"]["href"] = "https://files.example.test/x?sig=1"
        self.assertEqual(normalize_attachment(a, BASE)["url"], "https://files.example.test/x?sig=1")

    def test_missing_download_link_falls_back(self):
        a = attachment(id=9)
        del a["_links"]["downloadLocation"]
        self.assertEqual(normalize_attachment(a, BASE)["url"], f"{BASE}/api/v3/attachments/9/content")

    def test_missing_optional_fields(self):
        a = normalize_attachment({"id": 3, "contentType": "application/pdf"}, BASE)
        self.assertEqual(a["name"], "файл 3")
        self.assertEqual(a["size"], 0)
        self.assertEqual(a["description"], "")
        self.assertEqual(a["author"], "")
        self.assertFalse(a["image"])


class SplitMeetingsTest(unittest.TestCase):
    NOW = "2026-12-20T12:00:00.000Z"

    def mk(self, id, start, end):
        return {"id": id, "start": start, "end": end}

    def test_order_and_split(self):
        items = [
            self.mk(1, "2026-12-10T10:00:00.000Z", "2026-12-10T11:00:00.000Z"),
            self.mk(2, "2026-12-30T10:00:00.000Z", "2026-12-30T11:00:00.000Z"),
            self.mk(3, "2026-12-15T10:00:00.000Z", "2026-12-15T11:00:00.000Z"),
            self.mk(4, "2026-12-22T10:00:00.000Z", "2026-12-22T11:00:00.000Z"),
        ]
        up, past = split_meetings(items, self.NOW)
        self.assertEqual([m["id"] for m in up], [4, 2])      # по возрастанию
        self.assertEqual([m["id"] for m in past], [3, 1])    # по убыванию

    def test_running_now_is_upcoming(self):
        now_meeting = self.mk(5, "2026-12-20T11:00:00.000Z", "2026-12-20T13:00:00.000Z")
        old = self.mk(6, "2026-12-01T10:00:00.000Z", "2026-12-01T11:00:00.000Z")
        up, past = split_meetings([old, now_meeting], self.NOW)
        self.assertEqual([m["id"] for m in up], [5])
        self.assertEqual([m["id"] for m in past], [6])

    def test_no_end_uses_start(self):
        up, past = split_meetings([self.mk(7, "2026-12-25T10:00:00.000Z", None),
                                   self.mk(8, "2026-12-01T10:00:00.000Z", None)], self.NOW)
        self.assertEqual([m["id"] for m in up], [7])
        self.assertEqual([m["id"] for m in past], [8])

    def test_empty(self):
        self.assertEqual(split_meetings([], self.NOW), ([], []))


class AttachmentContentTest(unittest.TestCase):
    def setUp(self):
        self.client = OpenProjectClient("http://127.0.0.1:1", "secret")

    def content(self, got):
        with mock.patch.object(self.client, "_fetch", return_value=got) as f:
            res = self.client.attachment_content(5)
        return res, f

    def test_octet_stream_jpeg_sniffed(self):
        res, f = self.content(("application/octet-stream", JPG))
        self.assertEqual(res, ("image/jpeg", JPG))
        self.assertEqual(f.call_args.args[0], "/api/v3/attachments/5/content")

    def test_empty_type_png_sniffed(self):
        self.assertEqual(self.content(("", PNG))[0], ("image/png", PNG))

    def test_octet_stream_unknown_stays(self):
        self.assertEqual(self.content(("application/octet-stream", b"%PDF-1.4"))[0],
                         ("application/octet-stream", b"%PDF-1.4"))

    def test_declared_type_kept(self):
        self.assertEqual(self.content(("application/pdf", b"%PDF-1.4"))[0], ("application/pdf", b"%PDF-1.4"))
        self.assertEqual(self.content(("image/png", PNG))[0], ("image/png", PNG))

    def test_not_found(self):
        self.assertIsNone(self.content(None)[0])


if __name__ == "__main__":
    unittest.main()
