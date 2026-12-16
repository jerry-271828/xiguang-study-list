import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

test('does not replace untouched tasks when one status changes', async ({ page }) => {
  await page.evaluate(() => {
    window.__untouchedTask = document.querySelector('[data-task-index="1"]');
  });

  await page.locator('[data-status-index="0"]').click();

  await expect(page.locator('[data-task-index="0"]')).toHaveClass(/done/);
  expect(await page.evaluate(() => window.__untouchedTask === document.querySelector('[data-task-index="1"]'))).toBe(true);
});

test('keeps the day DOM stable while toggling the menu and quote favorite', async ({ page }) => {
  await page.evaluate(() => {
    window.__stableTask = document.querySelector('[data-task-index="0"]');
  });

  await page.locator('[data-action="menu"]').click();
  await expect(page.locator('.menu-sheet')).toHaveClass(/is-open/);
  expect(await page.evaluate(() => window.__stableTask === document.querySelector('[data-task-index="0"]'))).toBe(true);

  await page.locator('.menu-head [data-action="close-menu"]').click();
  await page.locator('[data-action="like"]').click();
  await expect(page.locator('[data-action="like"]')).toHaveClass(/is-liked/);
  expect(await page.evaluate(() => window.__stableTask === document.querySelector('[data-task-index="0"]'))).toBe(true);
});

test('keeps missed task geometry inside the original row', async ({ page }) => {
  const task = page.locator('[data-task-index="0"]');
  const initial = await task.boundingBox();

  await page.locator('[data-status-index="0"]').click();
  await page.locator('[data-status-index="0"]').click();
  await expect(task).toHaveClass(/missed/);
  await page.waitForTimeout(450);
  const missed = await task.evaluate(element => {
    const rect = element.getBoundingClientRect();
    return {
      x: rect.x,
      width: rect.width,
      height: rect.height,
      borderRadius: getComputedStyle(element).borderRadius
    };
  });

  expect(Math.abs(missed.x - initial.x)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(missed.width - initial.width)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(missed.height - initial.height)).toBeLessThanOrEqual(0.5);
  expect(missed.borderRadius).toBe('0px');
});

test('grows editable task lines, wraps with repeated rules, and centers row controls', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const input = page.locator('[data-extra-index="3"]');
  const task = page.locator('[data-task-index="3"]');
  const initialInput = await input.boundingBox();

  await input.fill('disjffnvidsfb');
  const shortInput = await input.boundingBox();
  expect(shortInput.width).toBeGreaterThan(initialInput.width);
  expect(Math.abs(shortInput.height - initialInput.height)).toBeLessThanOrEqual(1);

  let wrapLength = 1;
  for (; wrapLength <= 80; wrapLength += 1) {
    await input.fill('测'.repeat(wrapLength));
    if (await task.locator('.line-input-rule').count() > 1) break;
  }
  expect(wrapLength).toBeLessThanOrEqual(80);
  const justWrappedWidths = await task.locator('.line-input-rule').evaluateAll(rules => rules.map(rule => rule.getBoundingClientRect().width));
  expect(justWrappedWidths).toHaveLength(2);
  expect(justWrappedWidths[1]).toBeLessThan(justWrappedWidths[0] / 2);

  await input.fill('测'.repeat(wrapLength + 4));
  const grownSecondLineWidths = await task.locator('.line-input-rule').evaluateAll(rules => rules.map(rule => rule.getBoundingClientRect().width));
  expect(grownSecondLineWidths).toHaveLength(2);
  expect(grownSecondLineWidths[1]).toBeGreaterThan(justWrappedWidths[1] + 10);

  await input.fill('这是一段需要在达到一行上限之后自动换行并继续显示新横线的待办事项内容'.repeat(3));
  const metrics = await task.evaluate(element => {
    const inputElement = element.querySelector('.line-input');
    const content = element.querySelector('.task-content');
    const number = element.querySelector('.task-number');
    const button = element.querySelector('.status-button');
    const taskRect = element.getBoundingClientRect();
    const inputRect = inputElement.getBoundingClientRect();
    const contentRect = content.getBoundingClientRect();
    const numberRect = number.getBoundingClientRect();
    const buttonRect = button.getBoundingClientRect();
    const taskCenter = taskRect.top + taskRect.height / 2;
    return {
      inputHeight: inputRect.height,
      inputRight: inputRect.right,
      contentRight: contentRect.right,
      scrollHeight: inputElement.scrollHeight,
      clientHeight: inputElement.clientHeight,
      taskHeight: taskRect.height,
      numberCenterDelta: Math.abs(numberRect.top + numberRect.height / 2 - taskCenter),
      buttonCenterDelta: Math.abs(buttonRect.top + buttonRect.height / 2 - taskCenter),
      ruleWidths: [...element.querySelectorAll('.line-input-rule')].map(rule => rule.getBoundingClientRect().width)
    };
  });

  expect(metrics.inputHeight).toBeGreaterThan(shortInput.height * 2);
  expect(metrics.taskHeight).toBeGreaterThan(58);
  expect(metrics.inputRight).toBeLessThanOrEqual(metrics.contentRight + 0.5);
  expect(metrics.scrollHeight).toBeLessThanOrEqual(metrics.clientHeight + 1);
  expect(metrics.numberCenterDelta).toBeLessThanOrEqual(0.5);
  expect(metrics.buttonCenterDelta).toBeLessThanOrEqual(0.5);
  expect(metrics.ruleWidths.length).toBeGreaterThan(2);

  for (let turn = 0; turn < 6; turn += 1) {
    await input.fill('短');
    await input.fill('循环输入用于确认横线节点不会持续累积'.repeat(4));
  }
  await input.fill('短');
  expect(await task.locator('.line-input-rule').count()).toBe(1);
  expect(await page.locator('[data-line-input-measure]').count()).toBe(2);
  expect(await page.locator('[data-line-input-measure]').evaluateAll(elements => elements.every(element => element.textContent === ''))).toBe(true);
});

test('keeps the page canvas anchored during rapid mobile paging', async ({ page }) => {
  const samples = [];
  for (let turn = 0; turn < 5; turn += 1) {
    await page.locator('[data-action="next-day"]').click();
    samples.push(...await page.evaluate(async () => {
      const frames = [];
      for (let frame = 0; frame < 4; frame += 1) {
        await new Promise(requestAnimationFrame);
        const pageElement = document.querySelector('#app > .page');
        const rect = pageElement.getBoundingClientRect();
        frames.push({
          left: rect.left,
          right: rect.right,
          width: rect.width,
          viewport: innerWidth,
          transform: getComputedStyle(pageElement).transform
        });
      }
      return frames;
    }));
  }

  for (const frame of samples) {
    expect(Math.abs(frame.left)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(frame.right - frame.viewport)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(frame.width - frame.viewport)).toBeLessThanOrEqual(0.5);
    expect(frame.transform).toBe('none');
  }
  await expect(page.locator('.page-turn-host')).toHaveCount(1);
});

