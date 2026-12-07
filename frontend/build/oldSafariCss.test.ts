import postcss from 'postcss'
import { describe, expect, it } from 'vitest'
import { oldSafariCss } from './oldSafariCss.ts'

const run = (css: string) => postcss([oldSafariCss()]).process(css, { from: undefined }).css
const root = ':root { --accent: #ff0000; --surface: #0000ff; }\n'

describe('oldSafariCss fallbacks', () => {
  it('puts a fixed colour before a color-mix of two root colours', () =>
    expect(run(root + '.a { background: color-mix(in srgb, var(--accent) 25%, var(--surface)); }'))
      .toContain('background: #4000bf; background: color-mix(in srgb, var(--accent) 25%, var(--surface))'))

  it('mixing with transparent keeps the colour and lowers its alpha', () =>
    expect(run(root + '.a { fill: color-mix(in srgb, var(--accent) 14%, transparent); }'))
      .toContain('fill: rgba(255, 0, 0, 0.14); fill: color-mix('))

  it('leaves a color-mix of an unknown variable alone', () =>
    expect(run('.a { color: color-mix(in srgb, var(--nope) 50%, transparent); }'))
      .toBe('.a { color: color-mix(in srgb, var(--nope) 50%, transparent); }'))

  it('puts a vh version before a dvh value', () =>
    expect(run('.a { height: calc(100dvh - 32px); }')).toContain('height: calc(100vh - 32px); height: calc(100dvh - 32px)'))
})

describe('oldSafariCss flex gap', () => {
  it('gives the children of a flex row a left margin under .no-flex-gap', () =>
    expect(run('.row { display: flex; gap: 8px; }'))
      .toContain('.no-flex-gap .row > * + * { margin-left: 8px; margin-top: 0; }'))

  it('uses a top margin for a column', () =>
    expect(run('.col { display: flex; flex-direction: column; gap: 6px; }'))
      .toContain('.no-flex-gap .col > * + * { margin-top: 6px; margin-left: 0; }'))

  it('a direction change without display still counts as flex', () =>
    expect(run('.f { flex-direction: row; gap: 10px; }')).toContain('.no-flex-gap .f > * + * { margin-left: 10px; margin-top: 0; }'))

  it('wrapping rows space every child to the right and below', () =>
    expect(run('.w { display: flex; flex-wrap: wrap; gap: 4px 12px; }'))
      .toContain('.no-flex-gap .w > * { margin-right: 12px; margin-bottom: 4px; }'))

  it('leaves grid gaps alone', () => expect(run('.g { display: grid; gap: 10px; }')).not.toContain('no-flex-gap'))

  it('repeats margins a rule sets itself, so margin-top: auto still wins over the gap margin', () =>
    expect(run('.tile { display: flex; flex-direction: column; gap: 6px; }\n.stepper { margin-top: auto; }'))
      .toContain('.no-flex-gap .stepper { margin-top: auto; }'))
})
