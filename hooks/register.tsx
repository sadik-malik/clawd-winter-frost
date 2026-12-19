import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { SnowProps } from './snow'

// Rows of snow above the message box, in character cells.
const ROWS = 4

// How far the drawing reaches past the box's right edge, into the gutter, so
// the box's own edges can be found under it.
const OVERHANG = 3

// The labels' corners, which the flakes fall around: the context label (from
// clawd-context-percent) `columns` in from the box's right edge, the usage
// label (from clawd-usage-percent) `leftColumns` in from its left edge, both
// between rows `top` and `bottom`.
const CLEAR = { columns: 14, leftColumns: 28, top: ROWS - 2, bottom: ROWS - 0.4 }

// How full the context window is, 0 to 1: the drift on the box grows with it.
const fullness = atom({ plugin: 'clawd-winter-frost', key: 'fullness' } as const, 0)

// Which set of snow instances is drawn: a new number gives the snow new keys,
// so the desktop starts it afresh.
const generation = atom({ plugin: 'clawd-winter-frost', key: 'generation' } as const, 0)

// The desktop stops a Client whose frame doesn't answer a redraw within two
// seconds, which can happen while the app is busy. The snow is started again
// after that, at most RESTARTS times within RESTART_WINDOW ms, so a snow that
// keeps failing is left off rather than retried forever.
const RESTARTS = 3
const RESTART_WINDOW = 60_000
let restarts: number[] = []

// Measured as the context meter does: against the auto-compact window, from
// a `summary` breakdown, which is estimated locally and sends no requests.
async function refresh($: EngineInterface): Promise<void> {
  try {
    const { context } = await $.session.usage({ breakdown: 'summary' })
    const breakdown = context.breakdown

    if (breakdown === undefined || breakdown.rawMaxTokens <= 0) {
      return
    }

    const tokens = context.tokens ?? breakdown.totalTokens
    const value = Math.max(0, Math.min(1, tokens / breakdown.rawMaxTokens))

    await update($, fullness, () => value)
  } catch (error) {
    $.ui.log(`winter frost: context not measured: ${String(error)}`)
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await refresh($)

    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('context')) {
      await refresh($)
    }

    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    const response = yield* next(e)

    if (e.agentId === undefined) {
      await refresh($)
    }

    return response
  })

  on('session.state', async ($, e, next) => {
    if (e.status === 'idle') {
      await refresh($)
    }

    return next(e)
  })

  // A snow instance failed: start the snow again with new instances.
  on('ui.fault', async ($, e, next) => {
    if (e.module.endsWith('snow.tsx')) {
      const now = await $.clock.now()

      restarts = restarts.filter(at => now - at < RESTART_WINDOW)

      if (restarts.length < RESTARTS) {
        restarts.push(now)
        await update($, generation, n => n + 1)
      } else {
        $.ui.log(`winter frost: the snow kept failing, so it stays off until the next session: ${e.reason}`)
      }
    }

    return next(e)
  })

  // Drawn from a zero-width cell beside the message box and floated on the
  // box's top edge, so it has no card of its own. It reaches one row down into
  // the box, where the desktop cuts it, which tells the snow where the box is.
  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    if (e.surface !== 'desktop') {
      return next(e)
    }

    const { Box, Client } = $.ui.resolve(e)
    const shared = { rows: ROWS, overhang: OVERHANG, clear: CLEAR, fullness: await read($, fullness) }
    const drift: SnowProps = { ...shared, part: 'drift' }
    const flakes: SnowProps = { ...shared, part: 'flakes' }
    const round = await read($, generation)
    const width = e.props.floatColumns + OVERHANG
    const height = ROWS + 1

    // Two layers of one size: the flakes, which animate, under the drift,
    // which is drawn only when the context or the box changes.
    return (
      <Box width={0}>
        <Box position="absolute" anchor="above" right={-OVERHANG} bottom={-1} width={width} height={height}>
          <Box position="absolute" left={0} top={0} width={width} height={height}>
            <Client key={`flakes-${round}`} module="./snow.tsx" props={flakes} width="100%" height="100%" />
          </Box>
          <Box position="absolute" left={0} top={0} width={width} height={height}>
            <Client key={`drift-${round}`} module="./snow.tsx" props={drift} width="100%" height="100%" />
          </Box>
        </Box>
      </Box>
    )
  })
}
