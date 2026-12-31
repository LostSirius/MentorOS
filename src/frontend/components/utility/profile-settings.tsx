import { ChatbotUIContext } from "@/context/context"
import { CopilotContext } from "@/context/copilot-context"
import { PROFILE_CONTEXT_MAX, PROFILE_DISPLAY_NAME_MAX } from "@/db/limits"
import { updateProfile } from "@/db/profile"
import { uploadProfileImage } from "@/db/storage/profile-images"
import { ArchiveTransfer } from "./archive-transfer"
import { fetchOpenRouterModels } from "@/lib/models/fetch-models"
import { LLM_LIST_MAP } from "@/lib/models/llm/llm-list"
import { supabase } from "@/lib/supabase/browser-client"
import { OpenRouterLLM } from "@/types"
import {
  IconHelpCircle,
  IconKey,
  IconLogout,
  IconX,
  IconSettings,
  IconUser
} from "@tabler/icons-react"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { FC, useContext, useId, useRef, useState } from "react"
import { useUsernameAvailability } from "@/lib/hooks/use-username-availability"
import type { TablesUpdate } from "@/supabase/types"
import { UsernameInput } from "./username-input"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { SIDEBAR_ICON_SIZE } from "../sidebar/sidebar-switcher"
import { Button } from "../ui/button"
import ImagePicker from "../ui/image-picker"
import { Input } from "../ui/input"
import { Label } from "../ui/label"
import { LimitDisplay } from "../ui/limit-display"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger
} from "../ui/sheet"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs"
import { TextareaAutosize } from "../ui/textarea-autosize"
import { ThemeSwitcher } from "./theme-switcher"

interface ProfileSettingsProps {
  /** icon = ghost user button; nav = labeled API entry for module rail; header = compact chat header */
  variant?: "icon" | "nav" | "header"
  /** Open on this tab when the sheet mounts open */
  defaultTab?: "profile" | "keys"
}

