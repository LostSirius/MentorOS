# Changelog

All notable changes to MentorOS are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Unreleased

### Added

- Rebuild the index of selected attachments in the chat panel. Use the keyboard and `#` to attach a stored file again.
- A Windows startup check (`.\scripts\dev.ps1 -CheckOnly`) and a single-terminal development launcher that prefers the project's virtual environment.
- A local guide and a sample preview in Settings → Backup. Restoring creates a separate copy only after confirmation.
- Local module search with `Ctrl + K` or `⌘ K`, searchable archives and conversation history, and direct links to each module's results.
- [Browser checks for the workbench](../src/frontend/__tests__/playwright-test/tests/interface.spec.ts), including draft continuity, individual image edits and microphone cleanup with simulated events.
- [Research methods and sources](research-methods.md) for the eight modules and an [importable synthetic study](research-checks.md#demo) that can be inspected without a model key.
- A production browser check covering a cited manuscript, table-driven charts, revision, backup recovery, keyboard navigation and responsive layouts.

### Changed

- The workbench has separate research, split and chat views. Switching languages keeps the current editor mounted. The assistant offers editable questions for the selected module without reading the draft.
- Desktop companions start in the toolbar unless a position was saved. Their profiles include six skin previews and return keyboard focus on close. Image annotations require an explicit save, and voice capture starts only after pressing the recording control.
- Idea and review scores show the scale on each axis. Missing scores stay unscored. Short, single-series bar charts label the original values, and legends remain readable in dark mode.
- Research archives retain input drafts, source bindings and author decisions. Changing the data or manuscript can invalidate earlier conclusions, charts and reviews.
- Figure previews use the supplied table. The overview checks the current materials locally. Missing scores remain unscored.
- Research tasks share model routing and response handling. The FastAPI service uses `claude-sonnet-4-6` when no Anthropic model is configured. Development and CI use Node.js 22.

### Fixed

- Model choices refresh when credentials change. Chat and research requests use the same compatible service and deployment settings. Interrupted and length-limited replies leave the question available for retry.
- Switching between text and vision models preserves pending images. Reopening a conversation restores the selected model, sources and attachments. Removing an attachment keeps its original file and previous citations.
- Language routes preserve the browser origin. The installed workbench no longer caches model configuration or deleted files as application assets.
- The local research API keeps its own port and service credentials separate from frontend defaults. The development servers bind to loopback by default.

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
