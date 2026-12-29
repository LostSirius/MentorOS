/**
 * MentorOS · cross-module handoff contracts
 * Source of truth for module I/O. Keep UI/API/skills aligned with these shapes.
 */

export type Locale = "en" | "zh";

export type EvidenceLevel = "L0" | "L1" | "L2" | "L3";

export type GateSeverity = "BLOCK" | "WARN" | "INFO" | "CLEAR";

export type GateResult = {
  id: string;
  severity: GateSeverity;
  message: string;
  fixHint?: string;
};

export type ResearchQuestion = {
  id: string;
  text: string;
  locked?: boolean;
};

export type LiteratureSearch = {
  source: string;
  query: string;
  count: number;
  status: "ok" | "error";
  /** Original retrieval time for a result reused from the local index cache. */
  cachedAt?: string;
  httpStatus?: number;
  timedOut?: boolean;
};

export type ResearchModuleId =
  | "overview"
  | "literature"
  | "idea"
  | "experiment"
  | "writing"
  | "polish"
  | "figures"
  | "review";

/** Literature. Optional provenance fields cover older archives. */
export interface LiteratureCodeRepository {
  name: string;
  url: string;
  stars: number;
  language: string;
  description?: string;
}

export interface LiteraturePaper {
  id: string;
  title: string;
  authors: string[];
  year: number;
  summary: string;
  /** Only verbatim retrieved abstracts belong here. Old summaries can be model prose. */
  abstract?: string;
  evidenceLevel?: "L2" | "L3";
  metadataConflicts?: string[];
  sameTitleIds?: string[];
  /** Short card blurb for the paper list */
  brief?: string;
  method?: string;
  datasets?: string[];
  results?: string[];
  url: string;
  relevance?: number;
  code: LiteratureCodeRepository | null;
  venue?: string;
  citationCount?: number;
  sources?: string[];
}

export interface LiteratureLineage {
  narrative: string;
  threads: {
    name: string;
    description: string;
    paperIds: string[];
  }[];
}

export interface LiteratureReviewResult {
  version?: 1;
  acceptedAt?: string;
  locale?: Locale;
  createdAt?: string;
  researchQuestions?: ResearchQuestion[];
  gates?: GateResult[];
  topic: string;
  papers: LiteraturePaper[];
  review: {
    abstract: string;
    sections: {
      heading: string;
      content: string;
    }[];
    gaps: string[];
    futureDirections: string[];
    answersToRQs?: { questionId: string; answer: string }[];
  };
  lineage?: LiteratureLineage;
  timeline: {
    year: number;
    method: string;
    paperId: string;
    contribution: string;
  }[];
  references: string[];
  poster: {
    title: string;
    subtitle: string;
    problem: string;
    methodEvolution: string[];
    keyFindings: string[];
    takeaway: string;
  };
  quality: {
    topicRelevanceEstimate: number;
    codeCoverage: number;
    limitations: string[];
  };
  evidence?: {
    retrievedAt: string;
    source: string;
    papers: unknown[];
    searches?: LiteratureSearch[];
    stats?: {
      selected: number;
      poolSize: number;
      requested: number;
    };
  };
  domains?: { id: string; labelZh: string; labelEn: string }[];
  queryPlan?: {
    phrases: string[];
    primaryEn: string;
    backgroundZh?: string;
    backgroundEn?: string;
  };
}

export type EvidencePaper = Omit<LiteraturePaper, "code"> & {
  code?: LiteratureCodeRepository | null;
};

/** A new retrieval always includes these fields. Never infer them on import. */
export type LiteraturePacket = LiteratureReviewResult &
  Required<
    Pick<
      LiteratureReviewResult,
      | "version"
      | "createdAt"
      | "locale"
      | "researchQuestions"
      | "gates"
      | "evidence"
      | "domains"
    >
  >;

/** Idea. Only the author can confirm a handoff. */
export type IdeaPaperType =
  | "novel_problem"
  | "novel_method"
  | "new_setting"
  | "other";

export type IdeaVerdict =
  | "strong_accept"
  | "accept_with_revisions"
  | "reject_and_pivot";

export type DimensionScore = {
  score: number;
  rationale: string;
};

export type IdeaScores = {
  higher: DimensionScore;
  faster: DimensionScore;
  stronger: DimensionScore;
  cheaper: DimensionScore;
  broader: DimensionScore;
};

export type FatalFlaw = {
  id: string;
  severity: "FATAL" | "MAJOR";
  detail: string;
  mitigation?: string;
};

export type IdeaCard = {
  version: 1;
  id?: string;
  candidateId?: string;
  title: string;
  oneLiner: string;
  paperType: IdeaPaperType;
  researchQuestions: ResearchQuestion[];
  hypotheses: string[];
  scores: IdeaScores;
  fatalFlaws: FatalFlaw[];
  capabilityFit?: string;
  venueSuggestion?: string;
  revisionAdvice?: string[];
  verdict: IdeaVerdict;
  /** Absent on model drafts and legacy archives. Only explicit user action sets this. */
  handoff?: { confirmedAt: string; forced: boolean };
  sourceLiteratureId?: string;
  locale: Locale;
  gates: GateResult[];
  createdAt: string;
};

