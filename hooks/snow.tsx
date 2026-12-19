import type { Beneath, ClientModule, ClientSurface, RenderChildren } from 'claude-code'

// What the hooks module hands the snow: which part this instance draws, how
// many rows it falls through, how far the region reaches past the box's right
// edge, the corner left clear for the context label, and how full the context
// window is, 0 to 1, which the drift on the box grows with.
//
// The drift and the flakes are two instances of this module. The drift has no
// timer: it is drawn when the context, the box or the window changes, and the
// same drawing is handed back while none of them has. The flakes are the one
// part that animates, a few dozen characters.
export type SnowProps = {
  part: 'drift' | 'flakes'
  rows: number
  overhang: number
  clear: { columns: number; leftColumns: number; top: number; bottom: number }
  fullness: number
}

type Flake = { x: number; y: number; speed: number; sway: number; phase: number; glyph: string; alpha: number }

type State = { flakes: Flake[]; time: number }

const TICK = 70

// Samples of the drift per column, and about how wide a column is, in pixels.
const PER_COLUMN = 3
const PIXELS_PER_COLUMN = 9.6

// The drift's depth, in rows: thin with an empty context, deeper as it fills.
const DEPTH_MIN = 0.24
const DEPTH_GROWTH = 0.56

// Columns kept clear at each end of the box, beside its rounded corners.
const INSET = 2.5

// Columns at each end over which the drift thins away, over the box's corners.
const TAPER = 3

// The drift's colors, from its base on the box to its top: pale blue snow
// lit to near white on top, with a faint blue line along its upper edge.
const BANDS = [
  { top: 0.08, color: '#a8ccf0eb' },
  { top: 0.16, color: '#bad6f3ee' },
  { top: 0.26, color: '#cde1f7f2' },
  { top: 0.4, color: '#dfebfbf6' },
  { top: 9, color: '#ebf5fffa' },
]
const RIM = '#5c98d861'
const RIM_ROWS = 0.04

// Rows are rounded to this before neighbors merge into one box.
const QUANTUM = 0.015

// How far the drift reaches down past the box's edge, so no gap shows there.
const OVERLAP = 0.06

// How far into the drift a flake sinks, in rows, as it fades out on landing.
const SINK = 0.25

