"""Public metadata and deterministic intent hints for the local procedures."""

# Map skill trigger names -> directory names (longer / more specific first via sort in detect)
SKILL_MAP = {
    "scientific-feedback": "scientific-feedback",
    "scientific feedback": "scientific-feedback",
    "peer review": "scientific-feedback",
    "review outline": "scientific-feedback",
    "manuscript feedback": "scientific-feedback",
    "paper feedback": "scientific-feedback",
    "idea-evaluator": "idea-evaluator",
    "evaluate idea": "idea-evaluator",
    "novelty check": "idea-evaluator",
    "vibe-research": "vibe-research-workflow",
    "vibe research": "vibe-research-workflow",
    "vibe coding": "vibe-research-workflow",
    "intro-drafter": "intro-drafter",
    "draft introduction": "intro-drafter",
    "deep-research": "deep-research",
    "deep research": "deep-research",
    "literature-review": "literature-review",
    "literature review": "literature-review",
    "文献综述": "literature-review",
    "综述": "literature-review",
    "related work": "literature-review",
    "survey paper": "deep-research",
    "paper survey": "deep-research",
    "tech-paper": "tech-paper-template",
    "tech paper": "tech-paper-template",
    "benchmark-paper": "benchmark-paper-template",
    "benchmark paper": "benchmark-paper-template",
    "figure-designer": "figure-designer",
    "design figure": "figure-designer",
    "drawio": "drawio-reconstruction",
    "draw.io": "drawio-reconstruction",
    "paper-polish": "paper-polish",
    "paper polish": "paper-polish",
    "polish writing": "paper-polish",
    "improve tone": "paper-polish",
    "paper-writer": "paper-writer",
    "paper writer": "paper-writer",
    "write section": "paper-writer",
    "draft paper": "paper-writer",
    "pre-submission": "pre-submission-reviewer",
    "pre submission": "pre-submission-reviewer",
    "review paper": "pre-submission-reviewer",
    "brainstorm": "brainstorm",
    "brainstorming": "brainstorm",
    "文献调研": "literature-review",
    "相关工作": "literature-review",
    "研究综述": "literature-review",
    "文献检索": "literature-review",
    "找文献": "literature-review",
    "头脑风暴": "brainstorm",
    "研究选题": "idea-evaluator",
    "评估选题": "idea-evaluator",
    "选题评估": "idea-evaluator",
    "设计实验": "benchmark-paper-template",
    "实验设计": "benchmark-paper-template",
    "实验方案": "benchmark-paper-template",
    "实验配方": "benchmark-paper-template",
    "experiment design": "benchmark-paper-template",
    "design an experiment": "benchmark-paper-template",
    "撰写": "paper-writer",
    "论文初稿": "paper-writer",
    "起草引言": "intro-drafter",
    "图表设计": "figure-designer",
    "绘制图表": "figure-designer",
    "设计图表": "figure-designer",
    "画图": "figure-designer",
    "同行评审": "scientific-feedback",
    "审稿": "scientific-feedback",
    "投稿前检查": "pre-submission-reviewer",
    "预审": "pre-submission-reviewer",
    "审稿意见改稿": "paper-polish",
    "按审稿意见修改": "paper-polish",
    "回复审稿意见": "paper-polish",
    "润色": "paper-polish",
    "改稿": "paper-polish",
}

# Default system prompt when no skill is explicitly matched
DEFAULT_SYSTEM_PROMPT = (
    "You are an AI research co-advisor for the full research lifecycle "
    "(ideation → survey → structure → drafting → polish → review). "
    "Infer the user's research stage from context and apply the appropriate "
    "structured procedure silently. Be concrete, evidence-aware, and constructive."
)

SKILL_METADATA = {
    "idea-evaluator": {
        "name": "Idea Evaluator",
        "description": "Evaluate a research idea across dimensions like feasibility, novelty, and impact",
        "icon": "bulb",
        "canvas_mode": "evaluator",
    },
    "intro-drafter": {
        "name": "Introduction Drafter",
        "description": "Draft a structured Introduction section with AI-guided critique",
        "icon": "writing",
        "canvas_mode": "drafting",
    },
    "literature-review": {
        "name": "Literature Review",
        "description": "Retrieve recent papers, link code, and synthesize a cited research survey",
        "icon": "book",
        "canvas_mode": "literature-review",
    },
    "deep-research": {
        "name": "Deep Research",
        "description": "Survey-grade literature investigation with evidence-first synthesis",
        "icon": "book",
        "canvas_mode": "literature-review",
    },
    "tech-paper-template": {
        "name": "Tech Paper Template",
        "description": "Structure a technical research paper end-to-end",
        "icon": "file-text",
        "canvas_mode": "drafting",
    },
    "benchmark-paper-template": {
        "name": "Benchmark Paper Template",
        "description": "Structure a benchmark/dataset paper end-to-end",
        "icon": "chart-bar",
        "canvas_mode": "drafting",
    },
    "figure-designer": {
        "name": "Figure Designer",
        "description": "Design effective scientific figures and diagrams",
        "icon": "palette",
        "canvas_mode": "brainstorm",
    },
    "pre-submission-reviewer": {
        "name": "Pre-Submission Reviewer",
        "description": "Review a draft manuscript before conference/journal submission",
        "icon": "checklist",
        "canvas_mode": "drafting",
    },
    "scientific-feedback": {
        "name": "Scientific Feedback",
        "description": "Peer-review-style manuscript feedback (Liang et al. review outline)",
        "icon": "checklist",
        "canvas_mode": "drafting",
    },
    "paper-writer": {
        "name": "Paper Writer",
        "description": "Evidence-grounded paper prose from author materials",
        "icon": "writing",
        "canvas_mode": "drafting",
    },
    "paper-polish": {
        "name": "Paper Polish",
        "description": "Polish academic prose tone and clarity",
        "icon": "writing",
        "canvas_mode": "drafting",
    },
    "drawio-reconstruction": {
        "name": "Diagram Reconstruction",
        "description": "Reconstruct and refine scientific diagrams",
        "icon": "palette",
        "canvas_mode": "brainstorm",
    },
    "vibe-research-workflow": {
        "name": "Vibe Research Workflow",
        "description": "Guide AI-assisted research workflow from ideation to execution",
        "icon": "brain",
        "canvas_mode": "brainstorm",
    },
    "brainstorm": {
        "name": "Brainstorm",
        "description": "Organize raw ideas into themes, score viability, and generate concrete research questions",
        "icon": "brain",
        "canvas_mode": "brainstorm",
    },
}


TRIGGERS = sorted(SKILL_MAP, key=len, reverse=True)


def detect_skill(messages: list[dict]) -> str:
    """A new research request takes priority over earlier turns.

    Do not classify the procedure itself, or let a previous literature
    survey silently capture a later request for feedback or revision.
    """
    for msg in reversed(messages):
        if msg.get("role") != "user":
            continue
        text = (msg.get("content") or "").strip().lower()
        for trigger in TRIGGERS:
            if trigger in text:
                return SKILL_MAP[trigger]
        if text and text.strip(".。!！") not in {"continue", "more", "继续", "接着说"}:
            break
    return ""
