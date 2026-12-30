"""Decide which jobs are student jobs and which categories they belong to."""
import re


def _has(text, phrases):
    return any(re.search(rf"(?<!\w){re.escape(p)}(?!\w)", text, re.I) for p in phrases)


def is_staff_job(title, config):
    """Catch staff roles like 'Director, Student Legal Services'."""
    return (_has(title, config["staff_title_words"])
            and not _has(title, config["student_title_markers"]))


def categorize(title, description, config):
    """Return matching category names, title matches first."""
    description = " ".join(description.split())
    in_title, in_description = [], []
    for name, rule in config["categories"].items():
        if _has(title, rule["title"]):
            in_title.append(name)
        elif _has(description, rule["description"]):
            in_description.append(name)
    return in_title + in_description
