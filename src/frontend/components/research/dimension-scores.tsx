import { useTranslation } from "react-i18next"

type Dimension = {
  label: string
  score: number | null | undefined
  rationale?: string
}

interface DimensionScoresProps {
  rows: Dimension[]
  max: 5 | 10
}

/** The axes always span the full scale. Missing values have no geometry. */
export function DimensionScores({ rows, max }: DimensionScoresProps) {
  const { t } = useTranslation()
  const valid = (score: Dimension["score"]): score is number =>
    score != null && Number.isFinite(score) && score >= 0 && score <= max
  const complete = rows.every((row): row is Dimension & { score: number } =>
    valid(row.score)
  )
  const explain = rows.some(row => row.rationale)
  const position = (index: number, radius: number) => {
    const angle = (index * 2 * Math.PI) / rows.length - Math.PI / 2
    return {
      x: 148 + radius * Math.cos(angle),
      y: 134 + radius * Math.sin(angle)
    }
  }
  const polygon = (radii: number[]) =>
    radii
      .map((radius, index) => {
        const { x, y } = position(index, radius)
        return `${x},${y}`
      })
      .join(" ")
  const radius = 80
  return (
    <div
      className={
        explain ? "dimension-scores dimension-notes" : "dimension-scores"
      }
    >
      {complete && (
        <svg viewBox="0 0 296 256" aria-hidden="true" className="score-radar">
          {[1, 2, 3, 4, 5].map(level => (
            <polygon
              key={level}
              points={polygon(rows.map(() => (level * radius) / 5))}
              fill="none"
              stroke="var(--control-line)"
            />
          ))}
          {rows.map(({ label }, i) => {
            const { x, y } = position(i, radius)
            return (
              <line
                key={label}
                x1={148}
                y1={134}
                x2={x}
                y2={y}
                stroke="var(--control-line)"
              />
            )
          })}
          <polygon
            points={polygon(rows.map(row => (radius * row.score) / max))}
            stroke="var(--brand)"
            strokeWidth={2.5}
            fill="var(--brand)"
            fillOpacity={0.14}
          />
          {rows.map(({ label, score }, i) => {
            const dot = position(i, (radius * score) / max)
            const { x, y } = position(i, 110)
            return (
              <g key={label}>
                <circle
                  cx={dot.x}
                  cy={dot.y}
                  r={4}
                  fill="var(--surface)"
                  stroke="var(--brand)"
                  strokeWidth={2.5}
                />
                <text
                  x={x}
                  y={y}
                  fill="var(--ink)"
                  fontSize={15}
                  fontWeight={600}
                  textAnchor="middle"
                >
                  {label}
                </text>
                <text
                  x={x}
                  y={y + 18}
                  fill="var(--brand)"
                  fontSize={15}
                  fontWeight={650}
                  textAnchor="middle"
                >
                  {score}/{max}
                </text>
              </g>
            )
          })}
        </svg>
      )}
      <dl className={complete && !explain ? "sr-only" : "score-values"}>
        {rows.map(({ label, score, rationale }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {!valid(score)
                ? t("research.review.unscored")
                : `${score}/${max}`}
            </dd>
            {rationale && <dd>{rationale}</dd>}
          </div>
        ))}
      </dl>
    </div>
  )
}