test('uses StPageFlip while the live page stays fixed', async ({ page }) => {
  await page.locator('[data-action="next-day"]').click();

  const turnState = await page.evaluate(() => {
    const element = document.querySelector('[data-page-turn="next"]');
    return {
      attached: Boolean(element),
      model: element?.dataset.pageTurnModel,
      pointerEvents: element ? getComputedStyle(element).pointerEvents : null
    };
  });
  expect(turnState).toEqual({ attached: true, model: 'st-page-flip', pointerEvents: 'none' });

  const geometry = await page.locator('#app > .page').evaluate(element => {
    const rect = element.getBoundingClientRect();
    return {
      left: rect.left,
      right: rect.right,
      viewport: innerWidth,
      transform: getComputedStyle(element).transform
    };
  });
  expect(Math.abs(geometry.left)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(geometry.right - geometry.viewport)).toBeLessThanOrEqual(0.5);
  expect(geometry.transform).toBe('none');
  await expect(page.locator('.date-heading strong')).toHaveText('07 / 14');
  const runningFiniteAnimations = await page.locator('#app > .page').evaluate(element => element.getAnimations({ subtree: true })
    .filter(animation => animation.effect.getTiming().iterations !== Infinity && animation.playState === 'running')
    .map(animation => animation.animationName));
  expect(runningFiniteAnimations).toEqual([]);
});

test('preserves the live typography roles in page-turn snapshots', async ({ page }) => {
  const fontState = await page.evaluate(() => window.__study.getPageTurnFontState());

  expect(fontState.forcesUniversalFont).toBe(false);
  expect(fontState.serifStack).toContain('Noto Serif SC');
  expect(fontState.sansStack).toContain('Urbanist');
  const fontFamilies = value => value.split(',').map(family => family.trim().replace(/^['"]|['"]$/g, ''));
  expect(fontFamilies(fontState.dateFamily)).toEqual(fontFamilies(fontState.numericStack));
  expect(fontState.dateFamily).not.toContain('Urbanist');

  const numericRoles = await page.locator('#app > .page').evaluate(element => {
    const selectors = ['.date-heading strong', '.task-number', '.task-content'];
    return selectors.map(selector => getComputedStyle(element.querySelector(selector)).fontFamily);
  });
  expect(numericRoles.every(family => fontFamilies(family)[0] === 'Xiguang Numerals')).toBe(true);

  await expect(page.locator('.page-turn-host')).toHaveAttribute('data-page-turn-font-mode', 'embedded-webfonts');
});

test('matches live text pixels when switching to the flip canvas', async ({ page }) => {
  await page.waitForFunction(() => window.__study.isPageTurnReady());
  await page.evaluate(() => Promise.all(document.querySelector('.page').getAnimations({ subtree: true })
    .filter(animation => animation.effect.getTiming().iterations !== Infinity)
    .map(animation => animation.finished)));
  const live = await page.screenshot();
  const differences = await page.evaluate(async png => {
    const screen = new Image();
    screen.src = 'data:image/png;base64,' + png;
    await screen.decode();
    const canvas = window.__study.getPageTurnCanvas();
    const reference = document.createElement('canvas');
    reference.width = canvas.width;
    reference.height = canvas.height;
    reference.getContext('2d').drawImage(screen, 0, 0);

    return ['.quote > span:nth-child(2)', '.date-heading strong', '.date-heading span', '.task-number', '.task-content > span'].map(selector => {
      const range = document.createRange();
      range.selectNodeContents(document.querySelector(selector));
      const { x, y, width, height } = range.getBoundingClientRect();
      const rect = [x, y, width, height].map(value => Math.round(value * devicePixelRatio));
      const pixels = node => node.getContext('2d').getImageData(...rect).data;
      const before = pixels(reference);
      const after = pixels(canvas);
      // Compare the strokes, ignoring paper grain and minor antialiasing.
      let ink = 0;
      let changed = 0;
      for (let i = 0; i < before.length; i += 4) {
        if (before[i] < 215) ink++;
        if (Math.abs(before[i] - after[i]) > 25) changed++;
      }
      return { selector, ratio: changed / ink };
    });
  }, live.toString('base64'));
  for (const { selector, ratio } of differences) expect(ratio, selector).toBeLessThan(.15);
});

test('keeps both sides of the page dark after switching system themes', async ({ page }) => {
  await page.waitForFunction(() => window.__study.isPageTurnReady());
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForFunction(() => {
    const engine = window.__study.getPageTurnEngine();
    const paper = getComputedStyle(document.documentElement).getPropertyValue('--paper').trim();
    return window.__study.isPageTurnReady() &&
      engine.pageFlip.getPageCollection().getPages().every(p => p.pageTurnBacksideStyle.paperColor === paper);
  });
  const result = await page.evaluate(async () => {
    const engine = window.__study.getPageTurnEngine();
    const canvas = window.__study.getPageTurnCanvas();
    const sample = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const averageRed = image => {
      sample.drawImage(image, 0, 0, 16, 32);
      const pixels = sample.getImageData(0, 0, 16, 32).data;
      let sum = 0;
      for (let i = 0; i < pixels.length; i += 4) sum += pixels[i];
      return sum / (16 * 32);
    };
    const pages = engine.pageFlip.getPageCollection().getPages();
    const fronts = pages.map(p => averageRed(p.image));
    const frames = [];
    document.querySelector('[data-action="next-day"]').click();
    while (document.body.classList.contains('page-turn-active')) {
      frames.push(averageRed(canvas));
      await new Promise(requestAnimationFrame);
    }
    return { fronts, frames, backsideDraws: pages[0].pageTurnBacksideDrawCount };
  });
  expect(result.backsideDraws).toBeGreaterThan(0);
  expect(result.frames.length).toBeGreaterThan(1);
  expect(Math.max(...result.fronts, ...result.frames)).toBeLessThan(80);
  await expect(page.locator('.date-heading strong')).toHaveText('07 / 14');
});

test('keeps responsive quote size in page-turn rasters', async ({ page }) => {
  await page.setViewportSize({ width: 780, height: 452 });
  await page.reload();
  await page.waitForFunction(() => window.__study.isPageTurnReady());

  const metrics = await page.evaluate(() => {
    const quoteText = document.querySelector('#app > .page .quote > span:nth-child(2)');
    const range = document.createRange();
    range.selectNodeContents(quoteText);
    const liveRect = range.getBoundingClientRect();
    const engine = window.__study.getPageTurnEngine();
    const image = engine.pageFlip.getPageCollection().getPage(engine.currentIndex).image;
    const canvas = document.createElement('canvas');
    canvas.width = innerWidth;
    canvas.height = innerHeight;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0, innerWidth, innerHeight);

    const startX = Math.floor(liveRect.left);
    const startY = Math.floor(liveRect.top);
    const width = Math.ceil(liveRect.right) - startX;
    const height = Math.ceil(liveRect.bottom) - startY;
    const pixels = context.getImageData(startX, startY, width, height).data;
    let firstInkX = width;
    let lastInkX = -1;
    for (let offset = 0; offset < pixels.length; offset += 4) {
      if (pixels[offset] + pixels[offset + 1] + pixels[offset + 2] >= 360) continue;
      const pixelX = (offset / 4) % width;
      firstInkX = Math.min(firstInkX, pixelX);
      lastInkX = Math.max(lastInkX, pixelX);
    }
    return {
      liveFontSize: getComputedStyle(quoteText).fontSize,
      liveWidth: liveRect.width,
      rasterInkWidth: lastInkX - firstInkX + 1
    };
  });

  expect(metrics.liveFontSize).toBe('17px');
  expect(metrics.rasterInkWidth / metrics.liveWidth).toBeGreaterThan(.9);
});

test('draws mirrored muted content on the paper backside', async ({ page }) => {
  await page.waitForFunction(() => {
    const engine = window.__study.getPageTurnEngine();
    const current = engine?.pageFlip.getPageCollection().getPage(engine.currentIndex);
    return window.__study.isPageTurnReady() && current?.image?.width && current.pageTurnBacksideStyle;
  });

  const faces = await page.evaluate(() => {
    const engine = window.__study.getPageTurnEngine();
    const current = engine.pageFlip.getPageCollection().getPage(engine.currentIndex);
    return {
      mirrored: current.pageTurnBacksideStyle.mirrored,
      opacity: current.pageTurnBacksideStyle.opacity,
      paperColor: current.pageTurnBacksideStyle.paperColor
    };
  });

  expect(faces.mirrored).toBe(true);
  expect(faces.opacity).toBeLessThan(.3);
  expect(faces.paperColor).toBe('#f6f3eb');

  const drewBackside = await page.evaluate(() => new Promise(resolve => {
    const engine = window.__study.getPageTurnEngine();
    const current = engine.pageFlip.getPageCollection().getPage(engine.currentIndex);
    const initialDrawCount = current.pageTurnBacksideDrawCount;
    const target = document.querySelector('#app');
    const touch = x => new Touch({ identifier: 30, target, clientX: x, clientY: 430 });
    const start = touch(350);
    const move = touch(165);
    target.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [start], targetTouches: [start], changedTouches: [start] }));
    target.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [move], targetTouches: [move], changedTouches: [move] }));
    requestAnimationFrame(() => resolve(current.pageTurnBacksideActive && current.pageTurnBacksideDrawCount > initialDrawCount));
  }));

  expect(drewBackside).toBe(true);
});

