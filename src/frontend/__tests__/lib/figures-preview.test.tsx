import {
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react"
import { FigureChartPreview } from "@/components/research/figure-chart-preview"
import { normalizeChartSpec, type FigureChartKind } from "@/lib/figure-types"

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (s: string, p?: { count: number }) => `${s} ${p?.count}`
  })
}))

const originalObserver = global.ResizeObserver
beforeEach(() => {
  // Only container size is simulated. Recharts calculates all real SVG points.
  global.ResizeObserver = class {
    observe() {}
    disconnect() {}
    unobserve() {}
  }
  jest
    .spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockImplementation(function (this: HTMLElement) {
      const chart = this.classList.contains("recharts-responsive-container")
      return {
        width: chart ? 640 : 24,
        height: chart ? 300 : 14,
        x: 0,
        y: 0,
        top: 0,
        left: 0
      } as DOMRect
    })
})
afterEach(() => {
  jest.restoreAllMocks()
  global.ResizeObserver = originalObserver
})

function preview(
  chartType: FigureChartKind,
  csv = "time,a.v1,b\n0,-2,5\n1,0,4\n10,1,3"
) {
  const spec = normalizeChartSpec(
    { chartType, xKey: "time", series: ["a.v1", "b"] },
    csv
  )!
  return render(<FigureChartPreview spec={spec} />).container
}

it("provides keyboard access to a labelled table containing the exact plotted values", () => {
  preview("bar", "time,a.v1,b\n001,0.998,1.01\n002,0.999,1.1")
  const summary = screen.getByText("research.figures.dataTable 2")
  summary.focus()
  expect(document.activeElement).toBe(summary)
  fireEvent.click(summary)
  const table = within(screen.getByRole("table"))
  expect(table.getByRole("columnheader", { name: "a.v1" })).toBeTruthy()
  expect(table.getByRole("rowheader", { name: "001" })).toBeTruthy()
  expect(table.getByRole("cell", { name: "0.998" })).toBeTruthy()
  expect(screen.getByRole("region").tabIndex).toBe(0)
})

it.each(["line", "area"] as const)(
  "renders unevenly spaced %s coordinates at proportional distances",
  async kind => {
    const container = preview(kind)
    const dots = () =>
      Array.from(container.querySelectorAll(`.recharts-${kind}-dot`))
    await waitFor(() => expect(dots()).toHaveLength(6))
    const [x0, x1, x10] = dots().map(dot => Number(dot.getAttribute("cx")))
    expect((x1 - x0) / (x10 - x0)).toBeCloseTo(0.1, 3)
    const curves = container.querySelectorAll(`.recharts-${kind}-curve`)
    expect(curves[0].getAttribute("d")).not.toContain("C")
    expect(curves[1].getAttribute("stroke-dasharray")).toBe("9 4")
  }
)

it("plots negative and positive bars on different sides of zero and encodes groups with patterns", async () => {
  const container = preview("bar")
  await waitFor(() =>
    expect(
      container.querySelector(".recharts-reference-line-line")
    ).toBeTruthy()
  )
  const baseline = Number(
    container.querySelector(".recharts-reference-line-line")!.getAttribute("y1")
  )
  const bars = Array.from(
    container.querySelectorAll(".recharts-bar-rectangle path")
  )
  expect(bars.length).toBeGreaterThanOrEqual(5)
  const starts = bars.map(bar => Number(bar.getAttribute("y")))
  expect(starts.some(y => y < baseline)).toBe(true)
  expect(starts.some(y => y > baseline)).toBe(true)
  bars.forEach((bar, i) => {
    // Recharts SVG paths go from the observed endpoint back to zero.
    expect(starts[i] + Number(bar.getAttribute("height"))).toBeCloseTo(
      baseline,
      3
    )
  })
  expect(bars.some(bar => bar.getAttribute("fill")?.startsWith("url(#"))).toBe(
    true
  )
})

it("labels short bar comparisons without rounding long values or obscuring signed bars", async () => {
  const bars = (values: string) => (
    <FigureChartPreview
      spec={
        normalizeChartSpec(
          { chartType: "bar", xKey: "format", series: ["fields"] },
          "format,fields\n" + values
        )!
      }
    />
  )
  const { container, rerender } = render(bars("Note,4\nTemplate,6"))
  const labels = () =>
    Array.from(container.querySelectorAll(".recharts-label-list text")).map(
      node => node.textContent
    )
  await waitFor(() => expect(labels()).toEqual(["4", "6"]))
  for (const value of ["-2", "0.12345"]) {
    rerender(bars(`Note,4\nTemplate,${value}`))
    await waitFor(() => expect(labels()).toEqual([]))
    expect(
      within(container.querySelector("table")!).getByText(value)
    ).toBeTruthy()
  }
})

it("uses the correct x and y for both scatter series", async () => {
  const container = preview("scatter")
  const points = () =>
    Array.from(container.querySelectorAll(".recharts-scatter-symbol path"))
  await waitFor(() => expect(points()).toHaveLength(6))
  const coords = points().map(point =>
    point
      .getAttribute("transform")!
      .match(/translate\(([^,]+),\s*([^)]+)\)/)!
      .slice(1)
      .map(Number)
  )
  expect(
    (coords[1][0] - coords[0][0]) / (coords[2][0] - coords[0][0])
  ).toBeCloseTo(0.1, 3)
  expect(coords[0][0]).toBe(coords[3][0])
  expect(coords[0][1]).toBeGreaterThan(coords[3][1])
  expect(points()[0].getAttribute("d")).not.toBe(points()[3].getAttribute("d"))
})
