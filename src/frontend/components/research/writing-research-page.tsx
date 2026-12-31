"use client"

import { moduleAccent } from "@/lib/research-module-accents"
import { RESEARCH_DOC_ACCEPT } from "@/lib/research-uploads"
import { DRAFT_WRITING_MODES, WRITING_SECTIONS } from "@/lib/writing-types"
import {
  IconFileText,
  IconFileUpload,
  IconLoader2,
  IconSparkles,
  IconX
} from "@tabler/icons-react"
import { type FC, useState } from "react"
import { ModuleExportActions, ModulePageHeader } from "./module-export-actions"
import { ModulePageShell } from "./module-page-shell"
import { useWritingWorkspace } from "./use-writing-workspace"
import { CitationPanel } from "./citation-panel"
import { bindCitationSource } from "@/lib/research-citations"
import { WordLimitControls } from "./word-limit-controls"

/** From-scratch paper drafting: outline / section / intro / nature-style. */
export const WritingResearchPage: FC = () => {
  const w = useWritingWorkspace("outline")
  const {
    t,
    locale,
    writingBundle,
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
    hasExperimentResults,
    observations,
    addObservation,
    removeObservation,
    history,
    restoreVersion,
    saveSnapshot,
    onPickFiles,
    importContextBlurb,
    runGenerate,
    exportMarkdown,
    exportJson,
    gateTone
  } = w
  const accent = moduleAccent("writing")
  const zh = locale === "zh"
  const [selectedSource, setSelectedSource] = useState("")
  const [quote, setQuote] = useState("")
  const observation =
    observations.find(row => row.source === selectedSource) ?? observations[0]
  const canAddQuote =
    quote.trim() &&
    observation?.text.includes(quote.trim()) &&
    !writingBundle?.evidenceMap?.some(
      e => e.source === observation.source && e.quote === quote.trim()
    )

  return (
    <ModulePageShell>
      <ModulePageHeader
        moduleId="writing"
        badge={
          <span
            aria-hidden="true"
            className={`module-symbol ${accent.badge}`}
            title={t("research.writing.badge")}
          >
            <IconFileText size={21} stroke={1.7} />
          </span>
        }
        title={t("research.writing.title")}
        hasResults={Boolean(writingBundle)}
        subtitle={t("research.writing.subtitle")}
        actions={
          <ModuleExportActions
            onExportMd={exportMarkdown}
            onExportJson={exportJson}
            disabled={!writingBundle}
          />
        }
      />

      <div className="research-card mt-5 p-3">
        <label className="research-label" htmlFor="research-writing-seed">
          {t("research.ui.writingSeed")}
        </label>
        <textarea
          id="research-writing-seed"
          value={materials}
          onChange={e => setMaterials(e.target.value)}
          rows={3}
          placeholder={t("research.writing.materialsPlaceholder")}
          className="w-full resize-y rounded-2xl border border-stone-200 bg-[var(--field)] px-4 py-3 text-sm outline-none ring-fuchsia-700/30 placeholder:text-stone-600 focus:ring-2 dark:border-white/10 dark:bg-black/20 dark:text-white/90 dark:placeholder:text-white/60"
        />
        {files.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {files.map((f, i) => (
              <span
                key={`${f.name}-${i}`}
                className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-white px-2.5 py-1 text-xs text-stone-600 dark:border-white/10 dark:bg-white/5"
              >
                {f.name}
                <button
                  type="button"
                  aria-label={(zh ? "移除 " : "Remove ") + f.name}
                  onClick={() =>
                    setFiles(prev => prev.filter((_, j) => j !== i))
                  }
                >
                  <IconX size={12} />
                </button>
              </span>
            ))}
          </div>
        ) : null}
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-dashed border-stone-300 px-3 text-xs text-stone-600 dark:border-white/15 dark:text-white/70"
          >
            <IconFileUpload size={14} />
            {t("research.writing.upload")}
          </button>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept={RESEARCH_DOC_ACCEPT}
            className="hidden"
            onChange={e => onPickFiles(e.target.files)}
          />
          <button
            type="button"
            onClick={importContextBlurb}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-stone-300 px-3 text-xs text-stone-600 dark:border-white/15 dark:text-white/70"
          >
            {t("research.writing.importContext")}
          </button>
        </div>
      </div>

      <div className="research-card mt-4 space-y-3 p-4">
        <div
          className="flex flex-wrap gap-1.5"
          role="group"
          aria-label={t("research.ui.writingMode")}
        >
          <span className="research-label w-full">
            {t("research.ui.writingMode")}
          </span>
          {DRAFT_WRITING_MODES.map(m => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                mode === m
                  ? "research-selected"
                  : "border border-stone-200 bg-white text-stone-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-white/70"
              }`}
            >
              {t(`research.writing.modes.${m}`)}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-stone-600 dark:text-white/70">
          {(mode === "draft_section" || mode === "nature_style") && (
            <label className="inline-flex items-center gap-1.5">
              {t("research.writing.section")}
              <select
                value={section}
                onChange={e => setSection(e.target.value)}
                className="rounded-lg border border-stone-200 bg-white px-2 py-1 dark:border-white/10 dark:bg-black/20"
              >
                {WRITING_SECTIONS.map(s => (
                  <option key={s} value={s}>
                    {t(`research.writing.sections.${s}`)}
                  </option>
                ))}
              </select>
            </label>
          )}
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

        <div className="flex flex-wrap items-end justify-between gap-3">
          <p className="min-w-0 flex-1 text-xs text-stone-600 dark:text-white/65">
            {publicationMode === "final"
              ? t("research.writing.finalHint")
              : t("research.writing.draftHint")}
            {!hasExperimentResults
              ? ` · ${t("research.writing.noResultsHint")}`
              : ""}
          </p>

          <button
            type="button"
            disabled={writingLoading}
            onClick={runGenerate}
            className="research-primary inline-flex h-10 shrink-0 items-center gap-2 px-4 text-sm font-medium disabled:opacity-50"
          >
            {writingLoading ? (
              <IconLoader2 size={16} className="animate-spin" />
            ) : (
              <IconSparkles size={16} />
            )}
            {writingLoading
              ? t("research.writing.running")
              : t("research.writing.generate")}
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

      {writingBundle ? (
        <div
          id="research-output-writing"
          tabIndex={-1}
          role="region"
          aria-label={t("research.ui.jump.writing")}
          className="mt-5 grid gap-4 pane-lg:grid-cols-[minmax(0,1fr)_280px]"
        >
          <div className="research-panel rounded-[1.35rem] p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-stone-800 dark:text-white/85">
                {t("research.writing.contentTitle")}
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs uppercase tracking-wide text-stone-600 dark:text-white/65">
                  {t("research.writing.modes." + writingBundle.mode, {
                    defaultValue: writingBundle.mode
                  })}
                  {writingBundle.section
                    ? ` · ${t("research.writing.sections." + writingBundle.section, { defaultValue: writingBundle.section })}`
                    : ""}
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
            <textarea
              ref={proseRef}
              aria-label={t("research.writing.contentTitle")}
              value={localProse}
              onChange={e => onProseChange(e.target.value)}
              onBlur={() => flushProseToSession()}
              rows={18}
              className="w-full resize-y rounded-2xl border border-stone-200 bg-[var(--field)] px-4 py-3 font-serif text-[14px] leading-7 outline-none focus:ring-2 focus:ring-fuchsia-700/30 dark:border-white/10 dark:bg-black/20 dark:text-white/90"
            />
            <details className="mt-2 text-xs text-stone-600 dark:text-white/60">
              <summary className="cursor-pointer">
                {t("research.writing.historyTitle")} ({history.length})
              </summary>
              <button
                type="button"
                onClick={saveSnapshot}
                className="my-2 underline"
              >
                {t("research.writing.saveVersion")}
              </button>
              {history.map(version => (
                <div
                  key={version.id}
                  className="flex items-center justify-between gap-2 border-t py-2 dark:border-white/10"
                >
                  <span className="truncate">
                    {version.label} · {version.bundle.content.slice(0, 64)}
                  </span>
                  <button
                    type="button"
                    className="shrink-0 underline"
                    onClick={() => restoreVersion(version.id)}
                  >
                    {t("research.writing.restore")}
                  </button>
                </div>
              ))}
            </details>
          </div>

          <aside className="space-y-4">
            <CitationPanel
              bundle={writingBundle}
              onBind={
                writingLoading
                  ? undefined
                  : source => {
                      const previous = flushProseToSession()
                      if (!previous) return
                      w.commitBundle(bindCitationSource(previous, source), {
                        previous,
                        previousLabel: zh
                          ? "更新引用前"
                          : "Before source update",
                        snapshot: true,
                        label: zh ? "核对引用" : "Checked source"
                      })
                    }
              }
            />
            <div className="research-panel rounded-[1.35rem] p-4">
              <h2 className="mb-2 text-sm font-semibold text-stone-800 dark:text-white/85">
                {t("research.writing.evidenceTitle")}
              </h2>
              {(writingBundle.evidenceMap || []).length === 0 ? (
                <p className="text-xs text-stone-600 dark:text-white/65">
                  {t("research.writing.evidenceEmpty")}
                </p>
              ) : (
                <ul className="space-y-2">
                  {(writingBundle.evidenceMap || []).map((e, index) => (
                    <li
                      key={e.id + "-" + index}
                      className="rounded-xl border border-fuchsia-800/10 bg-fuchsia-700/[0.04] p-2.5 text-xs dark:border-fuchsia-400/15"
                    >
                      <div className="font-mono text-xs text-fuchsia-800 dark:text-fuchsia-300">
                        {e.id} · {e.level}
                      </div>
                      <div className="mt-0.5 font-medium text-stone-800 dark:text-white/80">
                        {e.source}
                      </div>
                      <div className="mt-1 text-stone-600 dark:text-white/65">
                        {e.supports}
                      </div>
                      {e.cannotSupport ? (
                        <div className="mt-1 text-stone-600 dark:text-white/65">
                          {zh ? "无法支持 · " : "Does not support · "}
                          {e.cannotSupport}
                        </div>
                      ) : null}
                      {e.quote ? (
                        <blockquote className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap break-words border-l-2 pl-2">
                          {e.quote}
                        </blockquote>
                      ) : null}
                      {/^(log|table):\d+$/i.test(e.source) ? (
                        <button
                          type="button"
                          className="mt-2 underline"
                          onClick={() => removeObservation(index)}
                        >
                          {zh ? "移除此摘录" : "Remove excerpt"}
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
              {observation ? (
                <details className="mt-3 text-xs text-stone-600 dark:text-white/65">
                  <summary className="cursor-pointer">
                    {zh
                      ? "核对并添加实验摘录"
                      : "Check and add an experiment excerpt"}
                  </summary>
                  <select
                    aria-label={
                      zh ? "已附实验材料" : "Attached experiment source"
                    }
                    className="my-2 rounded border p-1 dark:bg-black/20"
                    value={observation.source}
                    onChange={e => {
                      setSelectedSource(e.target.value)
                      setQuote("")
                    }}
                  >
                    {observations.map(item => (
                      <option key={item.source} value={item.source}>
                        {item.source}
                      </option>
                    ))}
                  </select>
                  <pre className="max-h-36 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-stone-100 p-2 dark:bg-white/5">
                    {observation.text}
                  </pre>
                  <label className="mt-2 block">
                    {zh
                      ? "复制上方原文，保留指标名称与单位。"
                      : "Copy the exact metric and units from the source above."}
                    <textarea
                      rows={2}
                      className="mt-1 w-full rounded border p-2 dark:bg-black/20"
                      value={quote}
                      onChange={e => setQuote(e.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    className="underline disabled:opacity-50"
                    disabled={!canAddQuote}
                    onClick={() => {
                      addObservation(observation.source, quote.trim())
                      setQuote("")
                    }}
                  >
                    {zh ? "添加摘录" : "Add excerpt"}
                  </button>
                </details>
              ) : null}
            </div>

            <div className="research-panel rounded-[1.35rem] p-4">
              <h2 className="mb-2 text-sm font-semibold text-stone-800 dark:text-white/85">
                {t("research.writing.gatesTitle")}
              </h2>
              <ul className="space-y-1.5">
                {(writingBundle.gates || []).map((g, i) => (
                  <li
                    key={`${g.id}-${i}`}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs ${gateTone(g.severity)}`}
                  >
                    <span className="font-semibold">{g.severity}</span> ·{" "}
                    {g.message}
                    {g.fixHint ? <p className="mt-1">{g.fixHint}</p> : null}
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </div>
      ) : null}
    </ModulePageShell>
  )
}
