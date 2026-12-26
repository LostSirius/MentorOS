import { NextRequest, NextResponse } from "next/server"
import {
  InvalidUpload,
  readUpload,
  removeUploads,
  saveUpload
} from "@/lib/local/uploads"

export const runtime = "nodejs"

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
        "Content-Type": "application/octet-stream",
        "Cache-Control": "private, max-age=3600"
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
