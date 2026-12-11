# Documentation

Documentation site, served by [Bark](https://github.com/hawkinslabdev/bark). Pages are Markdown files in `docs/`. Site configuration is defined in `docs/config.json`.

## Running locally

```bash
docker compose up -d
```

The site is available at `http://localhost:5993`.

## Layout

| Path | Purpose |
|---|---|
| `docs/config.json` | Site configuration: navigation, sidebar, version label, branding, edit links |
| `docs/guide/` | Guide pages. `docs/index.md` redirects to the guide. |
| `wwwroot/` | Logo, favicon, `theme/theme.json` and `theme/custom.css` |

`.github/workflows/documentation-pages.yml` publishes the site to GitHub Pages on push to `main`.

## Writing

Pages follow the copywriting rules in `CLAUDE.md` and the writing-style guide:

- Headings name a task or a topic: "Add a vehicle", "Due and overdue".
- Instructions use the second person: "Select **Log service**."
- Facts state what a feature is or does: "Costs entered with a service are included automatically."
- Examples use real values: "an oil change every 6,000 km or 12 months".
- UI labels match the English locale file exactly.
- No metaphors, narration, rhetorical questions, em dashes, or the banned verbs from the style guide (keeps, lists, holds, covers, handles, carries).
