"use client"

import type { FigureChartSpec } from "@/lib/figure-types"
import { FC, useId } from "react"
import { useTranslation } from "react-i18next"
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Symbols,
  Tooltip,
  XAxis,
  YAxis
} from "recharts"

// A second visual channel for every chart kind. The chart itself always
// uses a white canvas so the same swatches work in light and dark themes.
const COLORS = [
  "#005A9C",
  "#B44900",
  "#007754",
  "#973568",
  "#5D469C",
  "#474747"
]
const DASHES = ["", "9 4", "2 3", "8 3 2 3", "5 3", "12 4 3 4 3 4"]
const SHAPES = [
  "circle",
  "square",
  "triangle",
  "diamond",
  "cross",
  "star"
] as const

function zeroBaseline([min, max]: readonly [number, number]): [number, number] {
  if (min === 0 && max === 0) return [0, 1]
  return [Math.min(min, 0), Math.max(max, 0)]
}

type Props = { spec: FigureChartSpec; className?: string }

export const FigureChartPreview: FC<Props> = ({ spec, className }) => {
  const { t } = useTranslation()
  const id = useId().replace(/:/g, "")
  const { rows, series, xKey, chartType } = spec
  if (!rows.length || !series.length) {
    return <p role="status">{t("research.figures.toastNeedData")}</p>
  }

  // Map keys such as "score.v1" and "F1 [test]" to flat Recharts fields.
  // The semantic table and axis labels keep the original column names.
  const data = rows.map(row => ({
    x: row[xKey],
    ...Object.fromEntries(series.map(({ key }, i) => [`y${i}`, row[key]]))
  }))
  const continuous =
    chartType !== "bar" && data.every(row => typeof row.x === "number")
  const filled = chartType === "bar" || chartType === "area"
  // Keep dense, signed or high-precision data in the exact table and tooltip.
  const labelBars =
    chartType === "bar" &&
    series.length === 1 &&
    rows.length <= 4 &&
    rows.every(row => {
      const value = row[series[0].key]
      return (
        typeof value === "number" && value >= 0 && String(value).length <= 5
      )
    })
  const axes = (
    <>
      <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
      <XAxis
        dataKey="x"
        type={continuous ? "number" : "category"}
        domain={continuous ? ["dataMin", "dataMax"] : undefined}
        name={xKey}
        padding={continuous ? { left: 8, right: 8 } : undefined}
        tick={{ fontSize: 12, fill: "#44403c" }}
        minTickGap={15}
      />
      <YAxis
        type="number"
        dataKey={chartType === "scatter" ? "y" : undefined}
        domain={filled ? zeroBaseline : ["auto", "auto"]}
        width="auto"
        padding={{ top: labelBars ? 22 : 8, bottom: 8 }}
        tick={{ fontSize: 12, fill: "#44403c" }}
      />
      {filled && <ReferenceLine y={0} stroke="#57534e" />}
      <Tooltip
        isAnimationActive={false}
        contentStyle={{ backgroundColor: "#fff", color: "#0f172a" }}
        itemStyle={{ color: "#0f172a" }}
      />
    </>
  )
  const barFill = (i: number) => (i ? `url(#${id}-stripe-${i})` : COLORS[0])
  const axesLabel = `X · ${xKey}   Y · ${series.map(s => s.key).join(" / ")}`
  return (
    <figure className={className} aria-labelledby={id}>
      <figcaption
        id={id}
        className="mb-2 break-words text-sm text-stone-700 dark:text-white/85"
      >
        {spec.title && <strong className="mb-1 block">{spec.title}</strong>}
        {axesLabel}
      </figcaption>
      <div className="rounded-xl bg-white p-2 text-slate-900 [color-scheme:light]">
        <div className="h-72 w-full">
          <ResponsiveContainer
            width="100%"
            height="100%"
            initialDimension={{ width: 480, height: 288 }}
          >
            {chartType === "scatter" ? (
              <ScatterChart accessibilityLayer>
                {axes}
                {series.map(({ key }, i) => (
                  <Scatter
                    key={key}
                    name={key}
                    data={rows.map(row => ({ x: row[xKey], y: row[key] }))}
                    fill={COLORS[i]}
                    shape={SHAPES[i]}
                    isAnimationActive={false}
                  />
                ))}
              </ScatterChart>
            ) : chartType === "bar" ? (
              <BarChart data={data} accessibilityLayer>
                <defs>
                  {series.map(({ key }, i) => (
                    <pattern
                      key={key}
                      id={`${id}-stripe-${i}`}
                      width="7"
                      height="7"
                      patternUnits="userSpaceOnUse"
                      patternTransform={`rotate(${i * 36})`}
                    >
                      <rect width="7" height="7" fill={COLORS[i]} />
                      <path d="M1 0V7" stroke="white" strokeWidth="1.4" />
                    </pattern>
                  ))}
                </defs>
                {axes}
                {series.map(({ key }, i) => (
                  <Bar
                    key={key}
                    dataKey={`y${i}`}
                    name={key}
                    fill={barFill(i)}
                    stroke={COLORS[i]}
                    isAnimationActive={false}
                  >
                    {labelBars && (
                      <LabelList
                        dataKey={`y${i}`}
                        position="top"
                        fill="#0f172a"
                        fontSize={13}
                        fontWeight={600}
                      />
                    )}
                  </Bar>
                ))}
              </BarChart>
            ) : chartType === "area" ? (
              <AreaChart data={data} accessibilityLayer>
                {axes}
                {series.map(({ key }, i) => (
                  <Area
                    key={key}
                    type="linear"
                    baseValue={0}
                    dataKey={`y${i}`}
                    name={key}
                    stroke={COLORS[i]}
                    strokeDasharray={DASHES[i]}
                    strokeWidth={2}
                    fill={COLORS[i]}
                    fillOpacity={0.12}
                    dot={{ r: 2 }}
                    isAnimationActive={false}
                  />
                ))}
              </AreaChart>
            ) : (
              <LineChart data={data} accessibilityLayer>
                {axes}
                {series.map(({ key }, i) => (
                  <Line
                    key={key}
                    type="linear"
                    dataKey={`y${i}`}
                    name={key}
                    stroke={COLORS[i]}
                    strokeDasharray={DASHES[i]}
                    strokeWidth={2}
                    dot={{ r: 3 }}
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            )}
          </ResponsiveContainer>
        </div>
        <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs">
          {series.map(({ key }, i) => (
            <li key={key} className="flex min-w-0 items-center gap-1">
              <svg
                width="34"
                height="16"
                className="shrink-0"
                aria-hidden="true"
              >
                {chartType === "scatter" ? (
                  <Symbols
                    type={SHAPES[i]}
                    cx={17}
                    cy={8}
                    size={65}
                    fill={COLORS[i]}
                  />
                ) : chartType === "bar" ? (
                  <rect x={5} y={2} width={24} height={12} fill={barFill(i)} />
                ) : (
                  <path
                    d="M0 8H34"
                    stroke={COLORS[i]}
                    strokeWidth={2.5}
                    strokeDasharray={DASHES[i]}
                  />
                )}
              </svg>
              <span className="break-all">{key}</span>
            </li>
          ))}
        </ul>
      </div>
      <details className="mt-3 text-xs text-stone-700 dark:text-white/80">
        <summary className="cursor-pointer rounded py-1 font-medium focus-visible:outline-offset-2">
          {t("research.figures.dataTable", { count: rows.length })}
        </summary>
        <div
          role="region"
          aria-label={axesLabel}
          tabIndex={0}
          className="max-h-64 overflow-auto rounded-lg"
        >
          <table className="w-full text-left tabular-nums">
            <caption className="sr-only">{axesLabel}</caption>
            <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800">
              <tr>
                <th scope="col" className="px-3 py-2">
                  {xKey}
                </th>
                {series.map(s => (
                  <th scope="col" key={s.key} className="px-3 py-2 text-right">
                    {s.key}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr
                  key={index}
                  className="border-t border-stone-200 dark:border-white/10"
                >
                  <th scope="row" className="px-3 py-1.5 font-normal">
                    {String(row[xKey])}
                  </th>
                  {series.map(s => (
                    <td key={s.key} className="px-3 py-1.5 text-right">
                      {String(row[s.key])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  )
}
