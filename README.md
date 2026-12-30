# boilerHire

Checks Purdue's public careers site every 3 hours for West Lafayette student jobs, sends a phone alert when a new one matches, and publishes a page listing all of them.

Not affiliated with Purdue University.

## Setup

1. Install the [ntfy](https://ntfy.sh) app and subscribe to a long, random topic name. Anyone who knows the name can read your alerts, so keep it private.
2. In the GitHub repo, go to Settings > Secrets and variables > Actions and add the topic as `NTFY_TOPIC`.
3. In Settings > Pages, set the source to **GitHub Actions**.
4. Run the **Check jobs** workflow from the Actions tab. The first run sends one summary alert and treats every current job as already seen.

## Choosing your alerts

Edit `config.json`. Each category has:

- `alert`: `true` sends a phone alert; `false` only labels jobs on the page.
- `title`: phrases to look for in the job title.
- `description`: phrases to look for in the description. Keep these specific to avoid false alerts.

Changes apply to jobs found from then on.

## Running it yourself

Needs Python 3.10 or newer and nothing else.

```
python -m unittest              # tests
python -m boilerhire --dry-run  # show what would alert; saves and sends nothing
```

To view the page locally, run `python -m http.server -d docs`. It needs `docs/jobs.json`, which the first real run creates.

## If a check fails

GitHub emails you, and the saved jobs stay as they were. If the error says listings fell sharply and that is real, run `python -m boilerhire --force` once with `NTFY_TOPIC` set, then commit `docs/jobs.json`.

Alerts depend on how often Purdue updates its sitemap. The page shows the date of its last update.