function clamp(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function fallingFlake(rows: number, y?: number): Flake {
  return {
    x: Math.random(),
    y: y ?? Math.random() * rows,
    speed: 0.045 + Math.random() * 0.055,
    sway: 0.6 + Math.random() * 1.2,
    phase: Math.random() * Math.PI * 2,
    glyph: Math.random() < 0.7 ? '·' : '•',
    alpha: 0.35 + Math.random() * 0.5,
  }
}

// The drift's depth at a sample: gently uneven, deeper as the context fills,
// and thinning to nothing at the ends.
function restingDepth(index: number, count: number, fullness: number): number {
  const base = DEPTH_MIN + DEPTH_GROWTH * Math.pow(clamp(fullness), 1.8)
  const px = (index / PER_COLUMN) * PIXELS_PER_COLUMN
  const unevenness = 0.72 + 0.16 * Math.sin(px * 0.045 + 1) + 0.08 * Math.sin(px * 0.13 + 4) + 0.04 * Math.sin(px * 0.31)
  const fromEnd = Math.min(index, count - 1 - index) / PER_COLUMN
  const inward = clamp(fromEnd / TAPER)

  return base * unevenness * Math.sqrt(1 - (1 - inward) * (1 - inward))
}

function sampleCount(width: number): number {
  return Math.max(2, Math.round(width * PER_COLUMN))
}

// The message box, found as the cut the region's lowest row makes: the region
// reaches one row down into the box, and the desktop cuts a float there across
// the box's whole width. Absent that, the region's own width less the overhang.
function boxSpan(beneath: readonly Beneath[], columns: number, rows: number, overhang: number): { left: number; width: number } {
  let best: Beneath | undefined

  for (const shape of beneath) {
    const isBox = shape.kind === 'interface' && shape.y >= rows - 0.5 && shape.y < rows + 1

    if (isBox && (best === undefined || shape.columns > best.columns)) {
      best = shape
    }
  }

  if (best !== undefined && best.columns > 10) {
    return { left: Math.max(0, best.x), width: Math.min(best.columns, columns - Math.max(0, best.x)) }
  }

  return { left: 0, width: Math.max(0, columns - overhang) }
}

// Where the snow lies: the box, less some room at each end, so it stays clear
// of the box's rounded corners.
function span(beneath: readonly Beneath[], columns: number, rows: number, overhang: number): { left: number; width: number } {
  const box = boxSpan(beneath, columns, rows, overhang)

  return { left: box.left + INSET, width: Math.max(0, box.width - INSET * 2) }
}

// The drift's boxes: for each color band, the runs of samples whose snow
// reaches into it, cut to the band, merged where neighbors match; then the
// faint line along its top.
function driftBoxes(Box: ClientSurface<State>['elements']['Box'], left: number, width: number, rows: number, fullness: number): RenderChildren[] {
  const count = sampleCount(width)
  const sampleWidth = width / count
  const depths = Array.from({ length: count }, (_, i) => restingDepth(i, count, fullness))
  const snow: RenderChildren[] = []
  let below = -OVERLAP

  for (const [b, band] of BANDS.entries()) {
    let start = 0
    let current = -1

    for (let i = 0; i <= count; i++) {
      const depth = i < count ? (depths[i] ?? 0) : -1
      const reach = depth > below ? Math.round(Math.min(depth, band.top) / QUANTUM) * QUANTUM : -1

      if (reach === current) {
        continue
      }

      if (current > below) {
        snow.push(
          <Box
            key={`b${b}-${start}`}
            position="absolute"
            left={left + start * sampleWidth}
            top={rows - current}
            width={(i - start) * sampleWidth}
            height={current - below}
            backgroundColor={band.color}
          />,
        )
      }

      start = i
      current = reach
    }

    below = band.top
  }

  let start = 0
  let current = -1

  for (let i = 0; i <= count; i++) {
    const depth = i < count ? (depths[i] ?? 0) : -1
    const top = depth > 0.02 ? Math.round(depth / QUANTUM) * QUANTUM : -1

    if (top === current) {
      continue
    }

    if (current > 0) {
      snow.push(
        <Box key={`r${start}`} position="absolute" left={left + start * sampleWidth} top={rows - current} width={(i - start) * sampleWidth} height={RIM_ROWS} backgroundColor={RIM} />,
      )
    }

    start = i
    current = top
  }

  return snow
}

// The last drift drawn and what it was drawn for: while those stay the same,
// as they do through every scroll and streamed line, the same drawing is
// handed back without working it out again.
let drawn: { at: string; tree: ReturnType<ClientModule<SnowProps, State>> } | undefined

const Drift: ClientModule<SnowProps, State> = (props, surface) => {
  const { Box } = surface.elements
  const { left, width } = span(surface.beneath, surface.columns, props.rows, props.overhang)
  const at = [left, width, surface.columns, surface.rows, props.rows, props.fullness.toFixed(3)].join(' ')

  if (drawn?.at !== at) {
    drawn = {
      at,
      tree: (
        <Box width={surface.columns} height={surface.rows}>
          {driftBoxes(Box, left, width, props.rows, props.fullness)}
        </Box>
      ),
    }
  }

  return drawn.tree
}

// One moment on: flakes fall and sway, and one that has sunk into the drift
// is replaced by a new one above.
function step(state: State, props: SnowProps, width: number): State {
  const seconds = TICK / 1000
  const count = sampleCount(width)
  const visible = Math.round(20 + 24 * Math.pow(clamp(props.fullness), 1.5))
  const flakes = state.flakes.map((flake, n) => {
    if (n >= visible) {
      return flake
    }

    const y = flake.y + flake.speed
    const sample = Math.round(flake.x * (count - 1))
    const floor = props.rows - restingDepth(sample, count, props.fullness) + SINK

    return y < floor ? { ...flake, y } : fallingFlake(props.rows, -0.4 - Math.random())
  })

  return { flakes, time: state.time + seconds }
}

// The props of the flakes' latest draw, for their timer, which outlives the
// draw that started it.
let latest: SnowProps | undefined

const Flakes: ClientModule<SnowProps, State> = (props, surface) => {
  const { Box, Text } = surface.elements

  latest = props
  const rows = props.rows
  const { left, width } = span(surface.beneath, surface.columns, rows, props.overhang)

  if (surface.state === undefined) {
    const flakes: Flake[] = []

    for (let i = 0; i < 44; i++) {
      flakes.push(fallingFlake(rows))
    }

    surface.setState({ flakes, time: 0 })
    surface.every(TICK, () => {
      const state = surface.state

      if (state === undefined || !surface.isWindowFocused || surface.isMotionReduced) {
        return
      }

      const current = latest ?? props
      const now = span(surface.beneath, surface.columns, rows, current.overhang)

      surface.setState(step(state, current, now.width))
    })

    return <Box />
  }

  const state = surface.state
  const count = sampleCount(width)
  const right = left + width
  const visible = Math.round(20 + 24 * Math.pow(clamp(props.fullness), 1.5))
  const flakes = []

  for (const [i, flake] of state.flakes.slice(0, visible).entries()) {
    if (flake.y < 0) {
      continue
    }

    const x = left + flake.x * (width - 1) + Math.sin(state.time * flake.sway + flake.phase) * 0.5

    if (x < left || x > right - 1) {
      continue
    }

    const isInLabelRow = flake.y > props.clear.top && flake.y < props.clear.bottom
    const isInCorner = isInLabelRow && (x > right - props.clear.columns || x < left - INSET + props.clear.leftColumns)

    if (isInCorner) {
      continue
    }

    // Faded in as it enters at the top, and out as it sinks into the drift.
    const surfaceY = rows - restingDepth(Math.round(flake.x * (count - 1)), count, props.fullness)
    const fadeIn = clamp(flake.y / 1.1)
    const fadeOut = clamp((surfaceY + SINK - flake.y) / SINK)
    const alpha = Math.round(255 * clamp(flake.alpha * fadeIn * fadeOut))

    flakes.push(
      <Box key={`f${i}`} position="absolute" left={x} top={flake.y - 0.5} width={1} height={1}>
        <Text color={`#6ea2da${alpha.toString(16).padStart(2, '0')}`}>{flake.glyph}</Text>
      </Box>,
    )
  }

  return (
    <Box width={surface.columns} height={surface.rows}>
      {flakes}
    </Box>
  )
}

const Snow: ClientModule<SnowProps, State> = (props, surface) => (props.part === 'drift' ? Drift(props, surface) : Flakes(props, surface))

export default Snow
