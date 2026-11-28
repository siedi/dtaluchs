/// <reference types="node" />
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { contrast, inkOn } from "./shared/chart/theme"

const css = readFileSync(new URL("./theme.css", import.meta.url), "utf-8")

// The colour tokens of the theme, light and dark, typed once here.
const TOKENS: Record<string, [light: string, dark: string]> = {
  "--bg": ["#f3f1ef", "#14110e"],
  "--surface": ["#ffffff", "#1d1915"],
  "--surface-2": ["#ece8e3", "#2a241e"],
  "--border": ["#ddd6ce", "#3a3129"],
  "--border-strong": ["#a39280", "#726353"],
  "--text": ["#231c16", "#f3ece4"],
  "--text-2": ["#5a4f45", "#c9bcae"],
  "--text-3": ["#6b5f54", "#9a8d80"],
  "--head-bg": ["#2a211a", "#241c15"],
  "--head-text": ["#f3ece4", "#f3ece4"],
  "--head-text-2": ["#bfb2a4", "#b5a796"],
  "--brand": ["#e8a33d", "#e8a33d"],
  "--accent": ["#8a5200", "#f2b866"],
  "--on-accent": ["#ffffff", "#1a1410"],
  "--mark": ["#8a5200", "#f2b866"],
  "--link": ["#8a5200", "#f2b866"],
  "--accent-soft": ["rgba(138,82,0,.10)", "rgba(242,184,102,.14)"],
}

// Series palette.
const SERIES: Record<string, [string, string]> = {
  "--series-1": ["#2a78d6", "#3987e5"],
  "--series-2": ["#e4622d", "#d95926"],
  "--series-3": ["#019d6c", "#199e70"],
  "--series-4": ["#bf7e00", "#c98500"],
  "--series-5": ["#d26790", "#d55181"],
  "--series-6": ["#008300", "#008300"],
  "--series-7": ["#6250d6", "#9085e9"],
  "--series-8": ["#e34948", "#e66767"],
}

/** Distance of two #rrggbb colours in OKLab, × 100 (Björn Ottosson's matrices). */
function deltaE(a: string, b: string): number {
  const oklab = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    }) as [number, number, number]
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * bl)
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * bl)
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * bl)
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ]
  }
  const [x, y] = [oklab(a), oklab(b)]
  return 100 * Math.hypot(x[0]! - y[0]!, x[1]! - y[1]!, x[2]! - y[2]!)
}

/** The declarations of the first rule with this exact selector, as name to value without spaces. */
function block(selector: string): Map<string, string> {
  const start = css.indexOf(`\n${selector} {`)
  expect(start, `${selector} in theme.css`).toBeGreaterThanOrEqual(0)
  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("\n}", start))
  const map = new Map<string, string>()
  for (const m of body.matchAll(/(--[\w-]+):\s*([^;]+);/g)) map.set(m[1]!, m[2]!.replace(/\s+/g, "").toLowerCase())
  return map
}

describe("tokens of theme.css", () => {
  const light = block(":root")
  const dark = block(".dark")

  it.each(Object.entries({ ...TOKENS, ...SERIES }))("%s has the value of the spec in light and dark", (name, [l, d]) => {
    expect(light.get(name)).toBe(l.replace(/\s+/g, "").toLowerCase())
    expect(dark.get(name)).toBe(d.replace(/\s+/g, "").toLowerCase())
  })

  // Most charts stand on the page (--bg), the small distributions of field statistics and figures in a table (--surface).
  it("gives every series colour 3:1 on --bg and on --surface, light and dark", () => {
    for (const [name, [l, d]] of Object.entries(SERIES)) {
      for (const surface of ["--bg", "--surface"]) {
        expect(contrast(l, TOKENS[surface]![0]), `${name} light on ${surface}`).toBeGreaterThanOrEqual(3)
        expect(contrast(d, TOKENS[surface]![1]), `${name} dark on ${surface}`).toBeGreaterThanOrEqual(3)
      }
    }
  })

  // A selected or marked element in --accent next to a curve: the nearest series (orange, yellow, red) stay apart.
  it("keeps --accent at least ΔE 15 (OKLab × 100) from series 2, 4 and 8, light and dark", () => {
    const [accentLight, accentDark] = TOKENS["--accent"]!
    for (const name of ["--series-2", "--series-4", "--series-8"]) {
      const [l, d] = SERIES[name]!
      expect(deltaE(accentLight, l), `${name} light`).toBeGreaterThanOrEqual(15)
      expect(deltaE(accentDark, d), `${name} dark`).toBeGreaterThanOrEqual(15)
    }
  })

  // Read from theme.css, not typed: the palette and the two inks as the charts get them (chart.ts, `inkOn`). The ink
  // tokens stand in :root only.
  it("gives the text on every series colour 4,5:1 with the ink tokens, light and dark", () => {
    const [inkLight, inkDark] = [light.get("--ink-light")!, light.get("--ink-dark")!]
    expect([inkLight, inkDark].every(Boolean), "--ink-light and --ink-dark in :root").toBe(true)
    const series = [light, dark].flatMap((scheme) => [...scheme].filter(([name]) => name.startsWith("--series-")).map(([, value]) => value))
    expect(series).toHaveLength(16)
    for (const color of series) expect(contrast(inkOn(color, inkLight, inkDark), color), color).toBeGreaterThanOrEqual(4.5)
  })

  it("binds the shadcn names to the tokens", () => {
    const bound = block(":root, .dark")
    expect(Object.fromEntries(bound)).toMatchObject({
      "--background": "var(--bg)",
      "--card": "var(--surface)",
      "--popover": "var(--surface)",
      "--muted": "var(--surface-2)",
      "--input": "var(--border-strong)",
      "--primary": "var(--accent)",
      "--ring": "var(--mark)",
    })
  })

  it("has one font size scale of five steps and no sidebar or chart tokens", () => {
    expect(css).toContain("--text-*: initial;")
    expect([...css.matchAll(/^\s*--text-(xs|base|md|lg|xl):\s*(\d+)px;/gm)].map((m) => `${m[1]} ${m[2]}`)).toEqual([
      "xs 12", "base 13", "md 15", "lg 20", "xl 32",
    ])
    expect(css).not.toMatch(/--sidebar|--chart-/)
  })
})
