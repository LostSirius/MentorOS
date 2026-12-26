import { act, renderHook } from "@testing-library/react"
import { useUsernameAvailability } from "@/lib/hooks/use-username-availability"

const response = (value: unknown) => ({
  ok: true,
  json: async () => ({ isAvailable: value })
})
const original = global.fetch
const tick = (ms = 500) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms)
  })

describe("username checks", () => {
  const request = jest.fn()
  beforeEach(() => {
    jest.useFakeTimers()
    global.fetch = request.mockReset()
  })
  afterEach(() => {
    jest.useRealTimers()
    global.fetch = original
  })

  it("does not query unchanged or invalid names", async () => {
    const { result, rerender } = renderHook(
      name => useUsernameAvailability(name, "local"),
      {
        initialProps: "local"
      }
    )
    expect(result.current.canSave).toBe(true)
    for (const name of ["", "ab", "a-b", "x".repeat(26)]) {
      rerender(name)
      expect(result.current.status).toBe("invalid")
      await tick()
    }
    expect(request).not.toHaveBeenCalled()
  })

  it("rejects stale successes even when fetch ignores abort", async () => {
    let finish!: (response: unknown) => void
    request
      .mockReturnValueOnce(
        new Promise(resolve => {
          finish = resolve
        })
      )
      .mockResolvedValueOnce(response(false))
    const { result, rerender } = renderHook(
      name => useUsernameAvailability(name),
      {
        initialProps: "first"
      }
    )
    await tick(300)
    rerender("earlier")
    await tick()
    const { signal } = request.mock.calls[0][1]
    rerender("later")
    expect(signal.aborted).toBe(true)
    expect(result.current.canSave).toBe(false)
    await tick()
    expect(result.current.status).toBe("unavailable")
    await act(async () => finish(response(true)))
    expect(result.current.status).toBe("unavailable")
    expect(request).toHaveBeenCalledTimes(2)
  })

  it("offers retry on malformed responses, HTTP and network errors", async () => {
    request
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce(response("true"))
      .mockResolvedValueOnce(response(true))
    const { result } = renderHook(() => useUsernameAvailability("new_name"))
    for (let i = 0; i < 3; i++) {
      await tick()
      expect(result.current.status).toBe("error")
      act(() => result.current.retry())
      expect(result.current.status).toBe("checking")
    }
    await tick()
    expect(result.current.canSave).toBe(true)
  })
})
