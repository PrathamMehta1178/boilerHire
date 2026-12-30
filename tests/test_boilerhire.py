import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from boilerhire import __main__ as app
from boilerhire import match, scrape

CONFIG = json.loads((app.ROOT / "config.json").read_text(encoding="utf-8"))
BASE = "https://careers.purdue.edu/job/"
ATTENDANT = BASE + "West-Lafayette-Hub-Attendant-Student-Clerical-IN-47906/101/"
TUTOR = BASE + "West-Lafayette-Tutor-Student-Service-IN-47906/102/"
HELPDESK = BASE + "WEST-LAFAYETTE-Student-%281%29-IN-47906/103/"


def sitemap(*urls):
    rows = "".join(f"<url><loc>{u.replace('&', '&amp;')}</loc><lastmod>2026-12-26</lastmod></url>"
                   for u in urls)
    return ('<?xml version="1.0" encoding="UTF-8"?>'
            f'<urlset xmlns="http://www.google.com/schemas/sitemap/0.9">{rows}</urlset>')


def field(label, value):
    return ('<div class="joblayouttoken displayDTM "><div><span class="joblayouttoken-label" '
            f'role="heading">{label}:&nbsp;\n</span>\n\n<span class="rtl">{value}\n</span></div></div>')


def page(title, description="<p>Work.</p>"):
    return ("<html><div class='x'>" + field("Req Id", "38898") + field("Job Title", title)
            + field("City", "West Lafayette") + field("Job Description", description)
            + '<div class="applylink x">Apply now</div>' + field("Posting Start Date", "12/21/26")
            + "<footer><span>Footer text</span></footer></html>")


PAGES = {ATTENDANT: page("Hub Attendant - Student Clerical"),
         TUTOR: page("Tutor - Student Service"),
         HELPDESK: page("Student (1)", "<p>Staff the IT <b>help\n desk</b>.</p>")}


def fetcher(urls, pages=PAGES):
    def fetch(url):
        if url == scrape.SITEMAP_URL:
            return sitemap(*urls)
        if pages.get(url) is None:
            raise OSError("not found")
        return pages[url]
    return fetch


def collect(old, urls, pages=PAGES, **kw):
    with mock.patch("sys.stderr"):
        return app.collect(old, CONFIG, fetch=fetcher(urls, pages), pause=0, **kw)


def alerts(state):
    return {j["id"]: j["alert"] for j in state["jobs"]}


class ScrapeTests(unittest.TestCase):
    def test_sitemap_keeps_only_purdue_jobs(self):
        jobs = scrape.parse_sitemap(sitemap(
            BASE + "West-Lafayette-A-&-B-Student/7/", "https://careers.purdue.edu/go/x/9/",
            "https://evil.example/job/West-Lafayette-Student/8/"))
        self.assertEqual([j["id"] for j in jobs], ["7"])
        self.assertIn("A-&-B", jobs[0]["url"])

    def test_candidates(self):
        for url, expected in [(HELPDESK, True), (BASE + "West-Lafayette-Undergraduate-Artist/1/", True),
                              (BASE + "Hammond-Student-Clerical/1/", False),
                              (BASE + "West-Lafayette-Professor/1/", False)]:
            self.assertEqual(scrape.is_candidate(url, CONFIG), expected, url)

    def test_job_fields(self):
        job = scrape.parse_job(page("A &amp; B", "<p>One <span>two</span> three</p><ul><li>Four</li></ul>"))
        self.assertEqual(job, {"title": "A & B", "req_id": "38898", "city": "West Lafayette",
                               "posted": "2026-12-21", "description": "One two three\n- Four"})

    def test_closed_job(self):
        self.assertIsNone(scrape.parse_job("<html>Job Details</html>"))


class MatchTests(unittest.TestCase):
    def test_categories(self):
        for title, text, expected in [
                ("Parking Attendant", "", ["Attendant / monitor"]),
                ("Student (1)", "Work at the IT\nhelp desk", ["IT help desk"]),
                ("Student (4)", "Monitor compliance; use equipment", []),
                ("Ticket Office", "Act as building monitor",
                 ["Front desk / reception", "Attendant / monitor"])]:
            self.assertEqual(match.categorize(title, text, CONFIG), expected, title)

    def test_staff(self):
        for title, expected in [("Director, Student Legal Services", True),
                                ("Student Services Coordinator", True),
                                ("Summer Coordinator - Student Clerical", False),
                                ("PMU Building Manager - Student Service", False)]:
            self.assertEqual(match.is_staff_job(title, CONFIG), expected, title)


class FlowTests(unittest.TestCase):
    def test_first_run_is_quiet_then_new_matches_alert_once(self):
        first = collect(None, [ATTENDANT])
        self.assertEqual(alerts(first), {"101": "baseline"})
        send = mock.Mock()
        app.send_alerts(first, True, send)
        self.assertEqual(send.call_count, 1)

        second = collect(first, [ATTENDANT, TUTOR, HELPDESK])
        self.assertEqual(alerts(second), {"101": "baseline", "102": "none", "103": "pending"})
        send.reset_mock()
        app.send_alerts(second, False, send)
        send.assert_called_once_with("Student (1)", "IT help desk", HELPDESK)

        send.reset_mock()
        app.send_alerts(collect(second, [ATTENDANT, TUTOR, HELPDESK]), False, send)
        send.assert_not_called()

    def test_failed_push_is_retried(self):
        state = collect(collect(None, [TUTOR]), [TUTOR, ATTENDANT])
        with mock.patch("sys.stderr"):
            self.assertEqual(app.send_alerts(state, False, mock.Mock(side_effect=OSError)), 1)
        self.assertEqual(alerts(collect(state, [TUTOR, ATTENDANT]))["101"], "pending")

    def test_reappearing_job_does_not_alert_again(self):
        state = collect(collect(None, [TUTOR]), [TUTOR, ATTENDANT])
        app.send_alerts(state, False, mock.Mock())
        without = collect(state, [TUTOR])
        self.assertEqual(alerts(without), {"102": "baseline"})
        back = collect(without, [TUTOR, ATTENDANT])
        self.assertEqual(alerts(back)["101"], "sent")
        self.assertEqual(back["gone"], {})

    def test_unreadable_job_is_retried(self):
        base = collect(None, [TUTOR])
        broken = collect(base, [TUTOR, ATTENDANT], {**PAGES, ATTENDANT: None})
        self.assertNotIn("101", alerts(broken))
        self.assertEqual(alerts(collect(broken, [TUTOR, ATTENDANT]))["101"], "pending")

    def test_guards(self):
        with self.assertRaises(app.CheckError):
            collect(None, [])
        old = collect(None, [TUTOR])
        old["sitemap_count"] = 400
        with self.assertRaises(app.CheckError):
            collect(old, [TUTOR])
        self.assertEqual(len(collect(old, [TUTOR], force=True)["jobs"]), 1)
        many = [BASE + f"West-Lafayette-Student/{n}/" for n in range(200, 210)]
        with self.assertRaises(app.CheckError):
            collect(old, [TUTOR, *many], force=True)

    def test_failed_check_leaves_file_untouched(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "jobs.json"
            app.save(path, collect(None, [TUTOR]))
            before = path.read_bytes()
            with mock.patch.dict("os.environ", {"NTFY_TOPIC": "t"}), mock.patch("sys.stderr"), \
                    mock.patch.object(app, "collect", side_effect=OSError("down")):
                self.assertEqual(app.main(["--data", str(path)]), 1)
            self.assertEqual(path.read_bytes(), before)


if __name__ == "__main__":
    unittest.main()
