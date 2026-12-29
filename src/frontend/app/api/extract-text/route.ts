import { createRequire } from "module"
import { TEXT_LIMITS, textPrefix } from "@/lib/research-limits"
import { NextRequest, NextResponse } from "next/server"

export const runtime = "nodejs"

const require = createRequire(import.meta.url)

export async function POST(request: NextRequest) {
  try {
    const form = await request.formData()
    const file = form.get("file")
    if (!(file instanceof File)) {
      return NextResponse.json({ message: "file required" }, { status: 400 })
    }

    const name = file.name.toLowerCase()
    const respond = (text: string) =>
      NextResponse.json({
        name: file.name,
        text: textPrefix(text, TEXT_LIMITS.document),
        truncated: text.length > TEXT_LIMITS.document
      })
    const bytes = await file.arrayBuffer()

    if (name.endsWith(".pdf")) {
      // Use lib entry to avoid pdf-parse debug/test-file side effects under Next.
      // This PDF.js version expects Uint8Array.slice() to copy. Node's
      // Buffer.slice() aliases its input, corrupting some small documents.
      const pdfParse = require("pdf-parse/lib/pdf-parse.js") as (
        data: Uint8Array
      ) => Promise<{ text?: string }>
      const parsed = await pdfParse(new Uint8Array(bytes))
      const text = (parsed.text || "").trim()
      if (!text) {
        return NextResponse.json(
          {
            message:
              "No extractable text in PDF (may be scanned images). Export as .txt/.md or OCR first."
          },
          { status: 422 }
        )
      }
      return respond(text)
    }

    if (name.endsWith(".docx") || name.endsWith(".doc")) {
      const mammoth = require("mammoth") as typeof import("mammoth")
      const result = await mammoth.extractRawText({
        buffer: Buffer.from(bytes)
      })
      const text = (result.value || "").trim()
      if (!text) {
        return NextResponse.json(
          { message: "No extractable text in Word document" },
          { status: 422 }
        )
      }
      return respond(text)
    }

    return respond(Buffer.from(bytes).toString("utf8"))
  } catch {
    return NextResponse.json(
      {
        message:
          "Could not read the document. Export selectable text or a valid DOCX and try again."
      },
      { status: 422 }
    )
  }
}
