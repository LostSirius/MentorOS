"use client"

import { moduleAccent } from "@/lib/research-module-accents"
import { canReviewEdits, polishRisks } from "@/lib/polish-edits"
import { RESEARCH_DOC_ACCEPT } from "@/lib/research-uploads"
import { POLISH_WRITING_MODES } from "@/lib/writing-types"
import {
  IconCheck,
  IconFileUpload,
  IconGitCompare,
  IconLoader2,
  IconPencil,
  IconPlus,
  IconSparkles,
  IconX
} from "@tabler/icons-react"
import { FC } from "react"
import { CitationPanel } from "./citation-panel"
import { ModuleExportActions, ModulePageHeader } from "./module-export-actions"
import { ModulePageShell } from "./module-page-shell"
import { useWritingWorkspace } from "./use-writing-workspace"
import { WordLimitControls } from "./word-limit-controls"

/** Polish / revise an existing draft: polish, feedback revise, scoped revise. */
export const PolishResearchPage: FC = () => {
  const w = useWritingWorkspace("polish", { apiPath: "/api/polish" })
  const accent = moduleAccent("polish")
  const {
    t,
    locale,
    writingBundle,
    writingLoading,
    writingError,
    mode,
    setMode,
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
    versionById,
    onPickFiles,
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
    gateTone
  } = w

  const bundleA = versionById(compareA)
  const bundleB = versionById(compareB)
  const zh = locale === "zh"
  const diffs = writingBundle?.pendingSemanticDiffs || []
  const responses = writingBundle?.reviewResponses || []
  const reviewable = writingBundle && canReviewEdits(writingBundle)
  const pendingCount = diffs.filter(d => d.accepted == null).length

  return (
    <ModulePageShell>
      <ModulePageHeader
        moduleId="polish"
        badge={
          <div
            className={`mb-2 inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] ${accent.badge}`}
          >
            <IconPencil size={12} />
            {t("research.polish.badge")}
          </div>
        }
        title={t("research.polish.title")}
        subtitle={t("research.polish.subtitle")}
        actions={
          <>
            {writingBundle ? (
              <>
                <button
                  type="button"
                  onClick={saveSnapshot}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300/80 bg-white/80 px-3 py-2 text-xs font-medium text-stone-700 dark:border-white/10 dark:bg-white/5 dark:text-white/70"
                >
                  <IconPlus size={14} />
                  {t("research.writing.saveVersion")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowCompare(v => !v)
                    if (!compareA) setCompareA("current")
                    if (!compareB && history[0]) setCompareB(history[0].id)
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300/80 bg-white/80 px-3 py-2 text-xs font-medium text-stone-700 dark:border-white/10 dark:bg-white/5 dark:text-white/70"
                >
                  <IconGitCompare size={14} />
                  {t("research.writing.compare")}
                </button>
              </>
            ) : null}
            <ModuleExportActions
              onExportMd={exportMarkdown}
              onExportJson={exportJson}
              disabled={!writingBundle}
            />
          </>
        }
      />

      {/* Optional notes for the reviser */}
      <div className="mt-5 rounded-3xl border border-stone-200/90 bg-white/90 p-3 dark:border-white/[0.08] dark:bg-[#12151a]/90">
        <textarea
          aria-label={t("research.polish.materialsPlaceholder")}
          value={materials}
          onChange={e => setMaterials(e.target.value)}
          rows={2}
          placeholder={t("research.polish.materialsPlaceholder")}
          className="w-full resize-y rounded-2xl border border-stone-200 bg-[#fafaf8] px-4 py-3 text-sm outline-none ring-lime-700/25 placeholder:text-stone-600 focus:ring-2 dark:border-white/10 dark:bg-black/20 dark:text-white/90 dark:placeholder:text-white/60"
        />
      </div>

      {/* Hidden file input always mounted (outside conditional trees) */}
      <input
        ref={fileRef}
        type="file"
        accept={RESEARCH_DOC_ACCEPT}
        className="hidden"
        onChange={e => onPickFiles(e.target.files, { asDraft: true })}
      />

      {/* Single stable prose editor —children only CSS-toggled, never remounted */}
      <div className="mt-4 rounded-[1.35rem] border border-stone-200/90 bg-white p-4 dark:border-white/[0.07] dark:bg-[#12151a]">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-stone-800 dark:text-white/85">
            {writingBundle
              ? t("research.writing.contentTitle")
              : t("research.polish.pastePlaceholder")}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className={
                writingBundle
                  ? "hidden"
                  : "inline-flex h-8 items-center gap-1.5 rounded-lg bg-lime-800 px-2.5 text-[11px] font-medium text-white dark:bg-lime-400 dark:text-stone-950"
              }
            >
              <IconFileUpload size={14} />
              {t("research.polish.uploadDraft")}
            </button>
            <span
              className={
                writingBundle
                  ? "inline text-[10px] uppercase tracking-wide text-stone-600 dark:text-white/65"
                  : "hidden"
              }
            >
              {writingBundle?.mode || "polish"}
              {writingBundle?.section ? ` · ${writingBundle.section}` : ""}
            </span>
            <WordLimitControls
              wordLimit={wordLimit}
              onChange={setWordLimit}
              proseCount={proseCount}
              proseUnit={proseUnit}
              showCounter
              counterOnly
            />
          </div>
        </div>
        <p
          className={
            writingBundle
              ? "hidden"
              : "mb-2 block text-[11px] text-stone-600 dark:text-white/65"
          }
        >
          {t("research.polish.emptyHint")}
        </p>
        <textarea
          ref={proseRef}
          aria-label={t("research.writing.contentTitle")}
          value={localProse}
          onChange={e => onProseChange(e.target.value)}
          onBlur={() => {
            if (writingBundle) flushProseToSession()
          }}
          rows={14}
          placeholder={t("research.polish.pastePlaceholder")}
          className="w-full resize-y rounded-2xl border border-stone-200 bg-[#fafaf8] px-4 py-3 font-serif text-[14px] leading-7 outline-none focus:ring-2 focus:ring-lime-700/25 dark:border-white/10 dark:bg-black/20 dark:text-white/90"
        />
        <div
          className={
            writingBundle && !pastedDraft
              ? "hidden"
              : "mt-2 flex flex-wrap items-center justify-end gap-2"
          }
        >
          {writingBundle && pastedDraft ? (
            <span className="text-xs text-stone-600 dark:text-white/70">
              {zh
                ? "另有尚未载入的粘贴稿。载入前会保存当前版本。"
                : "A pasted draft is waiting. Loading it saves a copy of this version first."}
            </span>
          ) : null}
          <button
            type="button"
            disabled={!pastedDraft.trim() || writingLoading}
            onClick={seedDraftFromPaste}
            className="inline-flex h-9 items-center rounded-xl border border-stone-300 px-3 text-xs font-medium text-stone-700 disabled:opacity-40 dark:border-white/15 dark:text-white/70"
          >
            {t("research.polish.usePaste")}
          </button>
        </div>
        {diffs.length > 0 && reviewable ? (
          <p className="mt-2 text-xs text-stone-600 dark:text-white/70">
            {zh
              ? "下方可逐项核对建议。直接编辑正文会清除本轮建议，之前的版本仍可恢复。"
              : "Review suggestions below. Editing the draft clears this proposal. Earlier versions remain available."}
          </p>
        ) : null}
      </div>

      <div className="mt-4 space-y-3 rounded-3xl border border-stone-200/90 bg-white/90 p-4 dark:border-white/[0.08] dark:bg-[#12151a]/90">
        <div className="flex flex-wrap gap-1.5">
          {POLISH_WRITING_MODES.map(m => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                mode === m
                  ? "bg-lime-800 text-white dark:bg-lime-400 dark:text-stone-950"
                  : "border border-stone-200 bg-white text-stone-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/55"
              }`}
            >
              {t(`research.writing.modes.${m}`)}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-stone-600 dark:text-white/55">
          <label className="inline-flex items-center gap-1.5">
            {t("research.writing.publication")}
            <select
              value={publicationMode}
              onChange={e =>
                setPublicationMode(e.target.value as typeof publicationMode)
              }
              className="rounded-lg border border-stone-200 bg-white px-2 py-1 dark:border-white/10 dark:bg-black/20"
            >
              <option value="draft">{t("research.writing.draftMode")}</option>
              <option value="final">{t("research.writing.finalMode")}</option>
            </select>
          </label>
          <label className="inline-flex items-center gap-1.5">
            {t("research.writing.style")}
            <select
              value={styleTier}
              onChange={e => setStyleTier(e.target.value as typeof styleTier)}
              className="rounded-lg border border-stone-200 bg-white px-2 py-1 dark:border-white/10 dark:bg-black/20"
            >
              <option value="academic">
                {t("research.writing.styles.academic")}
              </option>
              <option value="ml_conference">
                {t("research.writing.styles.ml_conference")}
              </option>
              <option value="nature_like">
                {t("research.writing.styles.nature_like")}
              </option>
            </select>
          </label>
          <label className="inline-flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={forceEnglish}
              onChange={e => setForceEnglish(e.target.checked)}
            />
            {t("research.writing.forceEnglish")}
          </label>
          <WordLimitControls
            wordLimit={wordLimit}
            onChange={setWordLimit}
            proseCount={proseCount}
            proseUnit={proseUnit}
          />
        </div>

        <div
          className={
            mode === "revise_feedback"
              ? "block space-y-2 rounded-2xl border border-lime-600/20 bg-lime-500/[0.05] p-3"
              : "hidden"
          }
        >
          <div className="text-[11px] font-semibold uppercase tracking-wide text-lime-800 dark:text-lime-200">
            {t("research.writing.feedbackTitle")}
          </div>
          <textarea
            value={commentsRaw}
            aria-label={t("research.writing.feedbackTitle")}
            onChange={e => setCommentsRaw(e.target.value)}
            rows={4}
            placeholder={t("research.writing.feedbackPlaceholder")}
            className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-lime-700/25 dark:border-white/10 dark:bg-black/20 dark:text-white/85"
          />
          <button
            type="button"
            onClick={parseComments}
            disabled={!commentsRaw.trim() || !writingBundle}
            className="rounded-lg border border-stone-300 px-3 py-1.5 text-[11px] dark:border-white/15"
          >
            {t("research.writing.parseComments")}
          </button>
          {confirmedComments.length > 0 ? (
            <button
              type="button"
              onClick={importConfirmedComments}
              className="ml-2 rounded-lg border border-lime-700/30 px-3 py-1.5 text-[11px] text-lime-800 dark:text-lime-200"
            >
              {zh
                ? "使用本稿已确认的审稿意见"
                : "Use confirmed feedback for this draft"}{" "}
              · {confirmedComments.length}
            </button>
          ) : null}
          {!comments.length && commentsRaw.trim() ? (
            <p className="text-xs text-stone-600 dark:text-white/70">
              {zh
                ? "请为当前稿件重新解析意见。"
                : "Parse the comments for this draft before revising."}
            </p>
          ) : null}
          {comments.length > 0 ? (
            <ul className="mt-2 space-y-1.5">
              {comments.map(c => (
                <li
                  key={c.id}
                  className="rounded-lg border border-stone-200/80 bg-white px-2.5 py-1.5 text-[11px] dark:border-white/10 dark:bg-white/[0.03]"
                >
                  <span className="font-mono text-lime-800 dark:text-lime-300">
                    {c.id}
                  </span>{" "}
                  <span className="text-stone-600 dark:text-white/65">
                    {zh ? "待改稿" : "Selected for revision"}
                  </span>
                  <div className="mt-0.5 text-stone-700 dark:text-white/70">
                    {c.text}
                  </div>
                  {c.action ? (
                    <div className="mt-0.5 text-stone-600 dark:text-white/65">
                      →{c.action}
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div
          className={
            mode === "revise_scoped"
              ? "block space-y-2 rounded-2xl border border-lime-600/20 bg-lime-500/[0.05] p-3"
              : "hidden"
          }
        >
          <div className="text-[11px] font-semibold uppercase tracking-wide text-lime-800 dark:text-lime-200">
            {t("research.writing.scopedTitle")}
          </div>
          <p className="text-[11px] text-stone-600 dark:text-white/65">
            {t("research.writing.scopedHint")}
          </p>
          <button
            type="button"
            onClick={captureSelection}
            className="rounded-lg border border-stone-300 px-3 py-1.5 text-[11px] dark:border-white/15"
          >
            {t("research.writing.captureSelection")}
          </button>
          <textarea
            value={scopedTarget}
            aria-label={t("research.writing.targetPlaceholder")}
            onChange={e => setScopedTarget(e.target.value)}
            rows={3}
            placeholder={t("research.writing.targetPlaceholder")}
            className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs outline-none dark:border-white/10 dark:bg-black/20 dark:text-white/85"
          />
          <textarea
            value={scopedInstruction}
            aria-label={t("research.writing.instructionPlaceholder")}
            onChange={e => setScopedInstruction(e.target.value)}
            rows={2}
            placeholder={t("research.writing.instructionPlaceholder")}
            className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs outline-none dark:border-white/10 dark:bg-black/20 dark:text-white/85"
          />
          <label className="inline-flex items-center gap-1.5 text-[11px] text-stone-600 dark:text-white/55">
            <input
              type="checkbox"
              checked={preserveClaims}
              onChange={e => setPreserveClaims(e.target.checked)}
            />
            {t("research.writing.preserveClaims")}
          </label>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-3">
          <p className="min-w-0 flex-1 text-[11px] text-stone-600 dark:text-white/65">
            {publicationMode === "final"
              ? t("research.writing.finalHint")
              : t("research.writing.draftHint")}
            {!hasExperimentResults
              ? ` · ${t("research.writing.noResultsHint")}`
              : ""}
          </p>

          <button
            type="button"
            disabled={
              writingLoading ||
              !writingBundle ||
              !localProse.trim() ||
              (mode === "revise_feedback" && !comments.length) ||
              (mode === "revise_scoped" && !scopedInstruction.trim())
            }
            onClick={runGenerate}
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-lime-800 px-4 text-sm font-medium text-white disabled:opacity-50 dark:bg-lime-400 dark:text-stone-950"
          >
            {writingLoading ? (
              <IconLoader2 size={16} className="animate-spin" />
            ) : (
              <IconSparkles size={16} />
            )}
            {writingLoading
              ? t("research.polish.running")
              : t("research.polish.generate")}
          </button>
        </div>
      </div>

      {writingError ? (
        <div
          role="alert"
          className="mt-4 rounded-2xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300"
        >
          {writingError}
        </div>
      ) : null}

      <div
        className={
          showCompare
            ? "mt-4 block space-y-3 rounded-3xl border border-stone-200/90 bg-white/90 p-4 dark:border-white/[0.08] dark:bg-[#12151a]/90"
            : "hidden"
        }
      >
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="inline-flex items-center gap-1.5">
            A
            <select
              value={compareA}
              onChange={e => setCompareA(e.target.value)}
              className="rounded-lg border border-stone-200 bg-white px-2 py-1 dark:border-white/10 dark:bg-black/20"
            >
              <option value="current">
                {t("research.writing.versionCurrent")}
              </option>
              {history.map(h => (
                <option key={h.id} value={h.id}>
                  {h.label}
                </option>
              ))}
            </select>
          </label>
          <label className="inline-flex items-center gap-1.5">
            B
            <select
              value={compareB}
              onChange={e => setCompareB(e.target.value)}
              className="rounded-lg border border-stone-200 bg-white px-2 py-1 dark:border-white/10 dark:bg-black/20"
            >
              <option value="current">
                {t("research.writing.versionCurrent")}
              </option>
              {history.map(h => (
                <option key={h.id} value={h.id}>
                  {h.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="grid gap-3 pane-md:grid-cols-2">
          <div className="rounded-xl border border-stone-200 p-3 dark:border-white/10">
            <div className="mb-2 text-[10px] font-semibold uppercase text-stone-600 dark:text-white/65">
              A
            </div>
            <pre className="max-h-72 overflow-auto whitespace-pre-wrap font-serif text-[12px] leading-6 text-stone-700 dark:text-white/70">
              {bundleA?.content || t("research.writing.compareEmpty")}
            </pre>
          </div>
          <div className="rounded-xl border border-stone-200 p-3 dark:border-white/10">
            <div className="mb-2 text-[10px] font-semibold uppercase text-stone-600 dark:text-white/65">
              B
            </div>
            <pre className="max-h-72 overflow-auto whitespace-pre-wrap font-serif text-[12px] leading-6 text-stone-700 dark:text-white/70">
              {bundleB?.content || t("research.writing.compareEmpty")}
            </pre>
          </div>
        </div>
        {history.length > 0 ? (
          <ul className="flex flex-wrap gap-1.5">
            {history.map(h => (
              <li key={h.id}>
                <button
                  type="button"
                  onClick={() => restoreVersion(h.id)}
                  className="rounded-full border border-stone-200 px-2.5 py-1 text-[10px] text-stone-600 hover:border-lime-600/40 dark:border-white/10 dark:text-white/55"
                >
                  {t("research.writing.restore")} · {h.label}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[11px] text-stone-600 dark:text-white/65">
            {t("research.writing.historyEmpty")}
          </p>
        )}
      </div>

      <div
        className={
          writingBundle
            ? "mt-5 grid gap-4 pane-lg:grid-cols-[minmax(0,1fr)_280px]"
            : "hidden"
        }
      >
        <div className="min-w-0 space-y-4 [container-type:inline-size]">
          {diffs.length > 0 ? (
            <section className="rounded-[1.35rem] border border-stone-200/90 bg-white p-4 dark:border-white/[0.07] dark:bg-[#12151a]">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-stone-800 dark:text-white/85">
                  {t("research.writing.diffsTitle")}
                </h2>
                <span
                  role="status"
                  className="text-xs text-stone-600 dark:text-white/70"
                >
                  {pendingCount} / {diffs.length} {zh ? "待确认" : "pending"}
                </span>
              </div>
              <p className="mb-3 text-xs leading-5 text-stone-600 dark:text-white/70">
                {reviewable
                  ? zh
                    ? "核对主张强度、适用范围、数字和出处。只有接受的改动会写入正文。"
                    : "Check the claim, scope, figures and sources. Only accepted edits enter the draft."
                  : zh
                    ? "无法核对原稿版本。请从历史恢复原稿或重新生成建议。"
                    : "The source version is unavailable. Restore an earlier draft or request new suggestions."}
              </p>
              <ol className="space-y-3">
                {diffs.map((d, i) => {
                  const risks = polishRisks(d, writingBundle?.polishBase)
                  const status =
                    d.accepted == null
                      ? zh
                        ? "待确认"
                        : "Pending"
                      : d.accepted
                        ? zh
                          ? "已接受"
                          : "Accepted"
                        : zh
                          ? "已拒绝"
                          : "Rejected"
                  return (
                    <li
                      key={i}
                      className="rounded-xl border border-stone-200 p-3 text-xs [overflow-wrap:anywhere] dark:border-white/10"
                    >
                      <div className="mb-2 flex flex-wrap items-center gap-2 text-stone-600 dark:text-white/70">
                        <span className="font-semibold">
                          #{i + 1} · {status}
                        </span>
                        {d.commentId ? (
                          <span className="font-mono text-lime-800 dark:text-lime-300">
                            {d.commentId}
                          </span>
                        ) : null}
                        {risks.numbers || risks.citations ? (
                          <span className="rounded-md bg-amber-500/10 px-2 py-1 font-medium text-amber-900 dark:text-amber-200">
                            {[
                              risks.numbers &&
                                (zh ? "数字变化" : "Numbers changed"),
                              risks.citations &&
                                (zh ? "引用变化" : "References changed")
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        ) : null}
                      </div>
                      <p className="mb-2 text-stone-600 dark:text-white/70">
                        {d.reason}
                      </p>
                      <div className="grid gap-2 pane-sm:grid-cols-2">
                        <div className="rounded-lg bg-rose-500/5 p-2 text-rose-900 dark:text-rose-200">
                          <div className="mb-1 text-[11px] font-semibold">
                            {zh ? "原文" : "Original"}
                          </div>
                          <div className="max-h-80 overflow-auto whitespace-pre-wrap leading-5">
                            {d.before}
                          </div>
                        </div>
                        <div className="rounded-lg bg-emerald-500/5 p-2 text-emerald-900 dark:text-emerald-200">
                          <div className="mb-1 text-[11px] font-semibold">
                            {zh ? "建议" : "Proposed"}
                          </div>
                          <div className="max-h-80 overflow-auto whitespace-pre-wrap leading-5">
                            {d.after || (zh ? "删除此段" : "Delete passage")}
                          </div>
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={
                            !reviewable || writingLoading || d.accepted === true
                          }
                          onClick={() => setDiffAccepted(i, true)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs text-white disabled:opacity-40"
                        >
                          <IconCheck size={12} />
                          {t("research.writing.acceptDiff")}
                        </button>
                        <button
                          type="button"
                          disabled={
                            !reviewable ||
                            writingLoading ||
                            d.accepted === false
                          }
                          onClick={() => setDiffAccepted(i, false)}
                          className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs text-stone-600 disabled:opacity-40 dark:border-white/10 dark:text-white/75"
                        >
                          <IconX size={12} />
                          {t("research.writing.rejectDiff")}
                        </button>
                        {d.accepted != null && reviewable ? (
                          <button
                            type="button"
                            disabled={writingLoading}
                            className="rounded-lg px-2.5 py-1.5 text-xs text-lime-800 hover:bg-lime-500/10 dark:text-lime-300"
                            onClick={() => setDiffAccepted(i)}
                          >
                            {zh ? "撤销决定" : "Undo decision"}
                          </button>
                        ) : null}
                      </div>
                    </li>
                  )
                })}
              </ol>
            </section>
          ) : null}
          {responses.length > 0 ? (
            <section className="rounded-[1.35rem] border border-stone-200/90 bg-white p-4 dark:border-white/[0.07] dark:bg-[#12151a]">
              <h2 className="text-sm font-semibold text-stone-800 dark:text-white/85">
                {zh ? "逐条回复与修改记录" : "Responses and edits"}
              </h2>
              <ul className="mt-3 space-y-3">
                {responses.map(r => (
                  <li
                    key={r.id}
                    className="space-y-1 text-xs leading-5 [overflow-wrap:anywhere]"
                  >
                    <div className="font-semibold text-lime-800 dark:text-lime-300">
                      {r.id} ·{" "}
                      {r.status === "applied"
                        ? zh
                          ? "已应用"
                          : "Applied"
                        : r.status === "skipped"
                          ? zh
                            ? "已跳过"
                            : "Skipped"
                          : zh
                            ? "待处理"
                            : "Pending"}
                      {r.stance
                        ? " · " +
                          (zh
                            ? {
                                agree: "同意",
                                partial: "部分同意",
                                disagree: "不同意"
                              }[r.stance]
                            : r.stance)
                        : null}
                    </div>
                    <p>{r.text}</p>
                    <p className="text-stone-600 dark:text-white/70">
                      {r.action ||
                        (zh
                          ? "请作者核对，没有对应的修改计划。"
                          : "No proposed action. Check this point manually.")}
                    </p>
                    {!diffs.some(d => d.commentId === r.id) ? (
                      <button
                        type="button"
                        disabled={writingLoading}
                        className="rounded-lg border border-stone-200 px-2.5 py-1 dark:border-white/10"
                        onClick={() => skipResponse(r.id)}
                      >
                        {r.status === "skipped"
                          ? zh
                            ? "撤销跳过"
                            : "Undo skip"
                          : zh
                            ? "跳过此意见"
                            : "Skip this comment"}
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>

        <aside className="space-y-4">
          {writingBundle ? <CitationPanel bundle={writingBundle} /> : null}
          <div className="rounded-[1.35rem] border border-stone-200/90 bg-white p-4 dark:border-white/[0.07] dark:bg-[#12151a]">
            <h2 className="mb-2 text-sm font-semibold text-stone-800 dark:text-white/85">
              {t("research.writing.gatesTitle")}
            </h2>
            <ul className="space-y-1.5">
              {(writingBundle?.gates || []).map((g, i) => (
                <li
                  key={`${g.id}-${i}`}
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] ${gateTone(g.severity)}`}
                >
                  <span className="font-semibold">{g.severity}</span> ·{" "}
                  {g.message}
                  {g.fixHint ? <p className="mt-1">{g.fixHint}</p> : null}
                </li>
              ))}
            </ul>
          </div>

          {history.length > 0 ? (
            <div className="rounded-[1.35rem] border border-stone-200/90 bg-white p-4 dark:border-white/[0.07] dark:bg-[#12151a]">
              <h2 className="mb-2 text-sm font-semibold text-stone-800 dark:text-white/85">
                {t("research.writing.historyTitle")}
              </h2>
              <ul className="space-y-1">
                {history.slice(0, 8).map(h => (
                  <li key={h.id}>
                    <button
                      type="button"
                      onClick={() => restoreVersion(h.id)}
                      className="w-full rounded-lg px-2 py-1.5 text-left text-[11px] text-stone-600 hover:bg-stone-50 dark:text-white/55 dark:hover:bg-white/[0.04]"
                    >
                      {h.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </aside>
      </div>
    </ModulePageShell>
  )
}
