"""Read Purdue's public careers sitemap and job pages."""
import re
import time
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime
from html.parser import HTMLParser
from urllib.parse import unquote

SITEMAP_URL = "https://careers.purdue.edu/sitemap.xml"
USER_AGENT = "student-job-checker/1.0"
NS = {"s": "http://www.google.com/schemas/sitemap/0.9"}


def fetch(url, tries=3):
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=30) as resp:
                return resp.read().decode("utf-8", "replace")
        except OSError as err:
            # A 4xx answer will not change on retry.
            if 400 <= getattr(err, "code", 0) < 500 or attempt == tries - 1:
                raise
            time.sleep(2 ** attempt)


def parse_sitemap(xml):
    """Return [{id, url, lastmod}] for every job in the sitemap."""
    jobs = []
    for node in ET.fromstring(xml.encode("utf-8")).findall("s:url", NS):
        url = (node.findtext("s:loc", "", NS) or "").strip()
        match = re.search(r"/job/.+/(\d+)/?$", url)
        # Links are shown on the page and in alerts, so accept only Purdue's own.
        if match and url.startswith("https://careers.purdue.edu/"):
            jobs.append({"id": match[1], "url": url,
                         "lastmod": node.findtext("s:lastmod", "", NS)})
    return jobs


def is_candidate(url, config):
    """True if the URL looks like a student job in one of the wanted cities."""
    slug = unquote(url.split("/job/", 1)[1]).lower().replace("-", " ")
    return (any(slug.startswith(city.lower()) for city in config["cities"])
            and any(word in slug for word in config["student_words"]))


class _Text(HTMLParser):
    BLOCKS = {"p", "div", "li", "br", "ul", "ol", "h1", "h2", "h3", "h4", "tr"}

    def __init__(self):
        super().__init__()
        self.parts = []
        self.skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"):
            self.skip += 1
        elif tag in self.BLOCKS:
            self.parts.append("\n- " if tag == "li" else "\n")

    def handle_endtag(self, tag):
        if tag in ("script", "style"):
            self.skip = max(0, self.skip - 1)
        elif tag in self.BLOCKS:
            self.parts.append("\n")

    def handle_data(self, data):
        if not self.skip:
            self.parts.append(re.sub(r"\s+", " ", data))


def to_text(markup):
    parser = _Text()
    parser.feed(markup)
    parser.close()
    lines = (re.sub(r"\s+", " ", line).strip() for line in "".join(parser.parts).split("\n"))
    text = "\n".join(line for line in lines if line and line != "-")
    return re.sub(r"(?m)^-\n", "- ", text)


def parse_job(page):
    """Return the job's fields, or None if the posting is closed."""
    fields = {}
    for block in page.split('<div class="joblayouttoken ')[1:]:
        block = block.split('<div class="applylink', 1)[0]
        match = re.search(r'joblayouttoken-label"[^>]*>(.*?)</span>\s*(<span.*)', block, re.S)
        if match:
            name, value = to_text(match[1]).rstrip(": "), match[2]
            # Descriptions can hold nested spans. Other values end at the first one,
            # which matters for the last field because the page footer follows it.
            if name != "Job Description":
                value = value.split("</span>", 1)[0]
            fields[name] = to_text(value)
    if not fields.get("Job Title"):
        return None
    posted = fields.get("Posting Start Date", "")
    try:
        posted = datetime.strptime(posted, "%m/%d/%y").date().isoformat()
    except ValueError:
        posted = ""
    return {"title": fields["Job Title"], "req_id": fields.get("Req Id", ""),
            "city": fields.get("City", ""), "posted": posted,
            "description": fields.get("Job Description", "")}
