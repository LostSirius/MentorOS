import { render, screen, within } from "@testing-library/react"
import { DimensionScores } from "@/components/research/dimension-scores"

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key })
}))

const rows = [4, 2, 3, 3, 2].map((score, index) => ({
  score,
  label: `Dimension ${index + 1}`
}))

it("keeps labelled scores and rationales readable alongside a five-point radar", () => {
  const data = rows.map(row => ({ ...row, rationale: "Inspect " + row.label }))
  const { container } = render(<DimensionScores rows={data} max={5} />)
  const text = within(container.querySelector("dl")!)
  expect(text.getByText("4/5")).toBeTruthy()
  expect(text.getByText("Inspect Dimension 1")).toBeTruthy()
  expect(container.querySelector("dl")!.classList.contains("sr-only")).toBe(
    false
  )
  expect(container.querySelectorAll("svg circle")).toHaveLength(5)
})

it("uses the same scale for every ten-point axis and does not draw missing data as zero", () => {
  const { container, rerender } = render(
    <DimensionScores rows={rows} max={10} />
  )
  const svg = container.querySelector("svg")!
  expect(svg.getAttribute("aria-hidden")).toBe("true")
  expect(svg.textContent).toContain("4/10")
  expect(within(container.querySelector("dl")!).getByText("4/10")).toBeTruthy()
  rerender(
    <DimensionScores
      rows={rows.map((row, i) => (i === 0 ? { ...row, score: null } : row))}
      max={10}
    />
  )
  expect(container.querySelector("svg")).toBeNull()
  expect(screen.getByText("research.review.unscored")).toBeTruthy()
  expect(screen.getAllByText("2/10")).toHaveLength(2)
})