test('hides the fixed spine shadow at the left viewport edge', async ({ page }) => {
  await page.waitForFunction(() => window.__study.isPageTurnReady());
  const render = await page.evaluate(() => {
    const engine = window.__study.getPageTurnEngine();
    const pageRender = engine.pageFlip.getRender();
    return {
      spineShadowHidden: pageRender.pageTurnSpineShadowHidden,
      drawBookShadowSource: String(pageRender.drawBookShadow)
    };
  });

  expect(render.spineShadowHidden).toBe(true);
  expect(render.drawBookShadowSource).toContain('=> {}');
});

// The old HTML-mode tests for clip-path transitions, z-index ordering and
// mask handoff remain obsolete: Canvas mode has no corresponding DOM layers.

test('keeps next-day INP below 150ms with 4x CPU throttling', async ({ page, context }) => {
  const client = await context.newCDPSession(page);
  await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.addInitScript(() => {
    window.__interactionDurations = [];
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        if (entry.interactionId) window.__interactionDurations.push(entry.duration);
      }
    }).observe({ type: 'event', buffered: true, durationThreshold: 0 });
  });

  let durations;
  try {
    await page.reload();
    await page.waitForTimeout(500);
    await page.locator('[data-action="next-day"]').click();
    await page.waitForTimeout(800);
    durations = await page.evaluate(() => window.__interactionDurations);
  } finally {
    await client.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  }

  expect(durations.length).toBeGreaterThan(0);
  expect(Math.max(...durations)).toBeLessThan(150);
});

test('keeps the previous-page animation between different day layouts', async ({ page }) => {
  await page.locator('[data-action="menu"]').click();
  await page.getByRole('button', { name: /月视图/ }).click();
  await page.locator('[data-date="2026-07-18"]').click();
  await expect(page.locator('.date-heading strong')).toHaveText('07 / 18');

  await page.locator('[data-action="prev-day"]').click();
  await page.waitForFunction(() => ['user_fold', 'flipping'].includes(
    document.querySelector('.page-turn-host')?.dataset.pageTurnState
  ));
  await expect(page.locator('.date-heading strong')).toHaveText('07 / 17');
  await expect(page.locator('.page-turn-host')).toBeHidden();
});

test('keeps both swipe directions animated from the Saturday layout', async ({ page }) => {
  const openSaturday = async () => {
    await page.locator('[data-action="menu"]').click();
    await page.getByRole('button', { name: /月视图/ }).click();
    await page.locator('[data-date="2026-07-18"]').click();
    await expect(page.locator('.date-heading strong')).toHaveText('07 / 18');
    // Rasterizing the flip overlay's page bitmaps is async (SVG serialize +
    // image decode), unlike the old synchronous DOM-clone snapshot pipeline
    // — give the idle-scheduled prewarm time to finish before swiping, or
    // the engine won't be ready yet and this swipe becomes a plain
    // (correctly) un-animated date change instead of a tracked flip. This
    // helper runs twice per test (once per swipe direction, re-navigating
    // to Saturday each time), so under load the second rebuild can still be
    // in flight at 500ms — use a bit more margin.
    await page.waitForTimeout(800);
  };
  const startSwipe = async (startX, moveX, identifier) => page.evaluate(({ startX, moveX, identifier }) => {
    const target = document.querySelector('#app');
    const touch = x => new Touch({ identifier, target, clientX: x, clientY: 360 });
    const start = touch(startX);
    const move = touch(moveX);
    target.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [start], targetTouches: [start], changedTouches: [start] }));
    target.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [move], targetTouches: [move], changedTouches: [move] }));
  }, { startX, moveX, identifier });
  const finishSwipe = async (endX, identifier) => page.evaluate(({ endX, identifier }) => {
    const target = document.querySelector('#app');
    const end = new Touch({ identifier, target, clientX: endX, clientY: 360 });
    target.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [end], targetTouches: [end], changedTouches: [end] }));
    target.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [end] }));
  }, { endX, identifier });

  await openSaturday();
  await startSwipe(340, 200, 31);
  await expect(page.locator('.page-turn-host')).toHaveAttribute('data-page-turn-state', 'user_fold');
  await expect(page.locator('.page-turn-host')).toBeVisible();
  await finishSwipe(35, 31);
  await expect(page.locator('.stats-page')).toBeVisible();
  await expect(page.locator('.stats-hero h1')).toContainText('07 / 13 — 07 / 19');
  await expect(page.locator('.page-turn-host')).toBeHidden();

  await openSaturday();
  await startSwipe(45, 200, 32);
  await expect(page.locator('.page-turn-host')).toHaveAttribute('data-page-turn-state', 'user_fold');
  await expect(page.locator('.page-turn-host')).toBeVisible();
  await finishSwipe(355, 32);
  await expect(page.locator('.date-heading strong')).toHaveText('07 / 17');
  await expect(page.locator('.page-turn-host')).toBeHidden();
});

