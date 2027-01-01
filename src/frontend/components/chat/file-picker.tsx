import { ChatbotUIContext } from "@/context/context"
import { Tables } from "@/supabase/types"
import { IconBooks } from "@tabler/icons-react"
import { FC, useContext } from "react"
import { useTranslation } from "react-i18next"
import { FileIcon } from "../ui/file-icon"

interface FilePickerProps {
  isOpen: boolean
  searchQuery: string
  onOpenChange: (isOpen: boolean) => void
  selectedFileIds: string[]
  selectedCollectionIds: string[]
  onSelectFile: (file: Tables<"files">) => void
  onSelectCollection: (collection: Tables<"collections">) => void
}

export const FilePicker: FC<FilePickerProps> = ({
  isOpen,
  searchQuery,
  onOpenChange,
  selectedFileIds,
  selectedCollectionIds,
  onSelectFile,
  onSelectCollection
}) => {
  const { files, collections } = useContext(ChatbotUIContext)

  const { t } = useTranslation()
  if (!isOpen) return null

  const filteredFiles = files.filter(
    file =>
      file.name.toLowerCase().includes(searchQuery.toLowerCase()) &&
      !selectedFileIds.includes(file.id)
  )

  const filteredCollections = collections.filter(
    collection =>
      collection.name.toLowerCase().includes(searchQuery.toLowerCase()) &&
      !selectedCollectionIds.includes(collection.id)
  )

  const options: (Tables<"files"> | Tables<"collections">)[] = [
    ...filteredFiles,
    ...filteredCollections
  ]

  return (
    <div
      id="chat-file-options"
      role="group"
      aria-label={t("research.ui.files.picker")}
      className="flex flex-col gap-1 rounded-xl border bg-background p-2 text-sm"
    >
      {!options.length && (
        <p
          role="status"
          className="px-2 py-3 text-center text-muted-foreground"
        >
          {t("research.ui.files.noMatch")}
        </p>
      )}
      {options.map((item, index) => (
        <button
          type="button"
          key={item.id}
          className="flex min-w-0 items-center gap-3 rounded-lg p-2 text-left hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
          title={item.name}
          onClick={() => {
            if ("type" in item) onSelectFile(item)
            else onSelectCollection(item)
            onOpenChange(false)
          }}
          onKeyDown={event => {
            if (event.key === "Escape" || event.key === "Backspace") {
              event.preventDefault()
              event.stopPropagation()
              onOpenChange(false)
              return
            }
            const key = event.key
            if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(key)) return
            event.preventDefault()
            const next =
              key === "Home"
                ? 0
                : key === "End"
                  ? options.length - 1
                  : (index + (key === "ArrowUp" ? -1 : 1) + options.length) %
                    options.length
            event.currentTarget.parentElement
              ?.querySelectorAll("button")
              [next]?.focus()
          }}
        >
          <span className="shrink-0" aria-hidden="true">
            {"type" in item ? (
              <FileIcon type={item.type} size={25} />
            ) : (
              <IconBooks size={25} />
            )}
          </span>
          <span className="min-w-0">
            <span className="block truncate font-medium">{item.name}</span>
            {item.description && (
              <span className="block truncate text-xs opacity-80">
                {item.description}
              </span>
            )}
          </span>
        </button>
      ))}
    </div>
  )
}
