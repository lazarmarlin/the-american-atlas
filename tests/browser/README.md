# Browser tests

End-to-end tests that drive the app in headless Chromium (Playwright) against the dev server, with
stand-ins for Claude, Grok, the weather and R2, so they need no keys and spend nothing.

```bash
npx playwright install chromium   # once
bash tests/browser/start.sh       # stand-ins + dev server on :8080
node tests/browser/run.mjs        # the core set (what every pull request runs)
node tests/browser/run.mjs --all  # every *-test.mjs (slow: an hour or more)
node tests/browser/run.mjs squatch-market-test kit-life-test   # just these
```

Each test is one file that prints `PASS`/`FAIL` lines and ends with `ALL PASS` or `N FAILED`.
Screenshots and logs go in `tests/browser/.run/` (not committed). `CHROME_PATH` points at a
particular Chromium if Playwright's own isn't installed.

The core list lives in `run.mjs`. The rest were written as features landed; some depend on the
day of the week or on outside services and may need a touch-up before they pass again.