/** Experiment. Keep attachment numbers stable even if a slot is empty. */
export type ExperimentStatus =
  | "draft"
  | "recipe_locked"
  | "results_attached"
  | "interpreted";

export type Baseline = {
  name: string;
  why: string;
  evidenceLevel?: EvidenceLevel;
};

/** The source is a one-based attachment label, e.g. log:1 or table:2. */
export type ExperimentEvidence = { source: string; quote: string };

export type HypothesisOutcome = {
  hypothesis: string;
  outcome: "support" | "reject" | "inconclusive";
  note: string;
  evidence?: ExperimentEvidence[];
};

export type ClaimCheck = {
  claim: string;
  verdict:
    | "ALIGNED"
    | "OVERSTATED"
    | "NOT_SUPPORTED"
    | "PROVENANCE_INSUFFICIENT";
  evidence?: ExperimentEvidence[];
};

export type ExperimentInterpretation = {
  hypothesisOutcomes: HypothesisOutcome[];
  claimChecks: ClaimCheck[];
  risks?: string[];
  summary?: string;
};

export type ExperimentRecord = {
  version: 1;
  ideaId?: string;
  ideaTitle?: string;
  /** Connects a plan to the exact approved idea, even when I1 is reused. */
  ideaConfirmedAt?: string;
  status: ExperimentStatus;
  hypotheses: string[];
  baselines: Baseline[];
  datasets: string[];
  metrics: string[];
  ablations: string[];
  robustnessChecks: string[];
  failureCriteria: string;
  expectedArtifacts: string[];
  computePlan?: string;
  checklist?: string[];
  runLogs?: string[];
  resultTables?: string[];
  interpretation?: ExperimentInterpretation;
  locale: Locale;
  gates: GateResult[];
  createdAt: string;
  updatedAt?: string;
};

/** Writing and polish. Source labels are scoped to a draft version. */
export type CitationSource = {
  id: string;
  title: string;
  authors: string[];
  year?: number;
  url: string;
  level: "L2" | "L3";
  conflict?: boolean;
};

export type WritingMode =
  | "outline"
  | "draft_section"
  | "intro"
  | "polish"
  | "nature_style"
  | "revise_feedback"
  | "revise_scoped";

export type PublicationMode = "draft" | "final";

export type StyleTier = "academic" | "ml_conference" | "nature_like";

export type EvidenceMapItem = {
  id: string;
  source: string;
  level: EvidenceLevel;
  supports: string;
  cannotSupport: string;
  /** For log:N or table:N, a literal excerpt, checked against the attachment. */
  quote?: string;
};

export type SemanticDiff = {
  /** UTF-16 offset in polishBase. Identical phrases are never interchangeable. */
  start?: number;
  before: string;
  after: string;
  reason: string;
  /** Links to a review comment id when mode is revise_feedback */
  commentId?: string;
  accepted?: boolean;
};

/** Point-by-point review / advisor comment for revision */
export type ReviewCommentItem = {
  id: string;
  text: string;
  stance?: "agree" | "partial" | "disagree";
  action?: string;
  status?: "pending" | "applied" | "skipped";
};

export type WritingBundle = {
  version: 1;
  mode: WritingMode;
  section?: string;
  content: string;
  sources?: CitationSource[];
  experimentCreatedAt?: string;
  evidenceMap?: EvidenceMapItem[];
  /** Immutable source for reversible, independently reviewed edits. */
  polishBase?: string;
  pendingSemanticDiffs?: SemanticDiff[];
  /** Present after revise_feedback */
  reviewResponses?: ReviewCommentItem[];
  publicationMode: PublicationMode;
  styleTier: StyleTier;
  locale: Locale;
  /**
   * Max prose length in units of `resolveProseCountUnit` (words for EN,
   * non-whitespace chars for ZH). Omit / null / 0 = no limit.
   */
  wordLimit?: number | null;
  gates: GateResult[];
  createdAt: string;
};

export type WritingVersion = {
  id: string;
  label: string;
  createdAt: string;
  bundle: WritingBundle;
};

/** Current draft + snapshot history for A/B compare */
export type WritingSession = {
  version: 1;
  current: WritingBundle | null;
  history: WritingVersion[];
  comments: ReviewCommentItem[];
};

