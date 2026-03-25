# Twenty CRM LinkedIn Importer

Chrome extension that helps sales teams import LinkedIn profiles into [Twenty CRM](https://twenty.com), enrich contact data with Apollo.io, and quickly review CRM status from a side panel.

## Features

- Detects LinkedIn person and company pages in real time.
- Shows whether a person already exists in your Twenty workspace.
- Imports new contacts into Twenty (with optional Apollo enrichment).
- Displays current CRM context (tasks, latest note, pipeline status).
- Supports "smart update" so you can selectively sync changed fields.

## Requirements

- Google Chrome (or Chromium browser with MV3 extension support)
- A running Twenty instance URL (self-hosted or cloud)
- A Twenty API key
- (Optional) Apollo API key for enrichment

## Quick Start

1. Clone this repository.
2. Open `chrome://extensions`.
3. Enable **Developer mode**.
4. Click **Load unpacked** and select this project directory.
5. Open the extension settings and provide:
   - `CRM URL` (for example, `https://your-twenty-instance.example`)
   - `Twenty API key`
   - Optional `Apollo API key`
6. When prompted, allow host permission for your CRM domain.
7. Open a LinkedIn profile and click the extension icon to open the side panel.

## Local Development

This project is intentionally lightweight and currently uses plain JavaScript with no build step.

- Edit source files directly.
- Reload the extension from `chrome://extensions` after changes.
- Refresh any LinkedIn tab you are testing.
- Run automated tests with `npm test`.

### File Layout

- `manifest.json`: extension permissions and entry points
- `background/service-worker.js`: messaging, side panel lifecycle, import/update orchestration
- `content/`: LinkedIn page scraping and profile event bridge
- `sidebar/`: side panel UI and interaction logic
- `popup/`: settings/options page
- `utils/twenty-api.js`: Twenty GraphQL/REST helpers
- `utils/apollo-api.js`: Apollo enrichment helper

## Security and Privacy Notes

- API keys are stored in `chrome.storage.sync` for extension functionality.
- Apollo local key fallback can be set in `utils/apollo-config.local.js` (ignored by git).
- The extension only runs on LinkedIn pages, Apollo API, and user-approved CRM host permissions.

See `SECURITY.md` for responsible disclosure guidance.

## Contributing

Contributions are welcome. Please read:

- `CONTRIBUTING.md`
- `CODE_OF_CONDUCT.md`

## License

MIT - see `LICENSE`.
