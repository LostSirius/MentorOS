import Image from "next/image"
import { ChangeEvent, FC, useEffect, useRef } from "react"
import { toast } from "sonner"
import { Input } from "./input"

interface ImagePickerProps {
  id?: string
  src: string
  image: File | null
  onSrcChange: (src: string) => void
  onImageChange: (image: File) => void
  width?: number
  height?: number
}

const ImagePicker: FC<ImagePickerProps> = ({
  id,
  src,
  onSrcChange,
  onImageChange,
  width = 200,
  height = 200
}) => {
  const loading = useRef<string | null>(null)
  useEffect(
    () => () => {
      if (loading.current) URL.revokeObjectURL(loading.current)
      loading.current = null
    },
    []
  )

  const handleImageSelect = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const file = e.target.files[0]
      if (!file) return
      e.target.value = ""

      if (file.size > 6000000) {
        toast.error("Image must be less than 6MB!")
        return
      }

      if (loading.current) URL.revokeObjectURL(loading.current)
      const url = URL.createObjectURL(file)
      loading.current = url

      const img = new window.Image()
      img.onerror = () => {
        if (loading.current !== url) return
        URL.revokeObjectURL(url)
        loading.current = null
        toast.error("Unable to read this image.")
      }
      img.onload = () => {
        if (loading.current !== url) return
        URL.revokeObjectURL(url)
        loading.current = null
        const canvas = document.createElement("canvas")
        const ctx = canvas.getContext("2d")

        if (!ctx) {
          toast.error("Unable to create canvas context.")
          return
        }

        const size = Math.min(img.width, img.height)
        canvas.width = size
        canvas.height = size

        ctx.drawImage(
          img,
          (img.width - size) / 2,
          (img.height - size) / 2,
          size,
          size,
          0,
          0,
          size,
          size
        )

        const squareUrl = canvas.toDataURL()

        onSrcChange(squareUrl)
        onImageChange(file)
      }
      img.src = url
    }
  }

  return (
    <div>
      {src && (
        <Image
          style={{ width: `${width}px`, height: `${height}px` }}
          className="rounded"
          height={height}
          width={width}
          src={src}
          alt={"Image"}
        />
      )}

      <Input
        className="mt-1 cursor-pointer hover:opacity-50"
        type="file"
        id={id}
        accept="image/png, image/jpeg, image/jpg"
        onChange={handleImageSelect}
      />
    </div>
  )
}

export default ImagePicker
