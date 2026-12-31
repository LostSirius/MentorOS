import { ChatbotUIContext } from "@/context/context"
import { MessageImage } from "@/types"
import {
  useContext,
  useEffect,
  useRef,
  useState,
  type PointerEvent
} from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

type Point = { x: number; y: number }
type Stroke = { width: number; points: Point[] }

function draw(context: CanvasRenderingContext2D, stroke: Stroke) {
  context.strokeStyle = "#e11d48"
  context.lineWidth = stroke.width
  context.lineJoin = "round"
  context.lineCap = "round"
  context.beginPath()
  context.moveTo(stroke.points[0].x, stroke.points[0].y)
  for (const point of stroke.points) context.lineTo(point.x, point.y)
  context.stroke()
}

/** Edits stay local to the dialog until the user saves this attachment. */
export function DrawingCanvas({
  imageItem,
  onSave
}: {
  imageItem: MessageImage
  onSave: () => void
}) {
  const { t } = useTranslation()
  const { setNewMessageImages } = useContext(ChatbotUIContext)
  const original = useRef<HTMLImageElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const active = useRef<{ pointer: number; stroke: Stroke } | null>(null)
  const history = useRef<Stroke[]>([])
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const image = new Image()
    image.onload = () => {
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext("2d")
      if (!context) return setError("tooLarge")
      context.drawImage(image, 0, 0)
      original.current = image
    }
    image.onerror = () => setError("readError")
    image.src = imageItem.base64 || imageItem.url
    return () => {
      image.onload = null
      image.onerror = null
      original.current = null
    }
  }, [imageItem])

  const position = (event: PointerEvent<HTMLCanvasElement>) => {
    const canvas = event.currentTarget
    const bounds = canvas.getBoundingClientRect()
    return {
      x: ((event.clientX - bounds.left) * canvas.width) / bounds.width,
      y: ((event.clientY - bounds.top) * canvas.height) / bounds.height
    }
  }

  const redraw = () => {
    const canvas = canvasRef.current
    const context = canvas?.getContext("2d")
    if (!canvas || !context || !original.current) return
    context.clearRect(0, 0, canvas.width, canvas.height)
    context.drawImage(original.current, 0, 0)
    for (const stroke of history.current) draw(context, stroke)
    setDirty(history.current.length > 0)
  }

  const save = () => {
    const canvas = canvasRef.current
    if (!canvas || !dirty || saving) return
    setSaving(true)
    const fail = () => {
      setSaving(false)
      toast.error(t("research.ui.files.tooLarge"))
    }
    canvas.toBlob(blob => {
      if (!blob) return fail()
      const reader = new FileReader()
      reader.onload = () => {
        if (!canvas.isConnected || typeof reader.result !== "string") return
        const url = reader.result
        const name = imageItem.file?.name.replace(/\.[^.]+$/, "") || "drawing"
        const file = new File([blob], name + ".png", { type: "image/png" })
        setNewMessageImages(images =>
          images.map(image =>
            image === imageItem ? { ...image, base64: url, url, file } : image
          )
        )
        onSave()
      }
      reader.onerror = fail
      reader.readAsDataURL(blob)
    }, "image/png")
  }

  if (error) return <p role="alert">{t("research.ui.files." + error)}</p>
  return (
    <>
      <p className="text-sm">{t("research.ui.files.draw")}</p>
      <canvas
        ref={canvasRef}
        className="mx-auto block size-auto max-h-[55dvh] max-w-full cursor-crosshair touch-none rounded-lg bg-white"
        aria-label={t("research.ui.files.preview")}
        onPointerDown={event => {
          if (
            saving ||
            !original.current ||
            active.current ||
            event.button !== 0
          )
            return
          const canvas = event.currentTarget
          canvas.setPointerCapture(event.pointerId)
          active.current = {
            pointer: event.pointerId,
            stroke: {
              width: (2.5 * canvas.width) / canvas.clientWidth,
              points: [position(event)]
            }
          }
        }}
        onPointerMove={event => {
          const pending = active.current
          const context = event.currentTarget.getContext("2d")
          if (!context || !pending || pending.pointer !== event.pointerId)
            return
          const stroke = pending.stroke
          const point = position(event)
          draw(context, {
            width: stroke.width,
            points: [stroke.points[stroke.points.length - 1], point]
          })
          stroke.points.push(point)
        }}
        onPointerUp={event => {
          const pending = active.current
          if (!pending || pending.pointer !== event.pointerId) return
          active.current = null
          if (pending.stroke.points.length > 1)
            history.current.push(pending.stroke)
          redraw()
        }}
        onLostPointerCapture={event => {
          if (active.current?.pointer === event.pointerId) {
            active.current = null
            redraw()
          }
        }}
      />
      <div className="flex flex-wrap justify-end gap-2">
        <button
          className="workspace-action"
          type="button"
          disabled={!dirty || saving}
          onClick={() => {
            history.current.pop()
            redraw()
          }}
        >
          {t("research.ui.files.undo")}
        </button>
        <button
          type="button"
          className="workspace-save px-4 text-sm disabled:opacity-50"
          disabled={!dirty || saving}
          onClick={save}
        >
          {t("research.ui.files.save")}
        </button>
      </div>
    </>
  )
}
