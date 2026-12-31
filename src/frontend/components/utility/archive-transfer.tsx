"use client"

import {
  BACKUP_LIMIT,
  MissingArchiveImage,
  OversizeBackup,
  exportArchiveBackup,
  parseArchiveBackup,
  restoreArchiveCopy,
  type ArchiveBackup
} from "@/lib/archive-backup"
import {
  ARCHIVE_ACTIVE_KEY,
  ARCHIVE_IMPORTED,
  ARCHIVE_STORAGE_KEY,
  listArchives
} from "@/lib/research-archive"
import {
  IconBook2,
  IconFileDownload,
  IconFileUpload
} from "@tabler/icons-react"
import { useCallback, useEffect, useId, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Button } from "../ui/button"

function download(blob: Blob) {
  const anchor = document.createElement("a")
  const url = URL.createObjectURL(blob)
  anchor.href = url
  anchor.download = `mentoros-archive-${new Date().toISOString().replace(/[:.]/g, "-")}.json`
  document.body.appendChild(anchor)
  try {
    anchor.click()
  } finally {
    anchor.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}

export function ArchiveTransfer({
  onRestoring
}: {
  onRestoring: (active: boolean) => void
}) {
  const { t } = useTranslation()
  const key = "research.settings.backup."
  // React renders these interpolations as text. Preserve slashes and ampersands
  // in both the displayed date and the title stored for the copy.
  const interpolation = { escapeValue: false }
  const file = useRef<HTMLInputElement>(null)
  const confirmation = useRef<HTMLDivElement>(null)
  const selectId = useId()
  const [choices, setChoices] = useState<
    { id: string; title: string; updatedAt: string }[]
  >([])
  const [selected, setSelected] = useState("")
  const [pending, setPending] = useState<ArchiveBackup | null>(null)
  const [busy, setBusy] = useState(false)
  const [unreadable, setUnreadable] = useState(false)
  const [status, setStatus] = useState("")
  const [failure, setFailure] = useState("")
  useEffect(() => {
    if (pending) confirmation.current?.focus()
  }, [pending])
  const refresh = useCallback(() => {
    try {
      const entries = listArchives().map(({ id, title, updatedAt }) => ({
        id,
        title,
        updatedAt
      }))
      const active = localStorage.getItem(ARCHIVE_ACTIVE_KEY)
      setChoices(entries)
      setSelected(
        prev =>
          entries.find(a => a.id === prev)?.id ??
          entries.find(a => a.id === active)?.id ??
          entries[0]?.id ??
          ""
      )
      setUnreadable(false)
    } catch {
      setChoices([])
      setSelected("")
      setUnreadable(true)
    }
  }, [])
  useEffect(() => {
    refresh()
    const onStore = (event: StorageEvent) => {
      if (!event.key || event.key === ARCHIVE_STORAGE_KEY) refresh()
    }
    window.addEventListener("storage", onStore)
    return () => window.removeEventListener("storage", onStore)
  }, [refresh])

  const start = () => {
    setBusy(true)
    setFailure("")
    setStatus("")
  }
  const exportFile = async () => {
    start()
    try {
      download(await exportArchiveBackup(selected))
      setStatus(t(key + "downloaded"))
    } catch (error) {
      setFailure(
        t(
          key +
            (error instanceof MissingArchiveImage
              ? "missing"
              : error instanceof OversizeBackup
                ? "tooLarge"
                : "exportError")
        )
      )
      refresh()
    } finally {
      setBusy(false)
    }
  }
  const preview = async (input: File | "sample") => {
    start()
    setPending(null)
    try {
      if (input === "sample") {
        // Load the same public fixture as the documentation only on demand.
        // Previewing never writes a record or switches the active archive.
        const sample =
          await import("../../../../docs/examples/mentoros-demo.json")
        setPending(parseArchiveBackup(JSON.stringify(sample.default)))
      } else {
        if (input.size > BACKUP_LIMIT) throw new OversizeBackup()
        setPending(parseArchiveBackup(await input.text()))
      }
    } catch (error) {
      setFailure(
        input === "sample"
          ? t("research.ui.sampleError")
          : t(key + (error instanceof OversizeBackup ? "tooLarge" : "invalid"))
      )
    } finally {
      setBusy(false)
    }
  }
  const restore = async () => {
    if (!pending || busy) return
    start()
    onRestoring(true)
    try {
      const result = await restoreArchiveCopy(
        pending,
        t(key + "copyTitle", { title: pending.title, interpolation })
      )
      setPending(null)
      refresh()
      setSelected(result.id)
      window.dispatchEvent(new Event(ARCHIVE_IMPORTED))
      setStatus(t(key + "restored", { title: result.title, interpolation }))
    } catch {
      setFailure(t(key + "restoreError"))
      refresh()
    } finally {
      setBusy(false)
      onRestoring(false)
    }
  }

  return (
    <div className="space-y-4 text-sm" aria-busy={busy}>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {t(key + "scope")}
      </p>
      {unreadable && <p role="alert">{t("research.archive.storageError")}</p>}
      <section className="space-y-3 rounded-xl border p-3">
        <label className="font-semibold" htmlFor={selectId}>
          {t(key + "select")}
        </label>
        {choices.length ? (
          <>
            <select
              id={selectId}
              className="w-full min-w-0 rounded-md border bg-background p-2"
              value={selected}
              disabled={busy}
              onChange={event => {
                setSelected(event.target.value)
                setStatus("")
                setFailure("")
              }}
            >
              {choices.map(item => (
                <option key={item.id} value={item.id}>
                  {item.title} · {new Date(item.updatedAt).toLocaleString()}
                </option>
              ))}
            </select>
            <Button
              type="button"
              size="sm"
              onClick={exportFile}
              disabled={busy || !selected}
            >
              <IconFileDownload size={16} className="mr-2" />
              {t(key + "download")}
            </Button>
          </>
        ) : (
          !unreadable && (
            <p className="text-xs text-muted-foreground">{t(key + "empty")}</p>
          )
        )}
      </section>
      <section className="space-y-3 rounded-xl border p-3">
        <h3 className="font-semibold">{t(key + "import")}</h3>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {t(key + "safety")}
        </p>
        <input
          hidden
          ref={file}
          type="file"
          accept=".json,application/json"
          aria-label={t(key + "choose")}
          onChange={event => {
            const source = event.target.files?.[0]
            event.target.value = ""
            if (source) void preview(source)
          }}
        />
        <div className="archive-imports">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy || unreadable}
            onClick={() => file.current?.click()}
          >
            <IconFileUpload size={16} aria-hidden="true" />
            {t(key + "choose")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy || unreadable}
            onClick={() => preview("sample")}
          >
            <IconBook2 size={16} aria-hidden="true" />
            {t("research.ui.samplePreview")}
          </Button>
        </div>
        <p className="text-xs leading-relaxed text-stone-500">
          {t("research.ui.sampleHint")}
        </p>
        {pending && (
          <div
            ref={confirmation}
            role="group"
            aria-label={pending.title}
            tabIndex={-1}
            className="archive-confirmation space-y-2"
          >
            <p className="break-words font-medium">{pending.title}</p>
            <p className="text-xs text-muted-foreground">
              {t(key + "summary", {
                interpolation,
                figures: pending.snapshot.figures?.figures.length ?? 0,
                date: new Date(pending.savedAt).toLocaleString()
              })}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                disabled={busy || unreadable}
                onClick={restore}
              >
                {t(key + "confirm")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => {
                  setPending(null)
                  setFailure("")
                }}
              >
                {t("research.settings.cancel")}
              </Button>
            </div>
          </div>
        )}
      </section>
      <div className="break-words text-xs leading-relaxed" role="status">
        {busy ? t(key + "working") : status}
      </div>
      {failure && (
        <p role="alert" className="text-xs text-destructive">
          {failure}
        </p>
      )}
    </div>
  )
}
