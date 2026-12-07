# dkupratis-debug.github.io

Personal site for David (Dave) Kupratis, served by GitHub Pages at https://dkupratis-debug.github.io/.

- Plain HTML and CSS, plus a small script (`main.js`) for the theme toggle and scroll motion. No build step, no frameworks, no trackers.
- The theme follows the system preference until a visitor chooses light or dark. That choice is stored in `localStorage`.
- Motion is a short fade as sections enter the viewport, and it stays off under `prefers-reduced-motion`.
- SEO: title, meta description, canonical URL, Open Graph and Twitter tags, social preview image, JSON-LD `Person`, `robots.txt`, `sitemap.xml`, `404.html`, favicon, and web manifest.

## Edit

Edit `index.html`, `style.css`, or `main.js` in a pull request. Pages redeploys after the changes land on `main`.

Run `python .github/scripts/check_content_policy.py` from the repository root. It checks the Content Security Policy and `no-referrer` on the home and 404 pages. If you edit an inline script or style block, use the printed source list to update just that directive and run the check again.

After editing `main.js` or `style.css`, run the same check. It prints the expected versioned URL and SHA-384 integrity value for the changed file. Update its tag in both `index.html` and `404.html`. The browser uses the version to fetch the current file and verifies its bytes before using it.

Images under `assets/social/` are repository social previews for upload later. They are not linked from the page.

## License

MIT. See [LICENSE](LICENSE).
