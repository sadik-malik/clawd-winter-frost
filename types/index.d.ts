export type Fullness = number

declare module 'claude-code' {
  interface PluginState {
    'clawd-winter-frost': { fullness: Fullness; generation: number }
  }
}
