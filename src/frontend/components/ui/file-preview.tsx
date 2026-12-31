import { Tables } from "@/supabase/types"
import { ChatFile, MessageImage } from "@/types"
import { IconFileFilled, IconX } from "@tabler/icons-react"
import { useTranslation } from "react-i18next"
import Image from "next/image"
import { FC } from "react"
import { DrawingCanvas } from "../utility/drawing-canvas"
import { Dialog, DialogContent, DialogTitle, DialogClose } from "./dialog"

interface FilePreviewProps {
  type: "image" | "file" | "file_item"
  item: ChatFile | MessageImage | Tables<"file_items">
  allowAnnotation?: boolean
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
}

export const FilePreview: FC<FilePreviewProps> = ({
  type,
  item,
  allowAnnotation = false,
  isOpen,
  onOpenChange
}) => {
  const { t } = useTranslation()
  const title = t("research.ui.files.preview")
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent
        className="workspace-settings w-[min(92vw,920px)] max-w-none overflow-auto rounded-2xl"
        aria-describedby={undefined}
      >
        <div className="flex items-center justify-between">
          <DialogTitle>{title}</DialogTitle>
          <DialogClose
            className="workspace-icon"
            aria-label={t("research.ui.close")}
          >
            <IconX size={19} aria-hidden="true" />
          </DialogClose>
        </div>
        {(() => {
          if (type === "image") {
            const imageItem = item as MessageImage

            return allowAnnotation && imageItem.file ? (
              <DrawingCanvas
                imageItem={imageItem}
                onSave={() => onOpenChange(false)}
              />
            ) : (
              <Image
                className="mx-auto size-auto rounded"
                src={imageItem.base64 || imageItem.url}
                alt={title}
                width={2000}
                height={2000}
                style={{
                  maxHeight: "67vh",
                  maxWidth: "100%"
                }}
              />
            )
          } else if (type === "file_item") {
            const fileItem = item as Tables<"file_items">
            return (
              <div className="max-h-[60dvh] min-w-0 overflow-auto whitespace-pre-wrap rounded-xl bg-background p-4 text-primary [overflow-wrap:anywhere]">
                <div>{fileItem.content}</div>
              </div>
            )
          } else if (type === "file") {
            return (
              <div className="rounded bg-blue-500 p-2">
                <IconFileFilled />
              </div>
            )
          }
        })()}
      </DialogContent>
    </Dialog>
  )
}
