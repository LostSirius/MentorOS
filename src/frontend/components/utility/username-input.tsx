import { useId } from "react"
import { useTranslation } from "react-i18next"
import { PROFILE_USERNAME_MAX, PROFILE_USERNAME_MIN } from "@/db/limits"
import type { useUsernameAvailability } from "@/lib/hooks/use-username-availability"
import { Input } from "../ui/input"
import { Label } from "../ui/label"
import { LimitDisplay } from "../ui/limit-display"

interface UsernameInputProps {
  username: string
  onChange: (name: string) => void
  check: ReturnType<typeof useUsernameAvailability>
}

export function UsernameInput({
  username,
  onChange,
  check
}: UsernameInputProps) {
  const { t } = useTranslation()
  const id = useId()
  const key = "research.settings.username."
  const { status } = check
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{t(key + "label")}</Label>
      <Input
        id={id}
        autoComplete="username"
        value={username}
        onChange={e => onChange(e.target.value)}
        minLength={PROFILE_USERNAME_MIN}
        maxLength={PROFILE_USERNAME_MAX}
        aria-describedby={id + "-status"}
        aria-invalid={status === "invalid" || status === "unavailable"}
      />
      <div id={id + "-status"} role="status" className="text-xs">
        {status !== "unchanged" &&
          t(key + status, {
            min: PROFILE_USERNAME_MIN,
            max: PROFILE_USERNAME_MAX
          })}
        {status === "error" && (
          <button
            type="button"
            className="ml-2 underline"
            onClick={check.retry}
          >
            {t(key + "retry")}
          </button>
        )}
      </div>
      <LimitDisplay used={username.length} limit={PROFILE_USERNAME_MAX} />
    </div>
  )
}
