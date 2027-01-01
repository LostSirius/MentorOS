import { TEXT_LIMITS } from "@/lib/research-limits"
import {
  isImageGenConfigured,
  normalizeImageGenBaseUrl,
  type ImageGenSettings
} from "@/lib/image-gen-settings"
import { NextRequest, NextResponse } from "next/server"

export const runtime = "nodejs"

interface ImageGenRequest {
  claim: string
  prompt: string
  /** Dedicated image API — never reuse chat provider keys from the server env by default */
  imageGen: ImageGenSettings
  locale?: string
}

/**
 * Dedicated figure image generation.
 * Uses ONLY the user-supplied imageGen credentials — not the chat panel model.
 */
export async function POST(request: NextRequest) {
  const json = (await request
    .json()
    .catch(() => null)) as ImageGenRequest | null
  const locale = String(json?.locale || "")
    .toLowerCase()
    .startsWith("zh")
    ? "zh"
    : "en"
  const timeout = AbortSignal.timeout(180000)
  try {
    if (!json || typeof json.claim !== "string" || !json.claim.trim()) {
      return NextResponse.json(
        {
          message:
            locale === "zh"
              ? "请填写本图要说明的主张。"
              : "Enter the claim this figure should illustrate."
        },
        { status: 400 }
      )
    }
    const prompt = typeof json.prompt === "string" ? json.prompt.trim() : ""
    if (prompt.length < 8) {
      return NextResponse.json(
        {
          message:
            locale === "zh"
              ? "生图提示词过短，请先填写主张或提示词"
              : "Image prompt is too short — add a claim or prompt first"
        },
        { status: 400 }
      )
    }

    if (prompt.length > TEXT_LIMITS.imagePrompt) {
      return NextResponse.json(
        {
          message:
            locale === "zh"
              ? `请将生图提示词缩短至 ${TEXT_LIMITS.imagePrompt} 个字符以内。`
              : `Shorten the image prompt to ${TEXT_LIMITS.imagePrompt} characters or fewer.`
        },
        { status: 400 }
      )
    }

    const imageGen = {
      baseUrl:
        typeof json.imageGen?.baseUrl === "string" &&
        json.imageGen.baseUrl.trim()
          ? normalizeImageGenBaseUrl(json.imageGen.baseUrl)
          : "",
      apiKey: String(json.imageGen?.apiKey || "").trim(),
      model: String(json.imageGen?.model || "").trim(),
      size: String(json.imageGen?.size || "1024x1024").trim()
    }

    if (!isImageGenConfigured(imageGen)) {
      return NextResponse.json(
        {
          message:
            locale === "zh"
              ? "请先配置专用生图 API（Base URL、API Key、模型）。对话里的模型不会用于生图。"
              : "Configure a dedicated image API (Base URL, API Key, model). The chat model is not used for image generation."
        },
        { status: 400 }
      )
    }

    const endpoint = `${imageGen.baseUrl}/images/generations`
    const body: Record<string, unknown> = {
      model: imageGen.model,
      prompt,
      n: 1,
      size: imageGen.size || "1024x1024"
    }
    // GPT Image always returns base64 and rejects response_format.
    // https://developers.openai.com/api/reference/resources/images/methods/generate
    if (!/^gpt-image(?:-|$)/i.test(imageGen.model)) {
      body.response_format = "b64_json"
    }

    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${imageGen.apiKey}`
      },
      body: JSON.stringify(body),
      signal: AbortSignal.any([request.signal, timeout])
    })

    if (!res.ok) {
      return NextResponse.json(
        {
          message:
            locale === "zh"
              ? `生图 API 请求失败（HTTP ${res.status}）。请检查模型及连接。`
              : `Image API failed (HTTP ${res.status}). Check the model and connection.`
        },
        { status: 502 }
      )
    }

    const parsed = await res.json().catch(() => null)
    const first = parsed?.data?.[0]
    if (typeof first?.b64_json === "string" && first.b64_json.trim()) {
      const mime = "image/png"
      return NextResponse.json({
        imageUrl: `data:${mime};base64,${first.b64_json}`,
        imageMime: mime,
        source: "b64"
      })
    }

    if (typeof first?.url === "string" && /^https?:\/\//i.test(first.url)) {
      return NextResponse.json({
        imageUrl: first.url,
        imageMime: "image/*",
        source: "url"
      })
    }

    return NextResponse.json(
      {
        message:
          locale === "zh"
            ? "生图 API 响应中既无 b64 也无 url"
            : "Image API response had neither b64 nor url"
      },
      { status: 502 }
    )
  } catch {
    const status = request.signal.aborted ? 499 : timeout.aborted ? 504 : 502
    const message =
      locale === "zh"
        ? "生图请求未完成，请检查连接。"
        : "Image request incomplete. Check your connection."
    return NextResponse.json({ message }, { status })
  }
}
