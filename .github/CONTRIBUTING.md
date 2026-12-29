<p align="center">
  <img src="../src/frontend/public/logo-mark.png" width="72" alt="MentorOS" />
</p>

# Contributing to MentorOS

Thank you for helping improve MentorOS. This repository follows a **research-workbench** layout: Next.js frontend + FastAPI skill backend. Please read this file before opening a pull request.

## Ground rules

- Human-in-the-loop: do not add unattended auto-publish / auto-submit flows.
- Evidence discipline: never invent citations, numbers, or paper metadata from model memory.
- Silent skills: do **not** expose skill names or a skill marketplace in the product UI.
- Locale: user-facing UI and generated narrative must support `en` and `zh`.
- Module work: follow [`docs/distill/README.md`](../docs/distill/README.md) and the matching `docs/distill/modules/<module>.md`.

## Development setup

Use Node.js 22 from [`.nvmrc`](../.nvmrc) and Python 3.11. Live generation requires a configured model provider or Ollama.
Run the following from the repository root to check the integration without a model.

```bash
python -m pip install -r src/backend/requirements.txt
npm ci --prefix src/frontend
python scripts/check_agent.py
```

The check starts FastAPI on a temporary loopback port and runs the actual frontend
resolver against the bundled procedures. It exercises chat detection, canvas
composition and multilingual fallback, then stops the server.

```bash
# backend
cd src/backend
python main.py          # http://127.0.0.1:8000

# frontend (second terminal)
cd src/frontend
cp .env.local.example .env.local
npm run dev             # http://localhost:3000
```

On Windows you can also run `.\scripts\dev.ps1` from the repository root.

Do **not** commit `.env.local`, `node_modules/`, `.next/`, `_vendor/`, or zip archives.

## Branch and commit style

- Branch from `main`: `feat/<topic>`, `fix/<topic>`, `docs/<topic>`.
- Commits: imperative, present tense (`add review manuscript upload`, not `added`).
- Keep PRs focused. Do not mix rebrands, refactors, and feature work.

## Pull requests

1. Describe **why**, not only what.
2. Note which research module(s) you touched.
3. If you change a module, update the matching distill spec / injectable when behavior changes.
4. Run what you can locally:
   - In `src/frontend`, run `npm run type-check`, `npm run type-check:tests` and `npm test`. For workspace changes, follow the [browser checks](../docs/research-checks.md#browser).
   - Backend: `python -m compileall -q .` and `python -m unittest discover -s tests` in `src/backend`
5. Fill in the PR template.

## Directory map

| Path | Role |
| --- | --- |
| `src/frontend/` | MentorOS Next.js app (runtime) |
| `src/backend/` | Supervisor-Skills FastAPI (runtime) |
| `docs/distill/` | Canonical module specs (source of truth) |
| `docs/REFERENCES.md` | Upstream relationship and provenance classification |
| `docs/THIRD_PARTY_NOTICES.md` | Third-party license boundaries and notices |
| `assets/desktop-pet/` | Desktop-pet design source (not imported at runtime) |
| `src/frontend/public/pets/qpack/` | Shipped pet SVGs |
| `_vendor/` | Optional local clones — gitignored |

## License

By contributing original MentorOS work, you agree that your contributions are licensed under the
[PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0).
**Commercial use is not permitted.** Do not remove or relicense third-party
notices when modifying derived components. See [`LICENSE`](../LICENSE) and
[`docs/THIRD_PARTY_NOTICES.md`](../docs/THIRD_PARTY_NOTICES.md).
