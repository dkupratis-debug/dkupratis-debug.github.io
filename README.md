# dkupratis-debug.github.io

Personal site for David (Dave) Kupratis, served by GitHub Pages at https://dkupratis-debug.github.io/.

- Plain HTML and CSS with browser JavaScript for the theme, motion, project finder and guided tour. No build step, no frameworks, no trackers.
- The theme follows the system preference until a visitor chooses light or dark. That choice is stored in `localStorage` when available; if storage is blocked, the choice lasts for the current page visit. [Theme recovery tests](test/theme.test.mjs) cover unavailable reads and writes.
- The homepage uses an original, Colorado-inspired model railroad illustration, a center-cab switcher drawing, and an animated steam train. Both SVGs have a still presentation for reduced motion. The Dispatch Board includes the railroad film and its playback controls. The film does not autoplay under `prefers-reduced-motion`.
- SEO: title, meta description, canonical URL, Open Graph and Twitter tags, social preview image, JSON-LD `Person`, `robots.txt`, `sitemap.xml`, `404.html`, favicon, and web manifest.

## Source-to-test evidence route

The homepage's **Reproduce → Protect → Verify** route follows the Flask JSON echo correction in [merged PR #118](https://github.com/dkupratis-debug/FlaskAppEnhanced/pull/118). Its three summaries and links to the original handler, corrected handler, and regression tests remain readable without JavaScript. The Durango-inspired ridgeline is decorative; it does not execute tests or report a live API result.

The four-second trace runs once when at least 55% of its illustration is visible, unless reduced motion or data saving is requested. **Pause route** keeps the visitor's choice across scrolling and document hiding; **Play route** resumes, and **Replay route** explicitly restarts a completed trace. Offscreen and hidden documents suspend playback. Enabling reduced motion stops the trace at its completed still view without removing the focused control; turning the preference off does not replay it. Data saving permits playback only after an explicit play request. There are no new animation dependencies, background requests, or persistent settings.

## Homepage investigations

Tests uses the saved Chromium test IDs. Outage uses the fictional five-minute checks in Signal Replay. Access compares the fictional grants in Recovery Review. Each example opens its full lab. The three selections and their results stay in memory until the page reloads. The test comparison has a static link when scripts are unavailable.

## Project walkthroughs

