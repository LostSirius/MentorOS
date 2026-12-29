"use client"

import { ChatbotUIContext } from "@/context/context"
import { CopilotContext } from "@/context/copilot-context"
import { useResearchInput } from "@/context/use-research-input"
import { resolveModelProvider } from "@/lib/copilot-generator"
import { emitPetEvent } from "@/lib/desktop-pet/events"
import {
  hasAttachedResults,
  experimentSources,
  resultBody
} from "@/lib/experiment-types"
import { getWritingLiteratureHints } from "@/lib/research-citations"
import { experimentForHandoff } from "@/lib/research-handoff"
import {
  decidePolishEdit,
  editDraft,
  polishProposal,
  polishRange
} from "@/lib/polish-edits"
import { reviewForManuscript } from "@/lib/review-types"
import { readResearchDocument } from "@/lib/research-uploads"
import {
  buildWritingGates,
  countProseUnits,
  emptyWritingSession,
  isWritingBundle,
  normalizeWordLimit,
  parseReviewComments,
  pushWritingSnapshot,
  resolveProseCountUnit,
  writingToMarkdown,
  type PublicationMode,
  type ReviewCommentItem,
  type StyleTier,
  type WritingBundle,
  type WritingMode
} from "@/lib/writing-types"
import { exportTextArtifact, stampFilename } from "@/lib/research-export"
import { registerWritingProseFlush } from "@/lib/writing-prose-flush"
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

const NO_COMMENTS: ReviewCommentItem[] = []

