import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.G80_PLAYWRIGHT ?? 'playwright-core');
const url = process.env.G80_URL ?? 'http://127.0.0.1:8765';
const baseline = process.env.G80_BASELINE;
const browser = await chromium.launch({
  executablePath: process.env.G80_EDGE,
  args: ['--enable-unsafe-swiftshader'],
});

try {
  const viewport = { width: 1440, height: 900 };
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  if (baseline) {
    const old = await browser.newPage({ viewport });
    await old.goto(baseline);
    await old.locator('[data-model="g80_base.glb"]').waitFor();
    await old.screenshot({ path: 'renders/stage4_before.png' });
    await old.close();
  }

  let started;
  await page.route('**/g80_base.glb', async route => {
    started = true;
    await new Promise(resolve => setTimeout(resolve, 325));
    await route.continue();
  }, { times: 1 });
  const response = page.waitForResponse(r => r.url().endsWith('/g80_base.glb') && r.ok());
  await page.goto(url);
  await page.locator('#load-progress').waitFor();
  await page.locator('#scene[aria-busy=true]').waitFor();
  assert.equal((await (await response).body()).subarray(0, 4).toString(), 'glTF');
  assert.equal(started, true);
  await page.locator('#load-veil').waitFor({ state: 'hidden' });
  await page.locator('[data-model="g80_base.glb"]').waitFor();
  assert.equal(await page.locator('#scene').getAttribute('aria-busy'), 'false');
  assert.equal(await page.locator('#load-progress').evaluate(el => el.value), 100);
  assert.equal(await page.locator('#control-guide').isVisible(), true);
  assert.equal(await page.locator('#analysis-pane').isVisible(), false);
  if (baseline) await page.screenshot({ path: 'renders/stage4_after.png' });

  await page.locator('#dismiss-guide').click();
  await page.reload();
  await page.locator('#load-veil').waitFor({ state: 'hidden' });
  assert.equal(await page.locator('#control-guide').isVisible(), false);
  await page.locator('#tab-custom').focus();
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.locator('#tab-info').getAttribute('aria-selected'), 'true');
  assert.match(await page.locator('#info-pane').textContent(), /5,005/);
  assert.match(await page.locator('#info-pane').textContent(), /304 PS/);
  assert.equal(await page.locator('#info-colors').textContent().then(value => value.split('·').length), 9);
  assert.equal(await page.locator('.tabs [aria-selected=true]').count(), 1);
  await page.locator('#tab-custom').click();

  const initial = await page.locator('canvas').screenshot();
  const reveal = async selector => {
    const details = page.locator(selector).locator('xpath=ancestor::details');
    if (await details.count() && !await details.evaluate(node => node.open)) await details.locator('summary').click();
  };
  for (const field of ['paints', 'wheels', 'tires']) {
    await reveal('#' + field);
    const option = page.locator('#' + field + ' button').last();
    await option.click();
    assert.equal(await option.getAttribute('aria-pressed'), 'true');
  }
  assert.match(await page.locator('#wheel-summary').textContent(), /터빈.*올시즌.*245\/50/);
  await page.locator('#size').fill('21');
  assert.match(await page.locator('#size-label').textContent(), /21/);
  assert.match(await page.locator('#wheel-summary').textContent(), /가상 림/);
  assert.notDeepEqual(await page.locator('canvas').screenshot(), initial);

  await reveal('[data-view=front]');
  for (const view of ['front', 'rear', 'side', 'right', 'front45', 'rear45', 'free']) {
    const button = page.locator('[data-view=' + view + ']');
    await button.click();
    assert.equal(await button.getAttribute('aria-pressed'), 'true');
  }
  await page.locator('#camera-reset').click();
  assert.equal(await page.locator('#view-label').textContent(), '전면 45도');
  assert.equal(await page.locator('#size').inputValue(), '21');

  await page.locator('#tab-analysis').click();
  assert.equal(await page.locator('#custom-pane').isVisible(), false);
  for (const index of [1, 2, 0]) {
    const option = page.locator('#modes button').nth(index);
    await option.click();
    assert.equal(await option.getAttribute('aria-pressed'), 'true');
  }
  for (const view of ['orthoFront', 'orthoSide']) {
    const button = page.locator('[data-view=' + view + ']');
    await button.click();
    assert.equal(await button.getAttribute('aria-pressed'), 'true');
  }
  for (const id of ['axis', 'dimensions']) {
    await page.locator('#' + id).click();
    assert.equal(await page.locator('#' + id).getAttribute('aria-pressed'), 'true');
  }
  assert.match(await page.locator('#mesh-stats').textContent(), /삼각형.*정점/);
  await page.waitForFunction(() => /\d+ FPS/.test(document.querySelector('#fps').textContent));

  await page.locator('#tab-custom').click();
  const canvas = page.locator('canvas');
  const width = () => canvas.evaluate(element => element.width);
  await page.locator('#quality').selectOption('low');
  const low = await width();
  await page.locator('#quality').selectOption('balanced');
  const balanced = await width();
  await page.locator('#quality').selectOption('high');
  assert.ok(low < balanced && balanced < await width());
  await page.locator('.panel [data-panel-toggle]').click();
  assert.equal(await page.locator('#settings-panel').evaluate(node => node.inert), true);
  await page.locator('.stage-toggle').click();
  assert.equal(await page.locator('#settings-panel').evaluate(node => node.inert), false);

  const fullscreen = page.locator('.masthead [data-fullscreen]');
  if (await fullscreen.isVisible()) {
    await fullscreen.click();
    await page.waitForFunction(() => document.fullscreenElement?.id === 'showroom');
    assert.equal(await page.locator('.dock [data-fullscreen]').getAttribute('aria-pressed'), 'true');
    await page.locator('.dock [data-fullscreen]').click();
    await page.waitForFunction(() => !document.fullscreenElement);
  }

  await page.locator('#reset').click();
  assert.equal(await page.locator('#size').inputValue(), '18');
  assert.equal(await page.locator('#quality').inputValue(), 'balanced');
  assert.equal(await page.locator('#axis').getAttribute('aria-pressed'), 'false');
  assert.equal(await page.locator('#spin').getAttribute('aria-pressed'), 'false');
  await page.locator('#spin').click();
  assert.equal(await page.locator('#spin').getAttribute('aria-pressed'), 'true');
  await page.locator('#camera-reset').click();
  assert.equal(await page.locator('#spin').getAttribute('aria-pressed'), 'false');

  const phase = (name, value) => page.waitForFunction(
    ([key, status]) => document.querySelector('#scene').dataset[key] === status, [name, value]);
  const parts = ['Door_FL', 'Door_FR', 'Door_RL', 'Door_RR', 'Trunk'];
  await reveal('[data-part=Door_FL]');
  for (const name of parts) {
    const control = page.locator('[data-part="' + name + '"]');
    await control.click();
    await phase(name, 'open');
    assert.equal(await control.locator('.shown-state').textContent(), '열림');
    await control.click();
    await phase(name, 'closed');
    assert.equal(await control.locator('.shown-state').textContent(), '닫힘');
  }
  const head = page.locator('[data-lamp="MLA Emitters"]');
  const tail = page.locator('[data-lamp="Tail Emitters"]');
  await reveal('[data-lamp="MLA Emitters"]');
  const lampsOn = await canvas.screenshot();
  await head.click();
  assert.equal(await head.locator('.shown-state').textContent(), '꺼짐');
  assert.notDeepEqual(await canvas.screenshot(), lampsOn);
  await tail.click();
  assert.equal(await tail.locator('.shown-state').textContent(), '꺼짐');
  await head.click();
  await tail.click();

  await page.locator('#all-doors').click();
  for (const name of parts.slice(0, 4)) await phase(name, 'open');
  await page.locator('[data-part="Trunk"]').click();
  await phase('Trunk', 'open');
  await page.locator('#paints button').nth(4).click();
  await page.locator('#camera-reset').click();
  const [viewWidth, viewHeight] = await canvas.evaluate(element => [element.width, element.height]);
  const pngDimensions = async (value, filename) => {
    await page.locator('#png-size').selectOption(value);
    const pending = page.waitForEvent('download');
    await page.locator('#save-png').click();
    const download = await pending;
    assert.equal(download.suggestedFilename(), filename);
    if (value === 'hd') await download.saveAs('renders/stage4_capture_fhd.png');
    const png = await readFile(await download.path());
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.match(await page.locator('#action-status').textContent(), /저장했습니다/);
    return [png.readUInt32BE(16), png.readUInt32BE(20)];
  };
  assert.deepEqual(await pngDimensions('view', 'Genesis-G80-Showroom.png'), [viewWidth, viewHeight]);
  assert.deepEqual(await pngDimensions('hd', 'Genesis-G80-Showroom-FHD.png'), [1920, 1080]);
  for (const name of parts) assert.equal(await page.locator('#scene').evaluate((el, key) => el.dataset[key], name), 'open');
  assert.equal(await canvas.evaluate(el => el.width), viewWidth);
  await page.locator('#all-doors').click();
  for (const name of parts.slice(0, 4)) await phase(name, 'closed');
  await page.locator('#reset').click();
  await phase('Trunk', 'closed');

  const box = await canvas.boundingBox();
  const beforeDrag = await canvas.screenshot();
  await page.mouse.move(box.x + 545, box.y + 400);
  await page.mouse.down();
  await page.mouse.move(box.x + 675, box.y + 445, { steps: 8 });
  await page.mouse.up();
  await page.mouse.wheel(0, -190);
  assert.notDeepEqual(await canvas.screenshot(), beforeDrag);
  assert.deepEqual(errors, []);

  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
  });
  await mobile.goto(url);
  await mobile.locator('#load-veil').waitFor({ state: 'hidden' });
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), 390);
  if (baseline) await mobile.screenshot({ path: 'renders/stage4_mobile.png' });
  await mobile.locator('#tab-analysis').tap();
  assert.equal(await mobile.locator('#analysis-pane').isVisible(), true);
  await mobile.locator('#tab-info').tap();
  assert.match(await mobile.locator('#info-pane').textContent(), /3,010/);
  await mobile.setViewportSize({ width: 320, height: 700 });
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), 320);

  const failure = await browser.newPage();
  await failure.route('**/g80_base.glb', route => route.fulfill({ status: 404 }));
  await failure.goto(url);
  await failure.locator('#error').filter({ hasText: '불러오지 못했습니다' }).waitFor();
  assert.equal(await failure.locator('#reset').isDisabled(), true);
  await failure.locator('#tab-info').click();
  assert.equal(await failure.locator('#info-pane').isVisible(), true);
  console.log(JSON.stringify({ version: browser.version(), viewSize: [viewWidth, viewHeight], fhd: [1920, 1080],
    mobileWidths: [390, 320], checks: 'GLB loading and failure, tabs and keyboard, panel, quality, full screen, cameras, orbit, body options, doors, lighting, reset, both PNG sizes and mobile' }));
} finally {
  await browser.close();
}