[Software engineering](https://dkupratis-debug.github.io/software-engineer/) · [QA automation](https://dkupratis-debug.github.io/qa-automation/) · [Support engineering](https://dkupratis-debug.github.io/support-engineer/) · [Defensive security](https://dkupratis-debug.github.io/cybersecurity/) · [About David Kupratis](https://dkupratis-debug.github.io/about-david-kupratis/)

Each walkthrough is a standalone HTML page with a stable URL, a worked example and links to the evidence. Include new guides on the homepage, in the sitemap and in the content policy check. Each journal article has its own 1200 × 630 preview image. Update the image and its description together when its example changes.

## Engineering blog

The [journal](https://dkupratis-debug.github.io/journal/) is static HTML and CSS. A reader can follow the project feed without a separate subscription. The article pages do not execute scripts. For a new article, copy a page to a new folder under `journal/`, change its title, description, canonical and social links, and link to the exact evidence. List it on the journal index and in `JOURNAL_PAGES` in the content policy check. Add the URL to `sitemap.xml` and `dave/feed.xml` with the canonical article URL as its permanent GUID. Keep older IDs intact and update the feed date. Run the tests and content policy check before merging.

The role finder accepts [software engineering](https://dkupratis-debug.github.io/#role-software), [QA automation](https://dkupratis-debug.github.io/#role-qa) and [support engineering](https://dkupratis-debug.github.io/#role-support) links. The copy button shares only the selected role.

## Follow and share

The [short profile page](https://dkupratis-debug.github.io/dave/) links to GitHub, LinkedIn and Feedly. Readers can copy the [RSS address](dave/feed.xml) or import the [OPML file](dave/david-kupratis.opml). Each lab links to GitHub and the project notes, and advertises the same RSS feed to readers. Following happens in the visitor’s chosen app. This site stores no subscriber list.

To publish a project update, prepend an item to `dave/feed.xml` with a portfolio link, a stable GUID from the merged pull request, the UTC publication date and a plain text description. Update `lastBuildDate` and run the tests below. The homepage links directly to GitHub. The profile page shows all valid project notes, newest first, and only accepts links to this portfolio over HTTPS. The fallback demo links also work with JavaScript off.

## Homepage tour

Select a stop on the railway or choose **Play tour**. The left and right arrow keys move between stops when a stop has focus. Press Escape to pause. **Copy link** shares the current example and step, omitting query parameters.

- [Ticket triage](https://dkupratis-debug.github.io/#tour-triage/1) illustrates an agent correction with a fictional invoice question. The walkthrough is local and creates no tickets.
- [Outage replay](https://dkupratis-debug.github.io/#tour-outage/2) shows why an incident can start five minutes before detection. It reuses the simulated checks from Signal Replay.
- [Test coverage](https://dkupratis-debug.github.io/#tour-coverage/1) compares the recorded test IDs from CI Coverage Diff to identify three missing checkout checks.

The scenery has its own pause button and respects reduced motion. Press `/` or `Ctrl/Cmd + K` to search by keyword and category, then use the arrow keys to navigate the results.

## Dispatch Board

The [guided invoice export walkthrough](labs/incident-timeline/?scenario=invoice-export) links a fictional timeout and successful retry to a review of staging evidence for the proposed patch. The release decision stays blocked until the required checks have passing results and evidence. All five labs run locally in the browser.

- [Recovery Review](labs/recovery-review/) compares three original files with a restored copy, then three approved grants with a current export. Try a correction and undo it. This browser simulation uses readable sample values. [Restore Drill](https://github.com/dkupratis-debug/restore-drill) hashes actual files, and [Access Review Diff](https://github.com/dkupratis-debug/access-review-diff) compares grants by principal, scope and role. The recovery tests check the initial differences against both original JSON reports.

- [Signal Replay](labs/signal-replay/) simulates a five-stop outage or a monitoring gap. Change the failure threshold and inspect the incident timeline, last result and check age. These are fictional events.
- [CI Coverage Diff](labs/ci-coverage/) compares two test lists from [recorded Chromium runs](https://github.com/dkupratis-debug/ci-regression-report/blob/bef981d3384a412dc64123065d3b153e62292c5d/examples/playwright/README.md). It can also compare two pasted lists of test IDs and export a plain text report. The simulated run illustrates how restoring checkout tests would affect coverage.
- [Incident Log Explorer](labs/incident-timeline/) orders pasted logs by UTC timestamp, with severity and source filters, skipped-line feedback, and Markdown export.
- [Release Readiness](labs/release-readiness/) evaluates a fictional QA checklist. A required gate only clears when it has a passing result and recorded evidence. Export the verdict and supporting evidence as Markdown.

Each lab has sample data and runs entirely in the browser without a backend. To try the site from a checkout, run `python -m http.server 8000` from the repository root and open `http://localhost:8000/#labs` in a browser. Run the project regression tests with `node --test test/*.test.mjs` (Node.js 22 or later).

The [webhook playground](playground/) is a separate static page. It signs and verifies fictional payloads with HMAC-SHA256, checks a replay window, and rebuilds a seeded backoff schedule in the browser. It is not a hosted receiver.

## JUnit report walkthrough

The additive example at `/qa-automation/#junit-triage` uses fictional JUnit XML to distinguish assertion failures, test errors, and skipped checks. Native disclosures work without JavaScript; the small reveal and ridge-line transitions run only when reduced motion is not requested. The homepage links to the example without replacing any existing lab or artwork.

`qa-automation/junit-sample.xml` is the downloadable sample: six test cases, with two passed, two failed, one errored, and one skipped. Its generated Markdown and JSON summaries sit alongside it and are linked in the handoff. A fresh CLI run verified those totals and both problem groups. Regenerate the summaries when the sample changes. The section links to the public [JUnit Triage repository](https://github.com/dkupratis-debug/junit-triage), whose source and README were checked after publication. The sample remains explicitly fictional.

## Workshop Booking walkthrough

The additive example at `/software-engineer/#workshop-booking` explains the published local demo's transaction, retry and cancellation contract. Its 201/409/one-reservation panel is explicitly illustrative, not a live result. Native disclosures work without JavaScript. The short ridge trace and disclosure reveal run only when reduced motion is not requested. Source links are pinned to the published demo commit; local proposed test improvements are not claimed as released evidence.

## Edit

Edit `index.html`, `style.css`, `main.js`, or `tour.mjs` in a pull request. Pages redeploys after the changes land on `main`.

Run `python .github/scripts/check_content_policy.py` from the repository root. It checks every HTML page for the Content Security Policy and `no-referrer`, including the follow page. It also checks local resources, responsive images and the versioned tour import. Run `python -B -m unittest discover -s .github/scripts` to exercise the policy with deliberately invalid examples. If you edit a homepage inline script or style block, use the printed source list to update just that directive and run the check again.

Keep `main.js` in LF format, as required by `.gitattributes`; the content policy check rejects carriage returns before calculating integrity metadata. This avoids producing a hash for Windows line endings that Git would later normalize. Preserve the existing binary treatment of `style.css`.

After editing `main.js` or `style.css`, run the same check. It prints the expected versioned URL and SHA-384 integrity value for the changed file. Update its tag in both `index.html` and `404.html`. The browser uses the version to fetch the current file and verifies its bytes before using it.

Images under `assets/social/` are repository social previews for upload later. They are not linked from the page.

## License

MIT. See [LICENSE](LICENSE).
