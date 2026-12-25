# Ultimate Day Planner

A small, dependency-free planner built with HTML, CSS, and JavaScript. See a month at a time, add timed events, and track due dates in task lists.

## Run locally

From this repository's root:

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Open [localhost:8000](http://localhost:8000/). There is no build step, sign-in, or backend. If GitHub Pages serves the repository root, it can publish these files directly.

## Try it

1. Select **Add Event** and enter a date, start/end time, and description. Events must start and end on the same day.
2. In **Tasks**, add a list, then a task with its due date. Incomplete tasks also appear on the calendar.
3. Use **Show Starred** to focus on starred items. On a narrow screen, scroll within the calendar to see all seven days.

The app stores data in this browser profile at this site's origin, not in an account. Reloading the same origin keeps saved items; using a different browser/URL or clearing site data does not. There is no sync, backup, import, or notification service. Use synthetic entries when trying a public demo.

## Smoke test

Install Playwright in a disposable Python environment, then run:

```sh
python -m playwright install chromium
python tests/smoke.py
```

The test uses a loopback server and a new browser context, creates only synthetic records, and checks month/year navigation, local dates, event time validation, reload persistence, task deletion, starred filtering, and narrow-screen layout. Set `PLANNER_TEST_CHROMIUM` to an existing Chromium executable if needed.

[MIT license](LICENSE)
