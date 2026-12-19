# clawd-winter-frost

A Claude Code mod for the desktop app: a drift of snow sitting on top of the message box, with flakes falling onto it.

## What it shows

- **A snow drift on the message box.** A soft ridge of snow runs along the box's top edge. It's pale blue at the base, lighter toward the top, with a faint blue line along its upper edge. It thins away at both ends and stays clear of the box's rounded corners.
- **Grows with the context.** The drift is thin in a fresh conversation and gets deeper as the context window fills. It's measured the same way as the context meter, so it settles back down after a compaction.
- **Falling flakes.** Small flakes drift down above the box and fade into the drift as they reach it. More flakes fall as the context fills.
- **Out of the way.** It floats above the message box, takes no room in the layout and covers none of the app's controls. It falls around the label of [clawd-context-percent](https://github.com/sadik-malik/clawd-context-percent) if you use that too.
- **Calm when you're not looking.** The snow rests while the window is in the background, and holds still if you've asked for reduced motion.

It shows in the desktop app's Code tab only.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install clawd-winter-frost --marketplace sadik-malik/clawd-winter-frost
```

Answer `y` to add the marketplace, then pick a scope.

From a shell:

```
claude plugin install clawd-winter-frost --marketplace sadik-malik/clawd-winter-frost
```

If your `claude` is too old for `--marketplace`, add the marketplace first:

```
claude plugin marketplace add sadik-malik/clawd-winter-frost
claude plugin install clawd-winter-frost@clawd-winter-frost
```

In the desktop app: click **+** next to the prompt box, then **Plugins**, **Add marketplace** with `sadik-malik/clawd-winter-frost`, then **Add** on clawd-winter-frost.

Start a new session to see it.

## Update

```
claude plugin marketplace update clawd-winter-frost
claude plugin update clawd-winter-frost@clawd-winter-frost
```

Then start a new session.

## Adjusting it

The look is set by a few constants near the top of `hooks/snow.tsx`:

- `INSET`: columns kept clear at each end of the box, beside its rounded corners.
- `DEPTH_MIN` and `DEPTH_GROWTH`: how deep the drift is, in rows, with an empty context and how much deeper it gets as the context fills.
- `BANDS` and `RIM`: the drift's colors, from its base to its top, and the line along its top edge.
- `SINK`: how far a flake sinks into the drift as it fades out.

`ROWS` in `hooks/register.tsx` is how many rows above the box the flakes fall through.

## How it works

The mod draws from the small cell the desktop app offers beside the message box, as a floating layer anchored to the box's top edge, so it has no card of its own. That layer reaches one row down into the box, where the app cuts it off. That cut tells the snow exactly where the box's edges are, so the drift matches the box's width.

The snow itself is a small module that runs in the app, drawn as two layers. The drift is built from small boxes of color and drawn only when the context or the message box changes. The flakes are the only part that animates: a few dozen characters, moved about 14 times a second, and paused while the window isn't focused. If the app is too busy to redraw the snow within two seconds, the desktop stops it; the mod then starts it again, up to three times a minute. The hooks module measures how full the context is after each model response and whenever the session goes idle, and passes that to the animation.

## Files

- `.claude-plugin/plugin.json`: the manifest
- `.claude-plugin/marketplace.json`: makes this repository installable
- `hooks/hooks.json`: names the hooks module
- `hooks/register.tsx`: measures the context and places the snow
- `hooks/snow.tsx`: the animation
- `types/index.d.ts`: the type of the value the mod keeps in session state
