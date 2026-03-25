# Security Policy

## Supported Versions

This project is in active development. Security fixes are applied to the latest default branch.

## Reporting a Vulnerability

Please do not open public GitHub issues for security vulnerabilities.

Instead, report privately with:

- A clear description of the issue
- Reproduction steps or proof of concept
- Potential impact

If no private security contact is configured yet, open a minimal public issue titled `Security contact request` without sensitive details, and maintainers will follow up privately.

## Handling Secrets

- Never commit API keys, access tokens, or private CRM endpoints.
- Keep local keys in ignored files (for example `utils/apollo-config.local.js`) or extension settings.
