"use client"

import * as Dialog from "@radix-ui/react-dialog"
import { IconCheck, IconChevronDown, IconX } from "@tabler/icons-react"
import { useEffect, useId, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  PET_CHARACTERS,
  READY_PET_CHARACTER_IDS
} from "@/lib/desktop-pet/catalog"
import { stageFromLevel } from "@/lib/desktop-pet/economy"
import {
  PET_NAME_MAX,
  displayPetName,
  setPetName,
  xpProgress,
  type PetProfile
} from "@/lib/desktop-pet/profile"
import { resolvePetAssetUrl } from "@/lib/desktop-pet/resolve-asset"
import { getPetTheme } from "@/lib/desktop-pet/themes"
import type { PetCharacterId } from "@/lib/desktop-pet/types"
import { PetSprite } from "./pet-sprite"
import "./pet-panel.css"

interface PetDossierProps {
  character: PetCharacterId
  profile: PetProfile
  open: boolean
  skinLocked: boolean
  onClose: () => void
  returnFocus: () => void
  onSelectCharacter: (id: PetCharacterId) => void
  onFollowModel: () => void
}

export function PetDossier({
  character,
  profile,
  open,
  skinLocked,
  onClose,
  returnFocus,
  onSelectCharacter,
  onFollowModel
}: PetDossierProps) {
  const { t } = useTranslation()
  const inputId = useId()
  const [draftName, setDraftName] = useState(profile.name || "")
  const [nameSaved, setNameSaved] = useState(false)
  useEffect(() => {
    if (open) setDraftName(profile.name || "")
    else setNameSaved(false)
  }, [open, profile.name])

  useEffect(() => {
    if (!nameSaved) return
    const timer = window.setTimeout(() => setNameSaved(false), 1500)
    return () => window.clearTimeout(timer)
  }, [nameSaved])

  const theme = getPetTheme(character)
  const stage = t(`pet.stages.${stageFromLevel(profile.level)}`)
  const shownName = displayPetName(profile, theme.label)
  const dirty = draftName.trim() !== (profile.name || "").trim()
  const saveName = () => {
    if (!dirty) return
    const updated = setPetName(draftName)
    setDraftName(updated.name || "")
    setNameSaved(true)
  }
  const { need, ratio } = xpProgress(profile)
  const stats = [
    ["statXp", `${profile.xp} / ${need}`, ratio],
    ["statBond", profile.bond, profile.bond / 100],
    ["statInk", profile.ink, profile.ink / 200],
    ["statVigor", Math.round(profile.vigor), profile.vigor / 100]
  ] as const

  return (
    <Dialog.Root
      open={open}
      onOpenChange={next => {
        if (!next) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="pet-shade" />
        <Dialog.Content
          className="pet-panel"
          onCloseAutoFocus={event => {
            event.preventDefault()
            returnFocus()
          }}
          onEscapeKeyDown={event => {
            if (event.isComposing) event.preventDefault()
          }}
        >
          <div
            className="pet-heading"
            style={{
              background: `linear-gradient(115deg, ${theme.accentSoft}, transparent 80%)`
            }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Dialog.Title className="truncate text-xl font-semibold">
                  {shownName}
                </Dialog.Title>
                <Dialog.Description>
                  {theme.label} · {t(`pet.characters.${character}.tagline`)}
                </Dialog.Description>
              </div>
              <Dialog.Close
                className="workspace-icon"
                aria-label={t("pet.closeDossier")}
              >
                <IconX size={19} aria-hidden="true" />
              </Dialog.Close>
            </div>
            <div className="pet-tags">
              <span>
                {t("pet.levelStage", { level: profile.level, stage })}
              </span>
              <span>{t("pet.streak", { days: profile.streakDays })}</span>
              <span>{t("pet.mood", { value: Math.round(profile.mood) })}</span>
            </div>
          </div>
          <div className="pet-scroll">
            <div className="pet-name">
              <label htmlFor={inputId}>{t("pet.nameLabel")}</label>
              <div className="flex gap-2">
                <input
                  id={inputId}
                  type="text"
                  value={draftName}
                  maxLength={PET_NAME_MAX}
                  placeholder={t("pet.namePlaceholder")}
                  aria-describedby={inputId + "-hint"}
                  onChange={event => {
                    setDraftName(event.target.value)
                    setNameSaved(false)
                  }}
                  onKeyDown={event => {
                    if (event.key !== "Enter" || event.nativeEvent.isComposing)
                      return
                    event.preventDefault()
                    saveName()
                  }}
                />
                <button
                  type="button"
                  onClick={saveName}
                  disabled={!dirty}
                  className="pet-save"
                >
                  {nameSaved && <IconCheck size={16} aria-hidden="true" />}
                  {t("pet.nameSave")}
                </button>
              </div>
              <p id={inputId + "-hint"}>
                {t("pet.nameHint", { max: PET_NAME_MAX })}
              </p>
              <span role="status" className="sr-only">
                {nameSaved && t("research.ui.petSaved")}
              </span>
            </div>
            <dl className="pet-meters">
              {stats.map(([key, value, fraction]) => (
                <div key={key}>
                  <dt>{t(`pet.${key}`)}</dt>
                  <dd>{value}</dd>
                  <dd aria-hidden="true" className="pet-gauge">
                    <span
                      style={{
                        width: `${Math.round(Math.min(1, Math.max(0, fraction)) * 100)}%`,
                        background: theme.barFill
                      }}
                    />
                  </dd>
                </div>
              ))}
            </dl>
            <section>
              <h3>{t("pet.badges")}</h3>
              {profile.badges.length ? (
                <div className="pet-tags">
                  {profile.badges.map(id => (
                    <span key={id}>
                      {t(`pet.badge.${id}`, { defaultValue: id })}
                    </span>
                  ))}
                </div>
              ) : (
                <p>{t("pet.badgesEmpty")}</p>
              )}
            </section>
            <section>
              <div className="flex items-center justify-between gap-2">
                <h3>{t("pet.switchSkin")}</h3>
                <span className="pet-mode">
                  {skinLocked ? t("pet.skinLocked") : t("pet.skinFollowing")}
                </span>
              </div>
              <p>
                {skinLocked ? t("pet.skinLockHint") : t("pet.skinFollowHint")}
              </p>
              <div className="pet-choices">
                {READY_PET_CHARACTER_IDS.map(id => {
                  const src = resolvePetAssetUrl(id, "idle")
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={id === character}
                      onClick={() => onSelectCharacter(id)}
                    >
                      {src && <PetSprite src={src} size={42} still />}
                      {PET_CHARACTERS[id].displayName}
                      {id === character && (
                        <IconCheck size={14} aria-hidden="true" />
                      )}
                    </button>
                  )
                })}
              </div>
              {skinLocked && (
                <button
                  className="pet-follow"
                  type="button"
                  onClick={onFollowModel}
                >
                  {t("pet.skinFollowModel")}
                </button>
              )}
            </section>
            <details>
              <summary>
                {t("pet.growthGuide.title")}
                <IconChevronDown size={17} aria-hidden="true" />
              </summary>
              <p>{t("pet.growthGuide.intro")}</p>
              {["earn", "stats", "stages", "rules"].map(key => (
                <div key={key} className="mt-3">
                  <h3>{t(`pet.growthGuide.${key}Title`)}</h3>
                  <p className="whitespace-pre-line">
                    {t(`pet.growthGuide.${key}Body`)}
                  </p>
                </div>
              ))}
            </details>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
