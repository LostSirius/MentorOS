import { NextRequest, NextResponse } from "next/server"
import {
  InvalidUpload,
  readUpload,
  removeUploads,
  saveUpload
} from "@/lib/local/uploads"

export const runtime = "nodejs"

// Message images use extensionless IDs. Restore their actual MIME type on
// reload so the next multimodal request contains a valid image data URL.
function attachmentType(bucket: string | null, bytes: Buffer) {
  if (bucket?.endsWith("_images")) {
    if (bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")))
      return "image/png"
    if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
      return "image/jpeg"
    if (/^GIF8[79]a$/.test(bytes.toString("ascii", 0, 6))) return "image/gif"
    if (
      bytes.toString("ascii", 0, 4) === "RIFF" &&
      bytes.toString("ascii", 8, 12) === "WEBP"
    )
      return "image/webp"
  }
  return "application/octet-stream"
}

function failure(error: unknown) {
  const invalid = error instanceof InvalidUpload
  return NextResponse.json(
    { error: invalid ? error.message : "Storage operation failed." },
    { status: invalid ? 400 : 500 }
  )
}

export async function GET(req: NextRequest) {
  try {
    const params = req.nextUrl.searchParams
    const bytes = readUpload(params.get("bucket"), params.get("path"))
    if (!bytes)
      return NextResponse.json({ error: "not found" }, { status: 404 })
    return new NextResponse(bytes, {
      headers: {
        "Content-Type": attachmentType(params.get("bucket"), bytes),
        "Cache-Control": "private, no-store"
      }
    })
  } catch (error) {
    return failure(error)
  }
}

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData()
    const file = form.get("file")
    const filePath = form.get("path")
    if (!(file instanceof Blob)) throw new InvalidUpload()
    saveUpload(
      form.get("bucket"),
      filePath,
      Buffer.from(await file.arrayBuffer())
    )
    return NextResponse.json({ path: filePath })
  } catch (error) {
    return failure(error)
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null)
    removeUploads(body?.bucket, body?.paths)
    return NextResponse.json({ ok: true })
  } catch (error) {
    return failure(error)
  }
}
