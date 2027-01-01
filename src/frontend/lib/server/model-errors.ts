export class ModelRequestError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message)
  }
}

/** Preserve only the status and a safe explanation. An SDK message or
 * provider body can contain credentials, a local path or manuscript text. */
export function modelFailure(error: unknown, signal?: AbortSignal) {
  if (signal?.aborted) {
    return signal.reason?.name === "TimeoutError"
      ? new ModelRequestError(504, "The selected model timed out.")
      : new ModelRequestError(499, "Request cancelled.")
  }
  if (error instanceof ModelRequestError) return error
  const code = (error as { status?: unknown } | null)?.status
  const status =
    typeof code === "number" &&
    Number.isInteger(code) &&
    code >= 400 &&
    code <= 599
      ? code
      : 502
  return new ModelRequestError(
    status,
    `The selected model failed (HTTP ${status}).`
  )
}

export function providerKey(value: string | null | undefined): string {
  if (!value?.trim()) {
    throw new ModelRequestError(
      400,
      "Configure the selected provider's API key in Settings."
    )
  }
  return value.trim()
}

/** SDK failures must not echo private provider bodies into chat. */
export function chatFailure(error: unknown, request: Request) {
  const { status, message } = modelFailure(error, request.signal)
  const zh = request.headers
    .get("accept-language")
    ?.toLowerCase()
    .startsWith("zh")
  const detail =
    status === 401 || status === 403
      ? zh
        ? "所选服务未授权。请核对服务地址、API 密钥和模型权限。"
        : "Check the selected service, API key and model access."
      : status === 429
        ? zh
          ? "所选服务已限流，请稍后重试。"
          : "The selected service is rate limited. Try again later."
        : zh
          ? `模型请求未完成（HTTP ${status}）。请核对配置与连接。`
          : message
  return Response.json({ message: detail }, { status })
}
