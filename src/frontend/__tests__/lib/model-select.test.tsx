import "@testing-library/jest-dom"
import { fireEvent, render, screen } from "@testing-library/react"
import { useContext, useState } from "react"
import { ModelSelect } from "@/components/models/model-select"
import { ChatbotUIContext } from "@/context/context"
import type { Tables } from "@/supabase/types"
import type { LLM } from "@/types"

jest.mock("@/components/models/model-icon", () => ({ ModelIcon: () => null }))
jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key })
}))

const hosted: LLM = {
  provider: "openai",
  modelName: "Cloud model",
  modelId: "cloud-v1",
  hostedId: "cloud-v1",
  platformLink: "",
  imageInput: true
}
const local: LLM = {
  ...hosted,
  provider: "ollama",
  modelName: "Local model",
  modelId: "local-v2",
  hostedId: "local-v2"
}

function Picker({ available = true }: { available?: boolean }) {
  const defaults = useContext(ChatbotUIContext)
  const [model, select] = useState(hosted.modelId)
  return (
    <ChatbotUIContext.Provider
      value={{
        ...defaults,
        profile: { use_azure_openai: false } as Tables<"profiles">,
        availableHostedModels: available ? [hosted] : [],
        availableLocalModels: available ? [local] : []
      }}
    >
      <ModelSelect selectedModelId={model} onSelectModel={select} />
    </ChatbotUIContext.Provider>
  )
}

it("keeps source, selection and keyboard focus in sync across local and hosted catalogs", async () => {
  const button = (name: string | RegExp) => screen.getByRole("button", { name })
  render(<Picker />)
  fireEvent.click(button(/chooseModel.*Cloud model/))
  const input = await screen.findByRole("searchbox")
  expect(input).toHaveFocus()
  expect(button("research.ui.hosted")).toHaveAttribute("aria-pressed", "true")
  fireEvent.click(button("research.ui.local"))
  fireEvent.change(input, { target: { value: "cloud" } })
  expect(screen.getByRole("status")).toHaveTextContent("research.ui.noModel")
  fireEvent.keyDown(input, { key: "Enter" })
  expect(input).toBeVisible()
  fireEvent.change(input, { target: { value: "LOCAL-V2" } })
  fireEvent.keyDown(input, { key: "Enter", isComposing: true })
  expect(button("Local model")).toBeVisible()
  fireEvent.keyDown(input, { key: "Enter" })
  const trigger = button(/chooseModel.*Local model/)
  fireEvent.click(trigger)
  expect(await screen.findByRole("searchbox")).toHaveValue("")
  expect(button("research.ui.local")).toHaveAttribute("aria-pressed", "true")
  expect(button("Local model")).toHaveAttribute("aria-pressed", "true")
  fireEvent.click(button("research.ui.hosted"))
  fireEvent.click(button("Cloud model"))
  expect(button(/chooseModel.*Cloud model/)).toBeVisible()
})

it("explains how to enable models when all catalogs are empty", () => {
  render(<Picker available={false} />)
  expect(screen.getByText("research.ui.unlock")).toBeVisible()
  expect(screen.queryByRole("button")).toBeNull()
})