export const ProfileSettings: FC<ProfileSettingsProps> = ({
  variant = "icon",
  defaultTab = "profile"
}) => {
  const { t, i18n } = useTranslation()
  const prefix = useId()
  const { agentStatus, refreshAgent } = useContext(CopilotContext)
  const {
    profile,
    setProfile,
    envKeyMap,
    setAvailableHostedModels,
    setAvailableOpenRouterModels,
    availableOpenRouterModels
  } = useContext(ChatbotUIContext)

  const router = useRouter()

  const buttonRef = useRef<HTMLButtonElement>(null)

  const [isOpen, setIsOpen] = useState(false)
  const [tab, setTab] = useState<string>(defaultTab)
  const [restoring, setRestoring] = useState(false)
  const [showMoreProviders, setShowMoreProviders] = useState(false)
  const [showAzureAdvanced, setShowAzureAdvanced] = useState(false)

  // Several launchers may stay mounted. Read untouched fields directly from
  // the live profile instead of overwriting them with another sheet's defaults.
  const [changes, setChanges] = useState<TablesUpdate<"profiles">>({})
  const [saving, setSaving] = useState(false)
  const [profileImageFile, setProfileImageFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const profileImageSrc = preview ?? profile?.image_url ?? ""
  const displayName = changes.display_name ?? profile?.display_name ?? ""
  const username = changes.username ?? profile?.username ?? ""
  const check = useUsernameAvailability(username, profile?.username)
  const profileInstructions =
    changes.profile_context ?? profile?.profile_context ?? ""
  const useAzureOpenai =
    changes.use_azure_openai ?? profile?.use_azure_openai ?? false
  const patch = (values: TablesUpdate<"profiles">) =>
    setChanges(prev => ({ ...prev, ...values }))
  const changeOpen = (open: boolean) => {
    if (saving || restoring) return
    if (open) setTab(defaultTab)
    if (!open) {
      setChanges({})
      setPreview(null)
      setProfileImageFile(null)
    }
    setIsOpen(open)
  }

  const handleSignOut = async () => {
    await supabase.auth.signOut()
    router.push("/login")
    router.refresh()
    return
  }

  const handleSave = async () => {
    if (!profile || saving || !check.canSave) return
    setSaving(true)
    let updatedProfile: typeof profile
    try {
      const values = { ...changes }
      if (profileImageFile) {
        const { path, url } = await uploadProfileImage(
          profile,
          profileImageFile
        )
        values.image_url = url ?? profile.image_url
        values.image_path = path
      }
      updatedProfile = Object.keys(values).length
        ? await updateProfile(profile.id, values)
        : profile
      setProfile(updatedProfile)
    } catch {
      toast.error(t("research.settings.saveError"))
      return
    } finally {
      setSaving(false)
    }
    changeOpen(false)
    toast.success(t("research.settings.saved"), {
      id: "profile-settings-saved",
      position: variant === "header" ? "bottom-center" : "top-center"
    })

    const providers = [
      "openai",
      "google",
      "azure",
      "anthropic",
      "mistral",
      "groq",
      "perplexity",
      "openrouter"
    ]

    for (const provider of providers) {
      let providerKey: keyof typeof profile

      if (provider === "google") {
        providerKey = "google_gemini_api_key"
      } else if (provider === "azure") {
        providerKey = "azure_openai_api_key"
      } else {
        providerKey = `${provider}_api_key` as keyof typeof profile
      }

      const models = LLM_LIST_MAP[provider]
      const envKeyActive = envKeyMap[provider]

      if (!envKeyActive) {
        const hasApiKey = !!updatedProfile[providerKey]

        if (provider === "openrouter") {
          if (hasApiKey && availableOpenRouterModels.length === 0) {
            const openrouterModels: OpenRouterLLM[] =
              await fetchOpenRouterModels().catch(() => {
                toast.error(t("research.settings.modelsError"))
                return []
              })
            setAvailableOpenRouterModels(prev => {
              const newModels = openrouterModels.filter(
                model =>
                  !prev.some(prevModel => prevModel.modelId === model.modelId)
              )
              return [...prev, ...newModels]
            })
          } else if (!hasApiKey) {
            setAvailableOpenRouterModels([])
          }
        } else {
          if (hasApiKey && Array.isArray(models)) {
            setAvailableHostedModels(prev => {
              const newModels = models.filter(
                model =>
                  !prev.some(prevModel => prevModel.modelId === model.modelId)
              )
              return [...prev, ...newModels]
            })
          } else if (!hasApiKey && Array.isArray(models)) {
            setAvailableHostedModels(prev =>
              prev.filter(model => !models.includes(model))
            )
          }
        }
      }
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (
      e.key === "Enter" &&
      !e.nativeEvent.isComposing &&
      e.target instanceof HTMLInputElement &&
      e.target.type !== "file"
    ) {
      e.preventDefault()
      buttonRef.current?.click()
    }
  }

  const settingsLabel = t("research.nav.settings")
  const sheetActions = (
    <div className="flex items-center gap-1">
      <a
        className="workspace-icon"
        href={i18n.language?.startsWith("zh") ? "/zh/help" : "/en/help"}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t("research.ui.guide")}
        title={t("research.ui.guide")}
      >
        <IconHelpCircle size={19} aria-hidden="true" />
      </a>
      <button
        type="button"
        className="workspace-icon"
        aria-label={t("research.ui.close")}
        title={t("research.ui.close")}
        onClick={() => changeOpen(false)}
        disabled={saving || restoring}
      >
        <IconX size={20} aria-hidden="true" />
      </button>
    </div>
  )
  const apiKeysLabel = t("research.settings.tabKeys")

  const trigger =
    variant === "nav" ? (
      <button
        type="button"
        title={settingsLabel}
        aria-label={settingsLabel}
        className="workspace-icon"
      >
        <IconSettings aria-hidden="true" size={19} stroke={1.7} />
      </button>
    ) : variant === "header" ? (
      <Button
        type="button"
        size="icon"
        variant="ghost"
        aria-label={apiKeysLabel}
        title={apiKeysLabel}
        className="workspace-icon"
      >
        <IconKey size={16} stroke={1.6} />
      </Button>
    ) : profile?.image_url ? (
      <Image
        className="mt-2 size-[34px] cursor-pointer rounded hover:opacity-50"
        src={profile.image_url}
        height={34}
        width={34}
        alt={"Image"}
      />
    ) : (
      <Button size="icon" variant="ghost" title={settingsLabel}>
        <IconUser size={SIDEBAR_ICON_SIZE} />
      </Button>
    )

  const renderKeyInput = (
    label: string,
    envFlag: unknown,
    field: keyof TablesUpdate<"profiles">,
    placeholder?: string,
    inputType: "password" | "text" = "password"
  ) => {
    return (
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor={`${prefix}-${field}`}>{label}</Label>
          {envFlag ? (
            <span className="rounded-md bg-teal-500/10 px-1.5 py-0.5 text-xs font-medium text-teal-800 dark:text-teal-300">
              {t("research.settings.envDefault")}
            </span>
          ) : null}
        </div>
        <Input
          placeholder={
            envFlag
              ? t("research.settings.envOverridePlaceholder")
              : placeholder || label
          }
          id={`${prefix}-${field}`}
          type={inputType}
          aria-label={label}
          value={String(changes[field] ?? profile?.[field] ?? "")}
          onChange={e => patch({ [field]: e.target.value })}
          autoComplete="off"
        />
        {envFlag ? (
          <p className="text-xs text-stone-500 dark:text-white/40">
            {t("research.settings.envOverrideHint")}
          </p>
        ) : null}
      </div>
    )
  }

  if (!profile) {
    return (
      <Sheet open={isOpen} onOpenChange={changeOpen}>
        <SheetTrigger asChild>{trigger}</SheetTrigger>
        <SheetContent className="workspace-settings flex flex-col" side="left">
          <SheetHeader>
            <div className="flex items-center justify-between">
              <SheetTitle>{t("research.settings.title")}</SheetTitle>
              {sheetActions}
            </div>
            <SheetDescription className="sr-only">
              {t("research.ui.profilePurpose")}
            </SheetDescription>
          </SheetHeader>
          <p className="mt-4 text-sm text-stone-600 dark:text-white/70">
            {t("research.settings.noProfile")}
          </p>
          <p className="mt-3 text-xs text-stone-400">
            {t("research.settings.figuresHint")}
          </p>
        </SheetContent>
      </Sheet>
    )
  }

  return (
    <Sheet open={isOpen} onOpenChange={changeOpen}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>

      <SheetContent
        className="workspace-settings flex w-full flex-col justify-between sm:max-w-lg"
        side="left"
        onKeyDown={handleKeyDown}
      >
        <SheetHeader>
          <div className="flex items-center justify-between">
            <SheetTitle>{t("research.settings.title")}</SheetTitle>
            {sheetActions}
          </div>
          <SheetDescription className="sr-only">
            {t("research.ui.profilePurpose")}
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 grow overflow-auto pr-1">
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="workspace-settings-tabs sticky top-0 z-10 grid w-full grid-cols-3">
              <TabsTrigger className="px-1" value="keys" disabled={restoring}>
                {t("research.settings.tabKeys")}
              </TabsTrigger>
              <TabsTrigger
                className="px-1"
                value="profile"
                disabled={restoring}
              >
                {t("research.settings.tabAccount")}
              </TabsTrigger>
              <TabsTrigger className="px-1" value="backup" disabled={saving}>
                {t("research.settings.tabBackup")}
              </TabsTrigger>
            </TabsList>
            <TabsContent value="backup" className="mt-4">
              <ArchiveTransfer onRestoring={setRestoring} />
            </TabsContent>

            <TabsContent className="mt-4 space-y-4" value="keys">
              <div className="flex items-center gap-3 rounded-xl border px-3 py-2.5">
                <div className="grow text-xs leading-relaxed">
                  <p className="font-medium">
                    {t("research.settings.agent.title")}
                  </p>
                  <p role="status" className="text-muted-foreground">
                    {t(`research.settings.agent.${agentStatus}`)}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={agentStatus === "checking"}
                  onClick={refreshAgent}
                >
                  {t("research.settings.agent.retry")}
                </Button>
              </div>
              <div className="rounded-xl border border-teal-600/20 bg-teal-500/[0.06] px-3 py-2.5 text-xs leading-relaxed text-stone-700 dark:border-teal-400/20 dark:bg-teal-400/5 dark:text-white/70">
                <p>{t("research.settings.keysIntro")}</p>
                <p className="mt-1.5 text-stone-500 dark:text-white/45">
                  {t("research.settings.keysEnvHint")}
                </p>
                <p className="mt-1 text-stone-500 dark:text-white/45">
                  {t("research.settings.figuresHint")}
                </p>
              </div>

              <div className="space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                  {t("research.settings.primaryProviders")}
                </div>
                {renderKeyInput(
                  "Google Gemini API Key",
                  envKeyMap["google"],
                  "google_gemini_api_key"
                )}
                {renderKeyInput(
                  "OpenAI API Key",
                  envKeyMap["openai"] && !useAzureOpenai,
                  "openai_api_key"
                )}
                {renderKeyInput(
                  "Anthropic API Key",
                  envKeyMap["anthropic"],
                  "anthropic_api_key"
                )}
                {renderKeyInput(
                  "OpenRouter API Key",
                  envKeyMap["openrouter"],
                  "openrouter_api_key"
                )}
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  className="text-xs font-medium text-teal-800 underline-offset-2 hover:underline dark:text-teal-300"
                  onClick={() => setShowMoreProviders(v => !v)}
                >
                  {showMoreProviders ? "− " : "+ "}
                  {t("research.settings.moreProviders")}
                </button>
                {showMoreProviders ? (
                  <div className="space-y-3 rounded-xl border border-stone-200/80 p-3 dark:border-white/10">
                    {renderKeyInput(
                      "Mistral API Key",
                      envKeyMap["mistral"],
                      "mistral_api_key"
                    )}
                    {renderKeyInput(
                      "Groq API Key",
                      envKeyMap["groq"],
                      "groq_api_key"
                    )}
                    {renderKeyInput(
                      "Perplexity API Key",
                      envKeyMap["perplexity"],
                      "perplexity_api_key"
                    )}
                    {renderKeyInput(
                      "OpenAI Organization ID (optional)",
                      envKeyMap["openai_organization_id"] && !useAzureOpenai,
                      "openai_organization_id",
                      "org-..."
                    )}
                  </div>
                ) : null}
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  className="text-xs font-medium text-teal-800 underline-offset-2 hover:underline dark:text-teal-300"
                  onClick={() => setShowAzureAdvanced(v => !v)}
                >
                  {showAzureAdvanced ? "− " : "+ "}
                  {t("research.settings.azureAdvanced")}
                </button>
                {showAzureAdvanced ? (
                  <div className="space-y-3 rounded-xl border border-stone-200/80 p-3 dark:border-white/10">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs"
                      onClick={() =>
                        patch({ use_azure_openai: !useAzureOpenai })
                      }
                    >
                      {useAzureOpenai
                        ? t("research.ui.azureOff")
                        : t("research.ui.azureOn")}
                    </Button>
                    {useAzureOpenai ? (
                      <>
                        {renderKeyInput(
                          "Azure OpenAI API Key",
                          envKeyMap["azure"],
                          "azure_openai_api_key"
                        )}
                        {renderKeyInput(
                          "Azure Endpoint",
                          envKeyMap["azure_openai_endpoint"],
                          "azure_openai_endpoint",
                          "https://your-endpoint.openai.azure.com",
                          "text"
                        )}
                        {renderKeyInput(
                          "GPT-3.5 Turbo deployment",
                          envKeyMap["azure_gpt_35_turbo_name"],
                          "azure_openai_35_turbo_id",
                          undefined,
                          "text"
                        )}
                        {renderKeyInput(
                          "GPT-4 Turbo deployment",
                          envKeyMap["azure_gpt_45_turbo_name"],
                          "azure_openai_45_turbo_id",
                          undefined,
                          "text"
                        )}
                        {renderKeyInput(
                          "GPT-4 Vision deployment",
                          envKeyMap["azure_gpt_45_vision_name"],
                          "azure_openai_45_vision_id",
                          undefined,
                          "text"
                        )}
                        {renderKeyInput(
                          "Embeddings deployment",
                          envKeyMap["azure_embeddings_name"],
                          "azure_openai_embeddings_id",
                          undefined,
                          "text"
                        )}
                      </>
                    ) : (
                      <p className="text-xs text-stone-500">
                        {t("research.ui.azureInfo")}
                      </p>
                    )}
                  </div>
                ) : null}
              </div>
            </TabsContent>

            <TabsContent className="mt-4 space-y-4" value="profile">
              <UsernameInput
                username={username}
                check={check}
                onChange={username => patch({ username })}
              />

              <div className="space-y-1">
                <Label htmlFor={prefix + "-picture"}>
                  {t("research.settings.picture")}
                </Label>
                <ImagePicker
                  id={prefix + "-picture"}
                  src={profileImageSrc}
                  image={profileImageFile}
                  height={50}
                  width={50}
                  onSrcChange={setPreview}
                  onImageChange={setProfileImageFile}
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor={prefix + "-name"}>
                  {t("research.settings.displayName")}
                </Label>
                <Input
                  id={prefix + "-name"}
                  aria-label={t("research.settings.displayName")}
                  placeholder={t("research.settings.displayName")}
                  value={displayName}
                  onChange={e => patch({ display_name: e.target.value })}
                  maxLength={PROFILE_DISPLAY_NAME_MAX}
                />
              </div>

              <div className="space-y-1">
                <Label className="text-sm">
                  {t("research.settings.context")}
                </Label>
                <TextareaAutosize
                  maxLength={PROFILE_CONTEXT_MAX}
                  value={profileInstructions}
                  onValueChange={profile_context => patch({ profile_context })}
                  aria-label={t("research.settings.context")}
                  placeholder={t("research.settings.contextHint")}
                  minRows={4}
                  maxRows={8}
                />
                <LimitDisplay
                  used={profileInstructions.length}
                  limit={PROFILE_CONTEXT_MAX}
                />
              </div>
              <Button
                type="button"
                className="mt-4 text-sm"
                size="sm"
                variant="outline"
                disabled={restoring || saving}
                onClick={handleSignOut}
              >
                <IconLogout aria-hidden="true" className="mr-1" size={16} />
                {t("research.settings.logout")}
              </Button>
            </TabsContent>
          </Tabs>
        </div>

        <div className="flex items-center border-t border-stone-200 pt-4 dark:border-white/10">
          <div className="flex items-center gap-2">
            <ThemeSwitcher />
          </div>
          {tab === "backup" ? (
            <Button
              type="button"
              className="ml-auto"
              variant="outline"
              disabled={restoring}
              onClick={() => setTab("profile")}
            >
              {t("research.settings.backup.account")}
            </Button>
          ) : (
            <div className="ml-auto flex gap-2">
              <Button
                variant="ghost"
                disabled={saving}
                onClick={() => changeOpen(false)}
              >
                {t("research.settings.cancel")}
              </Button>
              <Button
                ref={buttonRef}
                className="workspace-save"
                disabled={saving || !check.canSave}
                onClick={handleSave}
              >
                {t("research.settings.save")}
              </Button>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
