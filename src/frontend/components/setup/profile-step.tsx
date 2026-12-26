import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PROFILE_DISPLAY_NAME_MAX } from "@/db/limits"
import { FC, useEffect } from "react"
import { LimitDisplay } from "../ui/limit-display"
import { UsernameInput } from "../utility/username-input"
import { useUsernameAvailability } from "@/lib/hooks/use-username-availability"

interface ProfileStepProps {
  username: string
  usernameAvailable: boolean
  displayName: string
  onUsernameAvailableChange: (isAvailable: boolean) => void
  onUsernameChange: (username: string) => void
  onDisplayNameChange: (name: string) => void
}

export const ProfileStep: FC<ProfileStepProps> = ({
  username,
  displayName,
  onUsernameAvailableChange,
  onUsernameChange,
  onDisplayNameChange
}) => {
  const check = useUsernameAvailability(username)
  useEffect(() => {
    onUsernameAvailableChange(check.canSave)
  }, [check.canSave, onUsernameAvailableChange])

  return (
    <>
      <UsernameInput
        username={username}
        onChange={onUsernameChange}
        check={check}
      />

      <div className="space-y-1">
        <Label>Chat Display Name</Label>

        <Input
          placeholder="Your Name"
          value={displayName}
          onChange={e => onDisplayNameChange(e.target.value)}
          maxLength={PROFILE_DISPLAY_NAME_MAX}
        />

        <LimitDisplay
          used={displayName.length}
          limit={PROFILE_DISPLAY_NAME_MAX}
        />
      </div>
    </>
  )
}