test('keeps a viewport-sized flip engine across scrolling and the short Saturday page', async ({ page }) => {
  await page.locator('[data-action="menu"]').click();
  await page.getByRole('button', { name: /月视图/ }).click();
  await page.locator('[data-date="2026-07-17"]').click();
  await page.evaluate(() => scrollTo(0, 220));
  // Scrolling marks the prepared engine dirty and reschedules the prewarm
  // with its own 120ms delay before the (async, rasterization-based) rebuild
  // even starts — on top of the margin noted in "keeps both swipe
  // directions animated..." above, so this needs more headroom than a
  // same-page swipe does.
  await page.waitForFunction(() => window.__study.isPageTurnReady());

  await page.evaluate(() => {
    const target = document.querySelector('#app');
    const touch = x => new Touch({ identifier: 41, target, clientX: x, clientY: 520 });
    const start = touch(340);
    const move = touch(190);
    target.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [start], targetTouches: [start], changedTouches: [start] }));
    target.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [move], targetTouches: [move], changedTouches: [move] }));
  });
  // Unlike a single unretried read, wait for the state via Playwright's
  // built-in polling — Canvas mode's changeState event can lag a touchmove
  // by a frame or two (the old HTML mode set this synchronously via CSS
  // class changes within the same call stack).
  await expect(page.locator('.page-turn-host')).toHaveAttribute('data-page-turn-state', 'user_fold');
  const engineMetrics = await page.locator('.page-turn-host').evaluate(element => ({
    height: element.getBoundingClientRect().height,
    viewport: innerHeight
  }));
  expect(Math.abs(engineMetrics.height - engineMetrics.viewport)).toBeLessThanOrEqual(0.5);

  await page.evaluate(() => {
    const target = document.querySelector('#app');
    const end = new Touch({ identifier: 41, target, clientX: 35, clientY: 520 });
    target.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [end], targetTouches: [end], changedTouches: [end] }));
    target.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [end] }));
  });
  await expect(page.locator('.date-heading strong')).toHaveText('07 / 18');
  await expect(page.locator('.page-turn-host')).toBeHidden();

  await page.evaluate(() => {
    const target = document.querySelector('#app');
    const touch = x => new Touch({ identifier: 42, target, clientX: x, clientY: 360 });
    const start = touch(340);
    const move = touch(180);
    const end = touch(35);
    target.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [start], targetTouches: [start], changedTouches: [start] }));
    target.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [move], targetTouches: [move], changedTouches: [move] }));
    target.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [end], targetTouches: [end], changedTouches: [end] }));
    target.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [end] }));
  });
  await expect(page.locator('.stats-page')).toBeVisible();
  await expect(page.locator('.page-turn-host')).toBeHidden();
});

