"""Send phone pushes through ntfy."""
import json
import os
import urllib.request


def send(title, message, link=None):
    """Send one push. Raises OSError if ntfy does not accept it."""
    body = {"topic": os.environ["NTFY_TOPIC"], "title": title, "message": message}
    if link:
        body["click"] = link
    req = urllib.request.Request(
        os.environ.get("NTFY_SERVER") or "https://ntfy.sh",
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        resp.read()
