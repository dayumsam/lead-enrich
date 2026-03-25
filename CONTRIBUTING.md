# Contributing

Thanks for your interest in improving this project.

## Development Setup

1. Fork and clone the repository.
2. Load the extension in Chrome using **Load unpacked**.
3. Configure your own Twenty instance and API key in settings.
4. Test against LinkedIn profile pages.

## Contribution Workflow

1. Create a focused branch per change.
2. Keep pull requests small and explain user-facing behavior changes.
3. Include manual test steps in the PR description.
4. Update docs when behavior, setup, or permissions change.

## Coding Guidelines

- Keep imports at the top of files.
- Favor small, focused functions and clear naming.
- Preserve current browser compatibility (Manifest V3 + plain JavaScript).
- Do not commit secrets or private endpoints.

## Testing Expectations

Run the automated suite before opening a PR:

```bash
npm test
```

For behavior changes, add or update tests in `tests/` and include manual validation notes for LinkedIn/Twenty flows:

- What scenario was tested
- Which pages were used (LinkedIn profile/company pages)
- Expected and observed result

## Reporting Issues

Open a GitHub issue with reproduction steps, expected behavior, and screenshots when possible.
