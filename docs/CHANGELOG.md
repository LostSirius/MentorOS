# Changelog

All notable changes to MentorOS are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Unreleased

### Added

- [Research methods and sources](research-methods.md) for the eight modules and an [importable synthetic study](research-checks.md#demo) that can be inspected without a model key.
- A production browser check covering a cited manuscript, table-driven charts, revision, backup recovery, keyboard navigation and responsive layouts.

### Changed

- Research archives retain input drafts, source bindings and author decisions. Changing the data or manuscript can invalidate earlier conclusions, charts and reviews.
- Figure previews use the supplied table. The overview checks the current materials locally. Missing scores remain unscored.
- Research tasks share model routing and response handling. The FastAPI service uses `claude-sonnet-4-6` when no Anthropic model is configured. Development and CI use Node.js 22.

## [2.0.0] - 2026-09-01

### Added

- GitHub-standard repository packaging (`LICENSE`, `CONTRIBUTING.md`, `SECURITY.md`, issue/PR templates, CI).
- English asset layout: `assets/desktop-pet/`.
- Review module: local manuscript upload (PDF/DOCX/MD/TXT) without auto-rewriting the writing session.
- Reference classification, third-party notices, and per-skill attribution.

### Changed

- Documentation filenames under `docs/` use English kebab-case; Chinese content is kept (`.zh.md`).
- License is **PolyForm Noncommercial 1.0.0** (no commercial use). MIT is withdrawn.
- PolyForm now explicitly covers original MentorOS contributions only;
  third-party and adapted components retain their upstream licenses.
- Root `.gitignore` now excludes `node_modules`, `.next`, `_vendor`, `release/`, archives, and presentation/reporting files.

### Removed

- Local dump archives (`MentorOS.zip`, duplicate mascot zip, `release/` source snapshot) from the working tree.

[2.0.0]: https://github.com/LostSirius/MentorOS/releases/tag/v2.0.0