export function useWritingWorkspace(
  defaultMode: WritingMode,
  options?: { apiPath?: string }
) {
  const apiPath = options?.apiPath || "/api/writing"
  const { t, i18n } = useTranslation()
  const locale = i18n.language?.startsWith("zh") ? "zh" : "en"

  const {
    researchSignal,
    literatureReview,
    reviewSession,
    ideaCard,
    experimentRecord,
    writingSession,
    setWritingSession,
    writingLoading,
    setWritingLoading,
    writingError,
    setWritingError
  } = useContext(CopilotContext)

  const {
    chatSettings,
    models,
    availableHostedModels,
    availableLocalModels,
    availableOpenRouterModels
  } = useContext(ChatbotUIContext)

  const savedBundle = writingSession?.current || null
  const polishing = apiPath === "/api/polish"

  const [mode, setMode] = useResearchInput(
    polishing ? "polishMode" : "writingMode",
    defaultMode
  )
  const [section, setSection] = useResearchInput(
    "writingSection",
    savedBundle?.section || "introduction"
  )
  const [initialPublication, setInitialPublication] = useResearchInput(
    "writingPublication",
    "draft"
  )
  const [initialStyle, setInitialStyle] = useResearchInput(
    "writingStyle",
    "academic"
  )
  const [initialEnglish, setInitialEnglish] = useResearchInput(
    "writingEnglish",
    false
  )
  const [initialLimit, setInitialLimit] = useResearchInput("writingLimit", null)
  const publicationMode = savedBundle?.publicationMode ?? initialPublication
  const styleTier = savedBundle?.styleTier ?? initialStyle
  const forceEnglish =
    savedBundle && locale === "zh"
      ? savedBundle.locale === "en"
      : initialEnglish
  const wordLimit = savedBundle
    ? normalizeWordLimit(savedBundle.wordLimit)
    : initialLimit
  const [materials, setMaterials] = useResearchInput(
    polishing ? "polishMaterials" : "writingMaterials",
    ""
  )
  const [files, setFiles] = useState<{ name: string; text: string }[]>([])
  const fileRef = useRef<HTMLInputElement>(null)
  const proseRef = useRef<HTMLTextAreaElement>(null)

  // A deliberate deletion ("") is different from an untouched editor (null).
  const [buffer, setBuffer] = useState<string | null>(null)
  const [pastedDraft, setPastedDraft] = useResearchInput("polishDraft", "")
  const pending = useRef<{
    base: WritingBundle | null
    content: string
  } | null>(null)
  const localProse =
    pending.current?.base === savedBundle && buffer !== null
      ? buffer
      : (savedBundle?.content ?? (polishing ? pastedDraft : ""))
  const activeRequest = useRef<symbol | null>(null)
  const activeUpload = useRef<symbol | null>(null)

  const [commentsRaw, setCommentsRaw] = useResearchInput("polishFeedback", "")
  const [batch, setBatch] = useState<{
    content: string
    raw: string
    createdAt?: string
    items: ReviewCommentItem[]
    fromReview?: boolean
  } | null>(null)

  const [scopedTarget, updateTarget] = useResearchInput("polishTarget", "")
  const [selection, setSelection] = useState<{
    start: number
    content: string
  } | null>(null)
  const setScopedTarget = (text: string) => {
    setSelection(null)
    updateTarget(text)
  }
  const [scopedInstruction, setScopedInstruction] = useResearchInput(
    "polishInstruction",
    ""
  )
  const [preserveClaims, setPreserveClaims] = useState(true)

  const [compareA, setCompareA] = useState<string>("")
  const [compareB, setCompareB] = useState<string>("")
  const [showCompare, setShowCompare] = useState(false)

  const resolveProvider = () =>
    resolveModelProvider(
      chatSettings!.model,
      models,
      availableHostedModels,
      availableLocalModels,
      availableOpenRouterModels
    )

  const experiment = useMemo(
    () => experimentForHandoff(experimentRecord, ideaCard),
    [experimentRecord, ideaCard]
  )
  const hasExperimentResults = hasAttachedResults(experiment)
  const observations = useMemo(
    () =>
      experiment
        ? experimentSources(experiment).map(({ source, text }) => ({
            source,
            text: resultBody(text)
          }))
        : [],
    [experiment]
  )
  const experimentRef = useRef(experiment)
  experimentRef.current = experiment

  const checked = useCallback(
    (draft: WritingBundle): WritingBundle => ({
      ...draft,
      gates: buildWritingGates(draft, { experimentRecord: experiment })
    }),
    [experiment]
  )

  const writingBundle = useMemo(
    () => (savedBundle ? checked(editDraft(savedBundle, localProse)) : null),
    [savedBundle, checked, localProse]
  )

  const confirmedComments = useMemo((): ReviewCommentItem[] => {
    if (mode !== "revise_feedback" || !reviewSession?.current || !writingBundle)
      return []
    const report = reviewForManuscript(
      reviewSession.current,
      localProse,
      writingBundle,
      experiment
    )
    if (report.gates.some(g => g.id === "review-stale")) return []
    return (report.responseOutline || []).flatMap(
      ({ reviewPointId, confirmed, action, stance }) => {
        const point = report.checklist.find(item => item.id === reviewPointId)
        if (!confirmed || !point?.quote || !action.trim()) return []
        return [
          {
            id: point.id,
            text: point.detail,
            action,
            stance,
            status: "pending" as const
          }
        ]
      }
    )
  }, [mode, reviewSession, localProse, writingBundle, experiment])

  // The textarea remains recoverable in an archive. Only an explicit parse
  // or import for this exact manuscript can authorize the next request.
  const comments = useMemo(() => {
    if (
      !batch ||
      batch.raw !== commentsRaw ||
      batch.content !== localProse ||
      batch.createdAt !== savedBundle?.createdAt ||
      (batch.fromReview &&
        JSON.stringify(batch.items) !== JSON.stringify(confirmedComments))
    )
      return NO_COMMENTS
    return batch.items
  }, [
    batch,
    commentsRaw,
    localProse,
    savedBundle?.createdAt,
    confirmedComments
  ])

  const composedMaterials = useMemo(() => {
    const parts = [
      materials.trim(),
      ...files.map(f => "[File: " + f.name + "]\n" + f.text)
    ].filter(Boolean)
    return parts.join("\n\n---\n\n")
  }, [materials, files])

  const litHints = useMemo(
    () =>
      getWritingLiteratureHints(
        literatureReview,
        writingBundle?.sources,
        localProse
      ),
    [literatureReview, writingBundle?.sources, localProse]
  )

  const snapshots = writingSession?.history
  const history = useMemo(() => snapshots ?? [], [snapshots])

  // Discard late results after a new edit, context change, or module switch.
  // A transport can resolve even after the archive signal has been aborted.
  useEffect(
    () => () => {
      if (!activeRequest.current) return
      activeRequest.current = null
      setWritingLoading(false)
    },
    [
      localProse,
      savedBundle?.createdAt,
      savedBundle?.sources,
      mode,
      section,
      publicationMode,
      styleTier,
      forceEnglish,
      wordLimit,
      composedMaterials,
      experiment,
      ideaCard,
      literatureReview,
      comments,
      commentsRaw,
      scopedInstruction,
      scopedTarget,
      savedBundle?.evidenceMap,
      selection,
      preserveClaims,
      locale,
      researchSignal,
      setWritingLoading
    ]
  )

  useEffect(
    () => () => {
      activeUpload.current = null
      const edit = pending.current
      if (!edit?.base) return
      const current = editDraft(edit.base, edit.content)
      if (current === edit.base) return
      current.gates = buildWritingGates(current, {
        experimentRecord: experimentRef.current
      })
      setWritingSession(prev =>
        prev?.current === edit.base
          ? { ...prev, current, comments: current.reviewResponses || [] }
          : prev
      )
    },
    [setWritingSession]
  )

  const proseUnit = resolveProseCountUnit(
    savedBundle?.locale ?? locale,
    forceEnglish
  )

  const proseCount = useMemo(
    () => countProseUnits(localProse, proseUnit),
    [localProse, proseUnit]
  )

  const versionById = useCallback(
    (id: string): WritingBundle | null => {
      if (id === "current") {
        if (!writingBundle) return null
        return writingBundle
      }
      return history.find(h => h.id === id)?.bundle || null
    },
    [writingBundle, history]
  )

  const commitBundle = useCallback(
    (
      bundle: WritingBundle,
      opts?: {
        snapshot?: boolean
        label?: string
        previous?: WritingBundle | null
        previousLabel?: string
      }
    ) => {
      activeUpload.current = null
      pending.current = null
      setBuffer(null)
      const current = checked(bundle)
      setWritingSession(prev => {
        let base = prev || emptyWritingSession()
        if (
          opts?.previous &&
          JSON.stringify(base.history[0]?.bundle) !==
            JSON.stringify(opts.previous)
        ) {
          base = pushWritingSnapshot(base, opts.previous, opts.previousLabel)
        }
        base = { ...base, comments: current.reviewResponses || [] }
        return opts?.snapshot
          ? pushWritingSnapshot(base, current, opts.label)
          : { ...base, current }
      })
    },
    [checked, setWritingSession]
  )

  const flushProseToSession = useCallback(() => {
    if (!writingBundle || !savedBundle) return null
    const edit = pending.current
    const next =
      edit?.base === savedBundle
        ? checked(editDraft(writingBundle, edit.content))
        : writingBundle
    if (
      next.content !== savedBundle.content ||
      JSON.stringify(next.gates) !== JSON.stringify(savedBundle.gates)
    ) {
      setWritingSession(prev =>
        prev?.current === savedBundle
          ? {
              ...prev,
              current: next,
              comments:
                next.content === savedBundle.content
                  ? prev.comments
                  : next.reviewResponses || []
            }
          : prev
      )
    }
    return next
  }, [writingBundle, savedBundle, checked, setWritingSession])

  const setWordLimit = (raw: number | null) => {
    const limit = normalizeWordLimit(raw)
    setInitialLimit(limit)
    if (writingBundle) commitBundle({ ...writingBundle, wordLimit: limit })
  }
  const setPublicationMode = (value: PublicationMode) => {
    setInitialPublication(value)
    if (writingBundle)
      commitBundle({ ...writingBundle, publicationMode: value })
  }
  const setStyleTier = (value: StyleTier) => {
    setInitialStyle(value)
    if (writingBundle) commitBundle({ ...writingBundle, styleTier: value })
  }
  const setForceEnglish = (value: boolean) => {
    setInitialEnglish(value)
    if (writingBundle)
      commitBundle({ ...writingBundle, locale: value ? "en" : locale })
  }

  const addObservation = (source: string, quote: string) => {
    const observation = observations.find(item => item.source === source)
    if (!writingBundle || !quote.trim() || !observation?.text.includes(quote))
      return
    const evidenceMap = writingBundle.evidenceMap || []
    let index = evidenceMap.length + 1
    while (evidenceMap.some(row => row.id === "E" + index)) index++
    commitBundle({
      ...writingBundle,
      experimentCreatedAt: experiment?.createdAt,
      evidenceMap: [
        ...evidenceMap,
        {
          id: "E" + index,
          level: "L1",
          source,
          quote,
          supports:
            locale === "zh"
              ? "作者选中的实测记录"
              : "Observation selected by the author",
          cannotSupport:
            locale === "zh"
              ? "其他实验或因果推论"
              : "Other runs or causal inferences"
        }
      ]
    })
  }

  const removeObservation = (index: number) => {
    if (!writingBundle) return
    commitBundle({
      ...writingBundle,
      evidenceMap: writingBundle.evidenceMap?.filter((_, i) => i !== index)
    })
  }

  // Let Archive / captureSnapshot pull latest editor prose even before blur.
  useEffect(() => {
    registerWritingProseFlush(() => flushProseToSession())
    return () => registerWritingProseFlush(null)
  }, [flushProseToSession])

  const seedDraftContent = (fileName: string, rawText: string) => {
    if (!rawText.trim()) {
      toast.error(
        locale === "zh"
          ? `无法从 ${fileName} 提取正文，请改用 .txt / .md / .docx`
          : `Could not extract text from ${fileName}; try .txt / .md / .docx`
      )
      return false
    }
    const bundle: WritingBundle = {
      version: 1,
      mode: "polish",
      content: rawText,
      publicationMode,
      styleTier,
      locale: forceEnglish ? "en" : locale,
      wordLimit,
      gates: [],
      createdAt: new Date().toISOString()
    }
    commitBundle(bundle, {
      snapshot: true,
      previous: writingBundle,
      previousLabel: locale === "zh" ? "载入前原稿" : "Draft before import",
      label:
        locale === "zh"
          ? `上传初稿 · ${fileName}`
          : `Uploaded draft · ${fileName}`
    })
    toast.success(t("research.polish.toastSeeded"))
    return true
  }

  const onPickFiles = async (
    list: FileList | null,
    opts?: { asDraft?: boolean }
  ) => {
    if (!list?.length) return
    const next: { name: string; text: string }[] = []
    const upload = Symbol()
    if (opts?.asDraft) activeUpload.current = upload
    // The browser's FileList is live. Copy it before resetting the input.
    const selectedFiles = Array.from(list)
    if (fileRef.current) fileRef.current.value = ""
    for (const file of selectedFiles) {
      const doc = await readResearchDocument(file, researchSignal)
      if (researchSignal?.aborted) return
      if (!doc.text.trim() || doc.truncated) {
        toast.error(
          locale === "zh"
            ? "无法完整读取 " + file.name + "，请拆分文件或粘贴所需段落。"
            : "Could not read all of " +
                file.name +
                ". Split the file or paste selected passages."
        )
        continue
      }
      next.push({ name: file.name.replace(/[\r\n]/g, " "), text: doc.text })
    }
    if (!next.length) return
    if (opts?.asDraft) {
      if (activeUpload.current === upload)
        seedDraftContent(next[0].name, next[0].text)
      return
    }
    setFiles(prev => [...prev, ...next])
    toast.success(t("research.writing.toastFiles", { count: next.length }))
  }

  /** Load first uploaded file body as the working draft (Polish empty state). */
  const seedDraftFromUpload = () => {
    const first = files[0]
    if (!first?.text?.trim()) {
      toast.error(t("research.polish.toastNeedUpload"))
      return
    }
    seedDraftContent(first.name, first.text)
  }

  const importContextBlurb = useCallback(() => {
    const chunks: string[] = []
    if (ideaCard) {
      chunks.push(
        locale === "zh"
          ? `【Idea】${ideaCard.title}\n${ideaCard.oneLiner}`
          : `[Idea] ${ideaCard.title}\n${ideaCard.oneLiner}`
      )
    }
    if (experiment) {
      chunks.push(
        locale === "zh"
          ? `【实验】状态 ${experiment.status}`
          : `[Experiment] status ${experiment.status}`
      )
    }
    if (literatureReview?.topic) {
      chunks.push(
        locale === "zh"
          ? `【文献】主题 ${literatureReview.topic}`
          : `[Literature] topic ${literatureReview.topic}`
      )
    }
    if (!chunks.length) {
      toast.error(t("research.writing.toastNoImport"))
      return
    }
    setMaterials(prev =>
      prev.trim()
        ? `${prev.trim()}\n\n${chunks.join("\n\n")}`
        : chunks.join("\n\n")
    )
    toast.success(t("research.writing.toastImported"))
  }, [ideaCard, experiment, literatureReview, locale, setMaterials, t])

  const loadComments = (parsed: ReviewCommentItem[], fromReview = false) => {
    if (!parsed.length) {
      toast.error(t("research.writing.toastNeedComments"))
      return
    }
    setBatch({
      content: localProse,
      createdAt: savedBundle?.createdAt,
      raw: commentsRaw,
      items: parsed,
      fromReview
    })
    setWritingSession(prev => ({
      ...(prev || emptyWritingSession()),
      comments: parsed
    }))
    toast.success(
      t("research.writing.toastCommentsParsed", { count: parsed.length })
    )
  }

  const parseComments = () => loadComments(parseReviewComments(commentsRaw))
  const importConfirmedComments = () => loadComments(confirmedComments, true)

  const captureSelection = () => {
    const el = proseRef.current
    if (!el) return
    const start = el.selectionStart
    const end = el.selectionEnd
    const selected = el.value.slice(start, end)
    if (!selected.trim()) {
      toast.error(t("research.writing.toastNeedSelection"))
      return
    }
    // Textarea offsets count UTF-16 units, with CRLF exposed as one LF.
    const offset = (n: number) => {
      let index = 0
      for (let i = 0; i < n; i++)
        index += localProse.startsWith("\r\n", index) ? 2 : 1
      return index
    }
    const position = offset(start)
    updateTarget(localProse.slice(position, offset(end)))
    setSelection({ start: position, content: localProse })
    setMode("revise_scoped")
    toast.success(t("research.writing.toastSelectionCaptured"))
  }

  const saveSnapshot = () => {
    const latest = flushProseToSession()
    if (!latest) {
      toast.error(t("research.writing.toastNeedDraft"))
      return
    }
    commitBundle(latest, { snapshot: true })
    toast.success(t("research.writing.toastSnapshot"))
  }

  const restoreVersion = (id: string) => {
    const bundle = versionById(id)
    if (!bundle) return
    const latest = flushProseToSession()
    setBatch(null)
    setSelection(null)
    commitBundle(
      { ...bundle, createdAt: new Date().toISOString() },
      {
        snapshot: true,
        previous: latest,
        previousLabel:
          locale === "zh" ? "恢复前自动存档" : "Auto-save before restore",
        label: locale === "zh" ? "已恢复版本" : "Restored version"
      }
    )
    toast.success(t("research.writing.toastRestored"))
  }

  const runGenerate = async () => {
    if (activeRequest.current || writingLoading || researchSignal?.aborted)
      return
    if (!chatSettings) {
      toast.error(t("research.writing.toastNeedModel"))
      return
    }

    const needsDraft =
      mode === "polish" ||
      mode === "revise_feedback" ||
      mode === "revise_scoped"
    const flushed = flushProseToSession()
    const draftText = flushed?.content ?? localProse

    if (needsDraft && (!flushed || !draftText.trim())) {
      toast.error(t("research.writing.toastNeedDraft"))
      return
    }
    if (mode === "revise_feedback" && !comments.length) {
      toast.error(t("research.writing.toastNeedComments"))
      return
    }
    if (mode === "revise_scoped" && !scopedInstruction.trim()) {
      toast.error(t("research.writing.toastNeedInstruction"))
      return
    }
    const scoped =
      mode === "revise_scoped"
        ? {
            targetText: scopedTarget || undefined,
            targetStart: selection?.start,
            instruction: scopedInstruction,
            preserveClaims
          }
        : undefined
    if (
      scoped &&
      ((selection && selection.content !== draftText) ||
        !polishRange(draftText, scoped.targetText, scoped.targetStart))
    ) {
      toast.error(
        locale === "zh"
          ? "片段已变更或重复，请在原稿中重新选取。"
          : "The passage has changed or appears more than once. Select it in the draft again."
      )
      return
    }
    if (
      !needsDraft &&
      !composedMaterials &&
      !ideaCard &&
      !experiment &&
      !draftText.trim() &&
      !litHints?.topic &&
      !litHints?.paperIds?.length
    ) {
      toast.error(t("research.writing.toastNeedSeed"))
      return
    }

    const request = Symbol()
    activeRequest.current = request
    const stale = () =>
      activeRequest.current !== request || researchSignal?.aborted
    setWritingLoading(true)
    setWritingError(null)
    try {
      const { provider, customModelId } = resolveProvider()
      const res = await fetch(apiPath, {
        method: "POST",
        signal: researchSignal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          section:
            mode === "draft_section" || mode === "nature_style"
              ? section
              : needsDraft
                ? flushed?.section
                : undefined,
          publicationMode,
          styleTier,
          forceEnglish,
          wordLimit,
          userDraft: needsDraft ? draftText : flushed?.content || undefined,
          userMaterials: composedMaterials || undefined,
          draftContext:
            needsDraft && flushed
              ? {
                  evidenceMap: flushed.evidenceMap,
                  experimentCreatedAt: flushed.experimentCreatedAt,
                  sources: flushed.sources
                }
              : undefined,
          reviewComments: mode === "revise_feedback" ? comments : undefined,
          scoped,
          literatureHints: litHints,
          ideaCard: ideaCard || undefined,
          experimentRecord: experiment || undefined,
          chatSettings,
          provider,
          customModelId,
          locale: needsDraft ? (flushed?.locale ?? locale) : locale
        })
      })
      const data = await res.json().catch(() => null)
      if (stale()) return
      if (
        !res.ok ||
        !isWritingBundle(data?.bundle) ||
        !data.bundle.content.trim() ||
        data.bundle.mode !== mode
      ) {
        throw new Error(data?.message || t("research.writing.toastFail"))
      }
      let bundle: WritingBundle
      if (needsDraft && flushed) {
        // The API delivers an unchanged manuscript plus proposals. Older
        // servers may return rewritten prose. Treat that as a proposal too.
        const response = data.bundle as WritingBundle
        if (
          response.polishBase !== undefined &&
          response.polishBase !== draftText
        ) {
          throw new Error(
            locale === "zh"
              ? "稿件版本不匹配。"
              : "The draft version has changed."
          )
        }
        const proposal = polishProposal(
          draftText,
          {
            content:
              response.content === draftText &&
              response.pendingSemanticDiffs?.length
                ? undefined
                : response.content,
            pendingSemanticDiffs: response.pendingSemanticDiffs,
            reviewResponses: response.reviewResponses
          },
          {
            locale,
            scoped,
            comments: mode === "revise_feedback" ? comments : []
          }
        )
        if (!proposal) throw new Error(t("research.writing.toastFail"))
        if (
          !proposal.pendingSemanticDiffs?.length &&
          !proposal.reviewResponses?.length
        ) {
          toast.message(
            locale === "zh"
              ? "没有可预览的修改，原稿已保留。"
              : "No changes proposed. Your draft is unchanged."
          )
          return
        }
        // A preview is still the same manuscript for a matching review.
        // reviewForManuscript also compares the full text and its evidence.
        bundle = checked({
          ...flushed,
          ...proposal,
          mode,
          publicationMode,
          styleTier,
          wordLimit
        })
        setBatch(null)
      } else {
        bundle = checked({ ...data.bundle, wordLimit })
      }
      commitBundle(bundle, {
        snapshot: true,
        previous: flushed,
        previousLabel: locale === "zh" ? "生成前 · " + mode : "Before " + mode,
        label: mode + " · " + new Date().toLocaleTimeString()
      })
      if (data.warning) toast.message(data.warning)
      if (needsDraft) {
        toast.message(
          locale === "zh"
            ? "请逐项核对修改建议。接受后才会写入正文。"
            : "Review each suggestion below. Only accepted edits change your draft."
        )
      } else if (bundle.gates.some(g => g.severity === "BLOCK")) {
        toast.message(
          locale === "zh"
            ? "请核对草稿中标红的问题。"
            : "Review the blocked items in the draft."
        )
      } else {
        toast.success(t("research.writing.toastDone"))
      }
    } catch (error) {
      if (stale()) return
      const msg =
        error instanceof Error ? error.message : t("research.writing.toastFail")
      setWritingError(msg)
      toast.error(msg)
    } finally {
      if (activeRequest.current === request) {
        activeRequest.current = null
        if (!researchSignal?.aborted) setWritingLoading(false)
      }
    }
  }

  const onProseChange = (content: string) => {
    activeUpload.current = null
    if (activeRequest.current) {
      activeRequest.current = null
      setWritingLoading(false)
    }
    setBatch(null)
    if (!savedBundle && polishing) {
      setPastedDraft(content)
      return
    }
    pending.current = { base: savedBundle, content }
    setBuffer(content)
  }

  const setDiffAccepted = (index: number, accepted?: boolean) => {
    const base = flushProseToSession()
    if (!base || writingLoading || researchSignal?.aborted) return
    const decided = decidePolishEdit(base, index, accepted)
    if (!decided) {
      toast.error(
        locale === "zh"
          ? "无法将改动安全定位到原稿，请重新生成建议。"
          : "This change no longer matches the draft. Generate a new proposal."
      )
      return
    }
    const next = checked(decided)
    commitBundle(next)
    if (
      accepted &&
      next.pendingSemanticDiffs?.every(d => d.accepted != null) &&
      !next.gates.some(g => g.severity === "BLOCK")
    ) {
      emitPetEvent({ type: "research-progress", growth: "polish_done" })
    }
  }

  const skipResponse = (id: string) => {
    const base = flushProseToSession()
    if (
      !base?.reviewResponses ||
      writingLoading ||
      base.pendingSemanticDiffs?.some(d => d.commentId === id)
    )
      return
    commitBundle({
      ...base,
      reviewResponses: base.reviewResponses.map(r =>
        r.id === id
          ? {
              ...r,
              status: r.status === "skipped" ? "pending" : "skipped"
            }
          : r
      )
    })
  }

  const exportPrefix =
    defaultMode === "polish" ||
    defaultMode === "revise_feedback" ||
    defaultMode === "revise_scoped"
      ? "polish"
      : "writing"

  const exportMarkdown = async () => {
    const latest = flushProseToSession()
    if (!latest) return
    const ok = await exportTextArtifact({
      filename: stampFilename(exportPrefix, "md"),
      content: writingToMarkdown(latest),
      mime: "text/markdown;charset=utf-8"
    })
    toast.success(
      ok
        ? t("research.writing.toastExport")
        : t("research.writing.toastExportDownload")
    )
    if (
      ok &&
      exportPrefix === "writing" &&
      !latest?.gates.some(g => g.severity === "BLOCK")
    ) {
      emitPetEvent({ type: "research-progress", growth: "writing_done" })
    }
  }

  const exportJson = async () => {
    const latest = flushProseToSession()
    const payload = {
      ...(writingSession || emptyWritingSession()),
      current: latest
    }
    const ok = await exportTextArtifact({
      filename: stampFilename(exportPrefix, "json"),
      content: JSON.stringify(payload, null, 2),
      mime: "application/json"
    })
    toast.success(
      ok
        ? t("research.writing.toastExportJson")
        : t("research.writing.toastExportDownload")
    )
    if (
      ok &&
      exportPrefix === "writing" &&
      !latest?.gates.some(g => g.severity === "BLOCK")
    ) {
      emitPetEvent({ type: "research-progress", growth: "writing_done" })
    }
  }

  const seedDraftFromPaste = () => {
    const content = pastedDraft
    if (!content.trim()) {
      toast.error(t("research.writing.toastNeedDraft"))
      return
    }
    if (
      seedDraftContent(locale === "zh" ? "粘贴初稿" : "Pasted draft", content)
    ) {
      setPastedDraft("")
    }
  }

  const gateTone = (sev: string) => {
    if (sev === "BLOCK")
      return "border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-200"
    if (sev === "WARN")
      return "border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200"
    if (sev === "CLEAR")
      return "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
    return "border-stone-200 bg-stone-50 text-stone-600 dark:border-white/10 dark:bg-white/5 dark:text-white/55"
  }

  return {
    t,
    locale,
    writingBundle,
    commitBundle,
    writingLoading,
    writingError,
    mode,
    setMode,
    section,
    setSection,
    publicationMode,
    setPublicationMode,
    styleTier,
    setStyleTier,
    forceEnglish,
    setForceEnglish,
    wordLimit,
    setWordLimit,
    proseCount,
    proseUnit,
    materials,
    setMaterials,
    files,
    setFiles,
    fileRef,
    proseRef,
    localProse,
    onProseChange,
    flushProseToSession,
    commentsRaw,
    setCommentsRaw,
    comments,
    confirmedComments,
    importConfirmedComments,
    pastedDraft,
    scopedTarget,
    setScopedTarget,
    scopedInstruction,
    setScopedInstruction,
    preserveClaims,
    setPreserveClaims,
    compareA,
    setCompareA,
    compareB,
    setCompareB,
    showCompare,
    setShowCompare,
    history,
    hasExperimentResults,
    observations,
    addObservation,
    removeObservation,
    versionById,
    onPickFiles,
    importContextBlurb,
    parseComments,
    captureSelection,
    saveSnapshot,
    restoreVersion,
    runGenerate,
    setDiffAccepted,
    skipResponse,
    exportMarkdown,
    exportJson,
    seedDraftFromPaste,
    seedDraftFromUpload,
    gateTone
  }
}
