#!/usr/bin/env node
// Frontend smoke test: load the running board in a real browser, fail on any
// console error / uncaught exception, and assert the board actually rendered.
// Catches runtime React bugs (e.g. Rules-of-Hooks crashes) that tsc cannot.
//
// Usage: node scripts/smoke.mjs [url]   (default http://localhost:4316)
import { chromium } from 'playwright'

const URL = process.argv[2] ?? 'http://localhost:4316'
const errors = []

const browser = await chromium.launch()
const page = await browser.newPage()
page.on('console', m => { if (m.type() === 'error') errors.push(`console.error: ${m.text()}`) })
page.on('pageerror', e => errors.push(`pageerror: ${e.message}`))
page.on('requestfailed', r => {
  // ignore favicon noise; flag real failed requests
  if (!r.url().endsWith('/favicon.ico')) errors.push(`requestfailed: ${r.url()} ${r.failure()?.errorText ?? ''}`)
})

let rendered = { ok: false }
try {
  await page.goto(URL, { waitUntil: 'networkidle', timeout: 15000 })
  // wait for real content (a card title or the empty/loading state to resolve to the board)
  await page.waitForSelector('.topbar h1', { timeout: 8000 })
  await page.waitForTimeout(1500) // let the first /api/state poll paint
  rendered = await page.evaluate(() => ({
    ok: !!document.querySelector('.topbar'),
    cards: document.querySelectorAll('.card').length,
    columns: document.querySelectorAll('.column').length,
    header: document.querySelector('.topbar')?.innerText?.replace(/\s+/g, ' ').slice(0, 80) ?? null,
    bodyEmptyText: document.querySelector('.empty')?.innerText ?? null,
  }))
} catch (e) {
  errors.push(`navigation/render: ${e.message}`)
}
await browser.close()

console.log('rendered:', JSON.stringify(rendered))
if (errors.length) {
  console.log('\n❌ FRONTEND ERRORS:')
  for (const e of errors) console.log('  -', e)
  process.exit(1)
}
if (!rendered.ok || rendered.cards === 0) {
  console.log('\n❌ board did not render content (no cards).')
  process.exit(1)
}
console.log(`\n✓ board rendered cleanly: ${rendered.cards} cards, ${rendered.columns} columns, no console errors`)
