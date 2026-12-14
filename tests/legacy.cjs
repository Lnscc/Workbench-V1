// Run with Node.js 24 and Playwright. No user profile or network required.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');

test('legacy boards survive individual export, reload and transfer', async t => {
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  const output = path.join(__dirname, '../test-results/legacy');
  await fs.mkdir(output, { recursive: true });

  async function openEditor() {
    const page = await browser.newPage();
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'http://localhost' || !/^\/(legacy\.html|art[0-3]\.jpg)$/.test(url.pathname))
        return route.abort();
      return route.fulfill({ path: path.join(__dirname, '../dist', url.pathname) });
    });
    await page.goto('http://localhost/legacy.html');
    await page.waitForFunction(() => window.indexedDB && typeof db !== 'undefined' && db);
    page.setDefaultTimeout(5000);
    return page;
  }

  async function load(page, data) {
    await page.locator('#load').setInputFiles({
      name: 'board.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data))
    });
  }

  async function exportFile(page, format, filename) {
    await page.locator('#out').click();
    const download = page.waitForEvent('download', { timeout: 5000 });
    await page.locator('dialog button').filter({ hasText: format }).click();
    const target = path.join(output, filename);
    await (await download).saveAs(target);
    return fs.readFile(target);
  }

  const page = await openEditor();
  const original = await page.evaluate(() => board());
  const first = await page.evaluate(() => {
    const copy = structuredClone(board());
    copy.name = 'Referenz';
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#008888';
    ctx.fillRect(0, 0, 32, 32);
    copy.items.push(
      { k:'image', t:'Eigene Grafik', src:canvas.toDataURL(), x:0,y:560,w:150,h:150 },
      { k:'text', t:'Test', body:'Grüße aus Köln', x:200,y:560,w:250,h:140 }
    );
    return copy;
  });
  assert.equal(first.items.filter(item => item.src?.startsWith('art')).length, 4);
  assert.ok(first.items.some(item => item.fav && item.comments.length));
  const second = structuredClone(first);
  second.items.at(-1).body = 'Andere Fassung';
  const copies = [];
  for (const [i, expected] of [first, second].entries()) {
    await load(page, expected);
    await page.waitForFunction(n => boards.length === n, i + 2);
    const json = JSON.parse(await exportFile(page, 'JSON', i + '.json'));
    assert.deepEqual(json, expected);
    copies.push(json);
    const png = await exportFile(page, 'PNG', i + '.png');
    assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16), 2144);
    assert.equal(png.readUInt32BE(20), 1564);
  }

  await page.reload();
  await page.waitForFunction(() => idx === 2);
  assert.deepEqual(await page.evaluate(() => boards), [original, first, second]);
  const fresh = await openEditor();
  for (const copy of copies) await load(fresh, copy);
  await fresh.waitForFunction(() => idx === 2);
  await fresh.waitForFunction(() => [...document.querySelectorAll('.card img')].filter(im => im.naturalWidth).length === 5);
  await load(fresh, { name:'Fehler', items:[{ k:'unknown' }] });
  await fresh.getByText('Ungültige Boarddatei').waitFor();
  assert.deepEqual(await fresh.evaluate(() => boards), [original, first, second]);
});