/** Figures. A live chart is rebuilt from one supplied table. */
export type FigureSpec = {
  version: 1;
  /** Runtime session id (optional in archives) */
  id?: string;
  type: "motivated_example" | "solution_overview" | "experimental_results";
  claim: string;
  layoutNotes: string;
  paradigm?: string;
  tool?: string;
  captionDraft?: string;
  panelPlan?: string;
  paletteNotes?: string;
  deliverable?: "design" | "render" | "code" | "prompt" | "ai_image";
  dataPayload?: string;
  chartSpec?: {
    chartType: "bar" | "line" | "area" | "scatter";
    title?: string;
    xKey: string;
    xLabel?: string;
    yLabel?: string;
    series: { key: string; label?: string; color?: string }[];
    rows: Record<string, string | number>[];
  } | null;
  codeArtifact?: string;
  codeLanguage?: string;
  promptArtifact?: string;
  /** From dedicated image API only (not chat) */
  imageUrl?: string;
  imageMime?: string;
  qc: Record<string, boolean>;
  experimentTable?: { createdAt: string; index: number };
  /** Preserved for recovery. Never render as a verified plot. */
  unverifiedChart?: unknown;
  auditNotes?: string;
  qcSource?: "author";
  qcSuggestions?: Record<string, boolean>;
  locale: Locale;
  gates: GateResult[];
  createdAt: string;
};

/** Review. Findings refer to the submitted manuscript and its sources. */
export type ChecklistSeverity = "CRITICAL" | "MAJOR" | "MINOR" | "INFO";

export type DecisionTendency = "accept" | "reject" | "borderline";

export type ReadinessLight = "red" | "yellow" | "green";

export type ReviewDimension =
  | "macro_logic"
  | "writing_detail"
  | "grammar"
  | "latex_format"
  | "figure_quality";

export type ReviewDimensionScores = Partial<Record<ReviewDimension, number>>;

/** Liang et al. review-outline structure (scientific-feedback) */
export type RejectReason = {
  title: string;
  details: string[];
};

export type ScientificFeedbackOutline = {
  significanceNovelty: string[];
  acceptReasons: string[];
  rejectReasons: RejectReason[];
  suggestions: string[];
};

export type ReviewPerspective = {
  name: string;
  strengths: string[];
  weaknesses: string[];
  questions: string[];
};

export type ReviewChecklistItem = {
  id: string;
  severity: ChecklistSeverity;
  detail: string;
  /** Literal text from the reviewed portion, never a paraphrase. */
  quote?: string;
  /** Five-dimension tag when available */
  dimension?: string;
  suggestion?: string;
};

export type ResponseOutlineItem = {
  reviewPointId: string;
  stance: "agree" | "partial" | "disagree";
  action: string;
  /** Author marked as must-fix (HITL) */
  confirmed?: boolean;
};

export type ReviewReport = {
  version: 1;
  overall?: number;
  decisionTendency?: DecisionTendency;
  /** 1–10 scores per pre-submission dimension (for radar / bars) */
  dimensionScores?: ReviewDimensionScores;
  /** Structured peer-review outline (Liang et al. / scientific-feedback) */
  feedbackOutline?: ScientificFeedbackOutline;
  perspectives: ReviewPerspective[];
  checklist: ReviewChecklistItem[];
  responseOutline?: ResponseOutlineItem[];
  rankedWeaknesses?: string[];
  readiness?: ReadinessLight;
  manuscriptExcerpt?: string;
  manuscriptId?: string;
  sources?: CitationSource[];
  coverage?: { total: number; reviewed: number; truncated: boolean };
  locale: Locale;
  gates: GateResult[];
  createdAt: string;
};

export type ReviewSession = {
  version: 1;
  current: ReviewReport | null;
  /** Past runs for this archive session */
  history: ReviewReport[];
};

/** Overview. Always derived locally from the current session. */
export type ModulePipelineStatus = "empty" | "partial" | "ready" | "blocked";

export type PassportItem = {
  id: string;
  kind: string;
  title: string;
  createdAt: string;
  gateSummary: GateSeverity;
  moduleId: ResearchModuleId;
};

export type ScoreChip = {
  id: string;
  label: string;
  value: string;
  moduleId: ResearchModuleId;
};

export type GapItem = {
  id: string;
  severity: GateSeverity;
  message: string;
  moduleId: ResearchModuleId;
  cta?: ResearchModuleId;
};

export type OverviewState = {
  version: 1;
  modules: {
    literature?: { status: ModulePipelineStatus; packetId?: string };
    idea?: { status: ModulePipelineStatus; cardId?: string };
    experiment?: { status: ModulePipelineStatus; recordId?: string };
    writing?: { status: ModulePipelineStatus };
    polish?: { status: ModulePipelineStatus };
    figures?: { status: ModulePipelineStatus };
    review?: { status: ModulePipelineStatus };
    overview?: { status: ModulePipelineStatus };
  };
  passport: PassportItem[];
  scores: ScoreChip[];
  gaps: GapItem[];
  readiness: "red" | "yellow" | "green";
  nextActions: { label: string; moduleId: ResearchModuleId }[];
  locale: Locale;
  notes?: string;
  updatedAt: string;
};