for (const viewport of [
  { width: 1080, height: 1920 },
  { width: 1440, height: 3200 },
  { width: 3840, height: 2160 }
]) {
  test(`keeps Saturday turns animated at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    test.setTimeout(45_000);
    await page.setViewportSize(viewport);
    await page.reload();

    const openSaturday = async () => {
      await page.locator('[data-action="menu"]').click();
      await page.getByRole('button', { name: /月视图/ }).click();
      await page.locator('[data-date="2026-07-18"]').click();
      await expect(page.locator('.date-heading strong')).toHaveText('07 / 18');
      // See the comment in "keeps both swipe directions animated..." above.
      // This test also reloads at a synthetic desktop-sized viewport (up to
      // 3840x2160), so the rasterized bitmaps and their backing canvas are
      // far larger than on a real phone — give it more headroom than the
      // realistic-viewport tests need.
      await page.waitForTimeout(1200);
    };
    const startSwipe = async (direction, identifier) => page.locator('.page').evaluate((element, { direction, identifier }) => {
      const target = document.querySelector('#app');
      const rect = element.getBoundingClientRect();
      const startX = direction > 0 ? rect.right - 35 : rect.left + 35;
      const moveX = rect.left + rect.width / 2;
      const y = Math.min(innerHeight - 80, Math.max(80, rect.top + 360));
      const touch = x => new Touch({ identifier, target, clientX: x, clientY: y });
      const start = touch(startX);
      const move = touch(moveX);
      target.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [start], targetTouches: [start], changedTouches: [start] }));
      const startedAt = performance.now();
      target.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [move], targetTouches: [move], changedTouches: [move] }));
      return {
        moveDuration: performance.now() - startedAt,
        endX: direction > 0 ? rect.left + 20 : rect.right - 20,
        y
      };
    }, { direction, identifier });
    const finishSwipe = async ({ endX, y }, identifier) => page.evaluate(({ endX, y, identifier }) => {
      const target = document.querySelector('#app');
      const end = new Touch({ identifier, target, clientX: endX, clientY: y });
      target.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [end], targetTouches: [end], changedTouches: [end] }));
      target.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [end] }));
    }, { endX, y, identifier });

    // The touchmove handler itself stays cheap regardless of viewport size —
    // rasterization happens ahead of time during prewarm, not on this call
    // stack — but drawImage()'ing the flip frame onto a canvas whose backing
    // store is sized to this synthetic viewport. The renderer caps its pixel
    // budget for these oversized canvases; 150ms matches the INP budget used
    // elsewhere while realistic phone-sized turns retain their full DPR.
    await openSaturday();
    const forward = await startSwipe(1, 51);
    expect(forward.moveDuration).toBeLessThan(150);
    await expect(page.locator('.page-turn-host')).toHaveAttribute('data-page-turn-state', 'user_fold');
    await finishSwipe(forward, 51);
    await expect(page.locator('.stats-page')).toBeVisible();
    await expect(page.locator('.page-turn-host')).toBeHidden();

    await openSaturday();
    const backward = await startSwipe(-1, 52);
    expect(backward.moveDuration).toBeLessThan(150);
    await expect(page.locator('.page-turn-host')).toHaveAttribute('data-page-turn-state', 'user_fold');
    await finishSwipe(backward, 52);
    await expect(page.locator('.date-heading strong')).toHaveText('07 / 17');
    await expect(page.locator('.page-turn-host')).toBeHidden();
  });
}

test('drives StPageFlip from touch distance', async ({ page }) => {
  // See the comment in "keeps both swipe directions animated..." above —
  // rasterizing the flip overlay's bitmaps is async now, so the prewarm
  // needs time to finish after beforeEach's reload before this swipe.
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    const target = document.querySelector('#app');
    const touch = (x, y) => new Touch({ identifier: 1, target, clientX: x, clientY: y });
    const start = touch(340, 360);
    const move = touch(200, 362);
    target.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [start], targetTouches: [start], changedTouches: [start] }));
    target.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [move], targetTouches: [move], changedTouches: [move] }));
  });

  const turnLayer = page.locator('[data-page-turn="next"]');
  await expect(turnLayer).toBeAttached();
  const progress = Number(await turnLayer.getAttribute('data-page-turn-progress'));
  expect(progress).toBeGreaterThan(0.35);
  expect(progress).toBeLessThan(0.5);
  await expect(turnLayer).toHaveAttribute('data-page-turn-model', 'st-page-flip');
  await expect(page.locator('.date-heading strong')).toHaveText('07 / 13');

  await page.evaluate(() => {
    const target = document.querySelector('#app');
    const end = new Touch({ identifier: 1, target, clientX: 35, clientY: 362 });
    target.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [end], targetTouches: [end], changedTouches: [end] }));
    target.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [end] }));
  });

  await expect(page.locator('.date-heading strong')).toHaveText('07 / 14');
  await expect(page.locator('.page-turn-host')).toBeHidden();

  await page.evaluate(() => {
    const target = document.querySelector('#app');
    const touch = (x, y) => new Touch({ identifier: 2, target, clientX: x, clientY: y });
    const start = touch(45, 360);
    const move = touch(245, 362);
    const end = touch(355, 362);
    target.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [start], targetTouches: [start], changedTouches: [start] }));
    target.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [move], targetTouches: [move], changedTouches: [move] }));
    target.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [end], targetTouches: [end], changedTouches: [end] }));
    target.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [end] }));
  });

  await expect(page.locator('.date-heading strong')).toHaveText('07 / 13');
  await expect(page.locator('.page-turn-host')).toHaveCount(1);
  await expect(page.locator('.page-turn-host')).toBeHidden();
});

test('supports repeated touch swipes without moving the page canvas', async ({ page }) => {
  for (let turn = 0; turn < 4; turn += 1) {
    await page.evaluate(() => {
      const target = document.querySelector('#app');
      const start = new Touch({ identifier: 1, target, clientX: 340, clientY: 360 });
      const end = new Touch({ identifier: 1, target, clientX: 35, clientY: 362 });
      target.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [start], targetTouches: [start], changedTouches: [start] }));
      target.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [end] }));
    });
    await expect(page.locator('.date-heading strong')).toBeVisible();
    const canvas = await page.evaluate(() => {
      const element = document.querySelector('#app > .page');
      const rect = element.getBoundingClientRect();
      return { left: rect.left, right: rect.right, width: rect.width, viewport: innerWidth, transform: getComputedStyle(element).transform };
    });
    expect(Math.abs(canvas.left)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(canvas.right - canvas.viewport)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(canvas.width - canvas.viewport)).toBeLessThanOrEqual(0.5);
    expect(canvas.transform).toBe('none');
  }
});

test('recovers the flip animation after a burst of rapid swipes', async ({ page, context }) => {
  // Regression: each flip rebuild is a multi-page rasterization, and rebuild
  // requests used to run concurrently and invalidate each other — a few fast
  // swipes stacked enough overlapping builds that none ever won, the engine
  // stayed stale permanently, and every later swipe silently used the
  // un-animated fallback. Individual swipes in the burst may legitimately
  // fall back while a rebuild is in flight; what must never happen is the
  // engine failing to recover once given breathing room. CPU throttling
  // widens the build/gesture race the same way a loaded phone does — without
  // it the 2x-DPR test rasters finish fast enough to drain the old storm
  // within this test's patience, hiding the regression.
  const client = await context.newCDPSession(page);
  await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const swipe = () => page.evaluate(() => {
    const target = document.querySelector('#app');
    const touch = (x, y) => new Touch({ identifier: 1, target, clientX: x, clientY: y });
    const start = touch(340, 360);
    const move = touch(200, 362);
    const end = touch(35, 362);
    target.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [start], targetTouches: [start], changedTouches: [start] }));
    target.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [move], targetTouches: [move], changedTouches: [move] }));
    target.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [end], targetTouches: [end], changedTouches: [end] }));
    target.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [end] }));
  });

  let animated = false;
  try {
    await page.waitForTimeout(1200); // initial async prewarm (throttled)
    for (let turn = 0; turn < 6; turn += 1) {
      await swipe();
      await page.waitForTimeout(250);
    }

    // body.page-turn-active only appears on animated turns, never on the
    // fallback path. Allow a few attempts so a slow shared-CI rebuild can
    // finish; before the fix no amount of waiting ever animated again.
    for (let attempt = 0; attempt < 3 && !animated; attempt += 1) {
      await page.waitForTimeout(1500);
      const sawTurn = page.evaluate(() => new Promise(resolve => {
        const deadline = performance.now() + 2500;
        const poll = () => {
          if (document.body.classList.contains('page-turn-active')) return resolve(true);
          if (performance.now() > deadline) return resolve(false);
          requestAnimationFrame(poll);
        };
        poll();
      }));
      await swipe();
      animated = await sawTurn;
    }
  } finally {
    await client.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  }
  expect(animated).toBe(true);
});

// Exercise the existing JS interception path for engines without a native track.
async function useSwipeFallback(page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 0 });
  });
  await page.reload();
}

test('fallback claims horizontal swipes but preserves vertical scrolling', async ({ page }) => {
  await useSwipeFallback(page);
  const result = await page.evaluate(() => {
    const target = document.querySelector('#app');
    const touch = (x, y) => new Touch({ identifier: 1, target, clientX: x, clientY: y });
    const dispatch = (type, touches, changedTouches = touches) => target.dispatchEvent(new TouchEvent(type, {
      bubbles: true,
      cancelable: true,
      touches,
      targetTouches: touches,
      changedTouches
    }));

    const horizontalStart = touch(12, 360);
    dispatch('touchstart', [horizontalStart]);
    const horizontalMoveAllowed = dispatch('touchmove', [touch(90, 362)]);
    dispatch('touchcancel', [], [touch(90, 362)]);

    const verticalStart = touch(190, 360);
    dispatch('touchstart', [verticalStart]);
    const verticalMoveAllowed = dispatch('touchmove', [touch(192, 440)]);
    dispatch('touchcancel', [], [touch(192, 440)]);

    return {
      horizontalMoveAllowed,
      verticalMoveAllowed,
      appTouchAction: getComputedStyle(target).touchAction,
      bodyOverscrollX: getComputedStyle(document.body).overscrollBehaviorX
    };
  });

  expect(result.horizontalMoveAllowed).toBe(false);
  expect(result.verticalMoveAllowed).toBe(true);
  expect(result.appTouchAction).toBe('pan-y');
  expect(result.bodyOverscrollX).toBe('none');
});

test('fallback claims the first horizontal move over a task, including during an ongoing turn', async ({ page }) => {
  await useSwipeFallback(page);
  await page.waitForFunction(() => window.__study.isPageTurnReady());
  const result = await page.evaluate(() => {
    const target = document.querySelector('.task-content');
    // Emulate an embedded control that consumes the bubbling event.
    target.addEventListener('touchmove', event => event.stopPropagation(), { once: true });
    const send = (type, x, y = 360, element = target) => {
      const touch = new Touch({ identifier: 1, target: element, clientX: x, clientY: y });
      const touches = type === 'touchstart' || type === 'touchmove' ? [touch] : [];
      const event = new TouchEvent(type, { bubbles: true, cancelable: true, touches, targetTouches: touches, changedTouches: [touch] });
      element.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const start = send('touchstart', 195);
    const left = send('touchmove', 192, 361);
    const tinyMoveStartedTurn = !!window.__study.getPageTurnEngine().controller;
    send('touchcancel', 192);
    send('touchstart', 195);
    const right = send('touchmove', 198, 361);
    send('touchcancel', 198);

    send('touchstart', 195);
    const vertical = send('touchmove', 196, 364);
    send('touchmove', 196, 390);
    const verticalDrift = send('touchmove', 240, 391);
    send('touchcancel', 240);
    const input = document.querySelector('.line-input');
    send('touchstart', 190, 410, input);
    const editing = send('touchmove', 130, 412, input);
    send('touchcancel', 130, 412, input);

    document.querySelector('[data-action="next-day"]').click();
    const surface = document.elementFromPoint(190, 360);
    send('touchstart', 190, 360, surface);
    const busy = send('touchmove', 220, 360, surface);
    send('touchend', 315, 360, surface);
    return { start, left, right, tinyMoveStartedTurn, vertical, verticalDrift, editing, busy, surface: surface.id };
  });
  expect(result).toEqual({ start: false, left: true, right: true, tinyMoveStartedTurn: false,
    vertical: false, verticalDrift: false, editing: false, busy: true, surface: 'app' });
  await expect(page.locator('.date-heading strong')).toHaveText('07 / 14');
  await expect(page.locator('.page-turn-host')).toBeHidden();
});

test('native horizontal dragging stays inside the day view in both directions', async ({ page, context }) => {
  const client = await context.newCDPSession(page);
  const viewport = page.locator('html');
  const offset = () => viewport.evaluate(el => el.scrollLeft - el.clientWidth);
  for (const direction of [-1, 1]) {
    await page.waitForFunction(() => window.__study.isPageTurnReady() && !document.body.classList.contains('page-turn-active'));
    await expect.poll(offset).toBe(0);
    const y = direction < 0 ? 260 : 360;
    for (let n = 0; n <= 10; n++) {
      await client.send('Input.dispatchTouchEvent', {
        type: n ? 'touchMove' : 'touchStart',
        touchPoints: [{ x: 195 + direction * n * 18, y: y + n * 2 }]
      });
    }
    // A cancelled JS-only swipe can turn a page but cannot pass this check.
    await expect.poll(async () => -direction * await offset()).toBeGreaterThan(100);
    expect(await page.evaluate(() => ({
      left: document.querySelector('#app > .page').getBoundingClientRect().left,
      scrollY, folding: document.body.classList.contains('page-turn-active')
    }))).toEqual({ left: 0, scrollY: 0, folding: true });
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.locator('.date-heading strong')).toHaveText(direction < 0 ? '07 / 14' : '07 / 13');
    await expect.poll(offset).toBe(0);
  }
});

test('the fold follows native scrolling through missing touchmoves and reversals', async ({ page, context }) => {
  const client = await context.newCDPSession(page);
  await page.evaluate(() => {
    // Let Chromium keep panning while withholding all but the first
    // touchmove from the app, as during a long gap on a mobile browser.
    let first;
    window.addEventListener('touchstart', () => { first = true; }, { capture: true, passive: true });
    window.addEventListener('touchmove', event => {
      if (!first) event.stopImmediatePropagation();
      first = false;
    }, { capture: true, passive: true });
  });
  for (const direction of [1, -1]) {
    await page.waitForFunction(() => window.__study.isPageTurnReady() && scrollX === innerWidth);
    const start = direction > 0 ? 325 : 65;
    const move = (type, distance) => client.send('Input.dispatchTouchEvent', {
      type, touchPoints: [{ x: start - direction * distance, y: 275 }]
    });
    await move('touchStart', 0);
    await move('touchMove', 18);
    await expect(page.locator('.page-turn-host')).toBeVisible();
    const poses = [];
    for (const distance of [62, 91, 138, 96, 71, 195]) {
      await move('touchMove', distance);
      await page.waitForFunction(expected => {
        const engine = window.__study.getPageTurnEngine();
        return Math.abs(engine.controller.progress * innerWidth * .86 - expected) < 10;
      }, distance);
      poses.push(await page.evaluate(async () => {
        await new Promise(requestAnimationFrame);
        const engine = window.__study.getPageTurnEngine();
        return engine.pageFlip.getUI().getWrapper().getRootNode().querySelector('.fold').style.transform;
      }));
    }
    expect(new Set(poses).size).toBe(poses.length);
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.locator('.date-heading strong')).toHaveText(direction > 0 ? '07 / 14' : '07 / 13');
    await expect(page.locator('.page-turn-host')).toBeHidden();
  }
});

test('a delayed touch sample cannot shift a fold held near either edge', async ({ page }) => {
  for (const direction of [1, -1]) {
    await page.waitForFunction(() => window.__study.isPageTurnReady() && scrollX === innerWidth);
    const result = await page.evaluate(async direction => {
      const target = document.querySelector('#app');
      const engine = window.__study.getPageTurnEngine();
      const root = engine.pageFlip.getUI().getWrapper().getRootNode();
      const start = direction > 0 ? 335 : 55;
      const send = (type, travel) => {
        const point = new Touch({ identifier: 1, target, clientX: start - direction * travel, clientY: 112 });
        target.dispatchEvent(new TouchEvent(type, {
          bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [point], changedTouches: [point]
        }));
      };
      const pan = async offset => {
        const moved = new Promise(resolve => window.addEventListener('scroll', resolve, { once: true }));
        window.scrollTo(innerWidth + direction * offset, 0);
        await moved;
        await new Promise(requestAnimationFrame);
      };
      const pose = () => [
        root.querySelector('.fold').style.transform,
        root.querySelector('.reveal').style.clipPath,
        engine.controller.progress
      ];
      send('touchstart', 0);
      send('touchmove', 18);
      await pan(285);
      const held = pose();
      // Touch and native scroll use slightly different initial offsets.
      // A late touchmove at rest used to move the crease back, then forward.
      await new Promise(resolve => setTimeout(resolve, 180));
      send('touchmove', 290);
      await new Promise(requestAnimationFrame);
      const late = pose();
      await pan(284);
      const resumed = pose();
      send('touchend', 289);
      return { held, late, resumed };
    }, direction);
    expect(result.held[0]).toContain('rotate(');
    expect(result.late).toEqual(result.held);
    expect(result.resumed[0]).not.toBe(result.held[0]);
    expect(result.resumed[2]).toBeLessThan(result.held[2]);
    await expect(page.locator('.date-heading strong')).toHaveText(direction > 0 ? '07 / 14' : '07 / 13');
    await expect(page.locator('.page-turn-host')).toBeHidden();
  }
});

test('holding then releasing a short diagonal drag preserves the date and reading position', async ({ page, context }) => {
  await page.evaluate(() => window.scrollTo(innerWidth, 100));
  await page.waitForFunction(() => window.__study.isPageTurnReady());
  const client = await context.newCDPSession(page);
  for (const x of [330, 306, 245]) {
    await client.send('Input.dispatchTouchEvent', {
      type: x === 330 ? 'touchStart' : 'touchMove', touchPoints: [{ x, y: 255 }]
    });
  }
  await expect(page.locator('.page-turn-host')).toBeVisible();
  // Simulate vertical drift of the document under the fixed sheet.
  await page.evaluate(() => window.scrollTo(scrollX, 55));
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(55);
  await page.waitForTimeout(250);
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(page.locator('.page-turn-host')).toBeHidden();
  await expect(page.locator('.date-heading strong')).toHaveText('07 / 13');
  expect(await page.evaluate(() => [scrollX - innerWidth, scrollY])).toEqual([0, 100]);
});

test('swipes from the middle flip days and vertical drags still scroll', async ({ page, context }) => {
  const client = await context.newCDPSession(page);
  const swipe = async (dx, dy) => {
    await page.waitForFunction(() => window.__study.isPageTurnReady() && !document.body.classList.contains('page-turn-active'));
    for (let n = 0; n <= 8; n++) {
      await client.send('Input.dispatchTouchEvent', {
        type: n ? 'touchMove' : 'touchStart',
        touchPoints: [{ x: 195 + dx * n / 8, y: 360 + dy * n / 8 }]
      });
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await swipe(-178, 4);
  await expect(page.locator('.date-heading strong')).toHaveText('07 / 14');
  await swipe(178, 4);
  await expect(page.locator('.date-heading strong')).toHaveText('07 / 13');
  await swipe(3, -185);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(40);
  await expect(page.locator('.date-heading strong')).toHaveText('07 / 13');
});

test('removes the unsolicited start shortcut but keeps weekly-summary return', async ({ page }) => {
  await expect(page.getByRole('button', { name: '回到起点' })).toHaveCount(0);

  await page.getByRole('button', { name: /本周小结/ }).click();
  await expect(page.getByRole('button', { name: /返回日清单/ }).last()).toBeVisible();

  await page.getByRole('button', { name: /返回日清单/ }).last().click();
  await expect(page.locator('.task-list')).toBeVisible();
});

test('uses the refined wheel pointer and view-level motion', async ({ page }) => {
  await page.locator('[data-action="menu"]').click();
  await page.getByRole('button', { name: /摸鱼转盘/ }).click();

  await expect(page.locator('.wheel-pointer svg')).toBeVisible();
  await expect(page.locator('.pointer-ring')).toHaveCount(1);
  expect(await page.locator('.wheel-stage').evaluate(element => getComputedStyle(element).animationName)).toBe('wheelEnter');
});

test('composites folds without redrawing the page and releases flicks from the held position', async ({ page }) => {
  await page.waitForFunction(() => window.__study.isPageTurnReady());
  const result = await page.evaluate(async () => {
    const engine = window.__study.getPageTurnEngine();
    const renderer = engine.pageFlip.getRender();
    const clear = renderer.clear;
    let paints = 0;
    renderer.clear = () => { paints++; clear(); };
    const waitFrames = async count => {
      for (let i = 0; i < count; i++) await new Promise(requestAnimationFrame);
    };
    await waitFrames(6);
    const idle = paints;
    const target = document.querySelector('#app');
    const send = (type, x) => {
      const point = new Touch({ identifier: 42, target, clientX: x, clientY: 360 });
      target.dispatchEvent(new TouchEvent(type, {
        bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [point], changedTouches: [point]
      }));
    };
    send('touchstart', 250);
    send('touchmove', 200);
    await waitFrames(2);
    const moved = paints;
    const sheet = engine.pageFlip.getPageCollection().getPage(engine.currentIndex).image.parentElement;
    const transform = sheet.style.transform;
    await waitFrames(6);
    const stationary = sheet.style.transform === transform;
    const held = paints;
    send('touchmove', 177);
    const before = engine.controller.progress;
    send('touchend', 177);
    return { idle, moved, held, transform, stationary, before, after: engine.controller.progress };
  });
  expect(result.idle).toBe(0);
  expect(result.moved).toBe(0);
  expect(result.transform).toContain('rotate(');
  expect(result.stationary).toBe(true);
  expect(result.held).toBe(result.moved);
  expect(result.before).toBeLessThan(.3);
  expect(result.after).toBe(result.before);
  await expect(page.locator('.date-heading strong')).toHaveText('07 / 14');
});

test('a tab switch during a right swipe leaves the date intact and the next swipe works', async ({ page, context }) => {
  await page.locator('[data-action="menu"]').click();
  await page.getByRole('button', { name: /月视图/ }).click();
  await page.locator('[data-date="2026-07-21"]').click();
  const client = await context.newCDPSession(page);
  for (const interrupted of [true, false]) {
    await page.waitForFunction(() => window.__study.isPageTurnReady() && scrollX === innerWidth);
    for (let n = 0; n <= 7; n++) {
      await client.send('Input.dispatchTouchEvent', {
        type: n ? 'touchMove' : 'touchStart',
        touchPoints: [{ x: 132 + 31 * n, y: 433 - n }]
      });
    }
    await expect(page.locator('.page-turn-host')).toBeVisible();
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    if (interrupted) {
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { value: true, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
        delete document.hidden;
        document.dispatchEvent(new Event('visibilitychange'));
      });
    }
    await expect(page.locator('.page-turn-host')).toBeHidden();
    await expect(page.locator('.date-heading strong')).toHaveText(interrupted ? '07 / 21' : '07 / 20');
  }
});

test('slow drags move the corner between sparse touch events without a jump or overshoot', async ({ page }) => {
  await page.waitForFunction(() => window.__study.isPageTurnReady());
  const result = await page.evaluate(async () => {
    const target = document.querySelector('#app');
    const send = (type, x) => {
      const point = new Touch({ identifier: 9, target, clientX: x, clientY: 400 });
      target.dispatchEvent(new TouchEvent(type, {
        bubbles: true, cancelable: true, touches: type === 'touchcancel' ? [] : [point], changedTouches: [point]
      }));
    };
    const engine = window.__study.getPageTurnEngine();
    send('touchstart', 340);
    send('touchmove', 326);
    const sheet = engine.pageFlip.getPageCollection().getPage(engine.currentIndex).image.parentElement;
    const sample = async () => {
      await new Promise(requestAnimationFrame);
      const matrix = new DOMMatrix(sheet.style.transform);
      return { x: matrix.e, y: matrix.f };
    };
    const start = await sample();
    await sample();
    await sample();
    send('touchmove', 322);
    const positions = [];
    for (let i = 0; i < 6; i++) positions.push((await sample()).x);
    send('touchmove', 326);
    const reversed = await sample();
    send('touchcancel', 326);
    return { start, positions, reversed, width: innerWidth };
  });
  expect(result.start.x).toBeGreaterThan(result.width - 45);
  expect(result.start.y).toBeLessThan(30);
  expect(result.positions[0]).toBeLessThan(result.start.x);
  expect(result.positions[1]).toBeLessThan(result.positions[0]);
  expect(result.positions[2]).toBeLessThan(result.positions[1]);
  expect(result.positions[5]).toBe(result.positions[4]);
  expect(result.reversed.x).toBeCloseTo(result.start.x, 1);
  await expect(page.locator('.page-turn-host')).toBeHidden();
  await expect(page.locator('.date-heading strong')).toHaveText('07 / 13');
});

test.describe('slow high-DPR page turns', () => {
  test.use({ deviceScaleFactor: 3.5 });

  test('tracks small movements and reversals without repainting the canvases', async ({ page }) => {
    await page.waitForFunction(() => window.__study.isPageTurnReady());
    const result = await page.evaluate(async () => {
      const engine = window.__study.getPageTurnEngine();
      const wrapper = engine.pageFlip.getUI().getWrapper().getRootNode();
      const target = document.querySelector('#app');
      const send = (type, x) => {
        const touch = new Touch({ identifier: 7, target, clientX: x, clientY: 300 });
        const touches = type === 'touchend' ? [] : [touch];
        target.dispatchEvent(new TouchEvent(type, {
          bubbles: true, cancelable: true, touches, targetTouches: touches, changedTouches: [touch]
        }));
      };
      const frame = () => new Promise(requestAnimationFrame);
      send('touchstart', 350);
      send('touchmove', 330);
      await frame();
      const paper = wrapper.querySelector('.fold');
      const mask = wrapper.querySelector('.reveal');
      const stationary = engine.pageFlip.getUI().getCanvas();
      const dimensions = [stationary.width, stationary.height];
      const poses = [];
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      let draws = 0;
      CanvasRenderingContext2D.prototype.drawImage = function (...args) {
        draws++;
        return draw.apply(this, args);
      };
      try {
        // Move a few CSS pixels per frame, pause, then retrace the same path.
        const path = Array.from({ length: 32 }, (_, index) => 326 - 4 * index);
        const sample = async x => {
          send('touchmove', x);
          // A delayed sample may be interpolated over several refreshes.
          // Allow the controller to reach the exact point before comparing.
          for (let i = 0; i < 5; i++) await frame();
          return [paper.style.transform, mask.style.clipPath];
        };
        for (const x of path) poses.push(await sample(x));
        const held = paper.style.transform;
        window.dispatchEvent(new Event('resize'));
        for (let i = 0; i < 6; i++) await frame();
        const stable = paper.style.transform === held &&
          stationary.width === dimensions[0] && stationary.height === dimensions[1];
        const reverse = [];
        for (const x of path.reverse()) reverse.push(await sample(x));
        send('touchend', path.at(-1));
        return {
          draws, stable,
          positions: new Set(poses.map(([transform]) => transform)).size,
          creases: new Set(poses.map(([, clip]) => clip)).size,
          retraced: JSON.stringify(poses.reverse()) === JSON.stringify(reverse)
        };
      } finally {
        CanvasRenderingContext2D.prototype.drawImage = draw;
      }
    });
    expect(result).toEqual({ draws: 0, stable: true, positions: 32, creases: 32, retraced: true });
    await expect(page.locator('.page-turn-host')).toBeHidden();
    await expect(page.locator('.date-heading strong')).toHaveText('07 / 13');
  });

  test('keeps the paper dark when the browser forces dark mode', async ({ page }) => {
    const client = await page.context().newCDPSession(page);
    await client.send('Emulation.setAutoDarkModeOverride', { enabled: true });
    await page.reload();
    await page.waitForFunction(() => window.__study.isPageTurnReady());
    const paper = await page.evaluate(() => {
      const pages = window.__study.getPageTurnEngine().pageFlip.getPageCollection().getPages();
      const context = document.createElement('canvas').getContext('2d');
      return pages.map(({ image }) => {
        context.drawImage(image, 0, 0);
        return [...context.getImageData(5, 5, 1, 1).data];
      });
    });
    for (const [red, green, blue, alpha] of paper) {
      expect(Math.max(red, green, blue)).toBeLessThan(65);
      expect(alpha).toBe(255);
    }
  });

  test('returns to the same date after cancelling a backward drag', async ({ page }) => {
    await page.locator('[data-action="next-day"]').click();
    await expect(page.locator('.date-heading strong')).toHaveText('07 / 14');
    await page.waitForFunction(() => window.__study.isPageTurnReady());
    const client = await page.context().newCDPSession(page);
    const move = (type, x) => client.send('Input.dispatchTouchEvent', {
      type, touchPoints: x == null ? [] : [{ x, y: 510 }]
    });
    await move('touchStart', 40);
    await move('touchMove', 125);
    await expect(page.locator('.page-turn-host')).toBeVisible();
    await move('touchMove', 75);
    await move('touchCancel');
    await expect(page.locator('.page-turn-host')).toBeHidden();
    await expect(page.locator('.date-heading strong')).toHaveText('07 / 14');
  });
});
