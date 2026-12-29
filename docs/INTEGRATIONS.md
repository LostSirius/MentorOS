# Third-party integrations

This page describes operational integrations. For the complete classification
of adopted upstream sources, see [`REFERENCES.md`](REFERENCES.md). License terms and
required attribution are recorded in
[`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

## Supervisor-Skills (HKUSTDial)

- Upstream: [HKUSTDial/Supervisor-Skills](https://github.com/HKUSTDial/Supervisor-Skills)
- Live procedures: `src/backend/plugins/phd-research/skills/`
- Chat and canvas actions use the [FastAPI catalog](../src/backend/research_catalog.py). Seven research modules use [task-specific sections](../src/frontend/lib/server/research-procedures.ts) bundled on the server. Rebuild the frontend after editing the Markdown sources.
- The [research task map](../src/frontend/lib/research-workflow.ts) covers 13 operations. The overview derives its findings from current records without a model call.
- Do not surface skill names in the product UI
- License map: `src/backend/plugins/phd-research/skills/ATTRIBUTION.md`

## LLM-scientific-feedback (Liang et al., arXiv:2310.01783)

- Upstream: [Weixin-Liang/LLM-scientific-feedback](https://github.com/Weixin-Liang/LLM-scientific-feedback)
- Review-outline methodology: `scientific-feedback` skill + `src/frontend/lib/scientific-feedback.ts`
- API: `POST /api/scientific-feedback` (text-based; no ScienceBeam PDF dependency on Windows)
- Drafting canvas "Peer-review draft" and selection "Ask Supervisor" use this pipeline

## Research-method references

The [research methods guide](research-methods.md) links each stage to papers,
engineering articles and implementation limits. The [example study](research-checks.md)
uses synthetic observations and fixed model responses.

The following projects inform the distill specifications but are not runtime
integrations: nature-skills, AI-Research-SKILLs, Auto-Empirical-Research-Skills,
AI-Scientist, and academic-research-skills. Their exact absorption boundaries
are documented in `docs/distill/sources/`.

## Attribution requirement

Preserve the repository and component notices when redistributing MentorOS.
When publishing research that materially relies on an upstream procedure, cite
the original paper or repository.
