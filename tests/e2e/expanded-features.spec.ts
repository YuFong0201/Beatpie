import { expect, test } from '@playwright/test';

test.describe('BeatPie Studio Expanded Features (3/4, Polyphony, 8 Bars, >4 Rings)', () => {
  test.describe.configure({ timeout: 45000 });

  test('supports >4 selectable rings, 3/4 & expanded 4/4 presets, vertical polyphony, 8 bars, and horizontal block drag', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');
    await page.getByTestId('start-create-btn').click();
    await expect(page.getByTestId('start-overlay')).toBeHidden();

    // 1. Verify expanded 4/4 presets (14 presets including eighth-sync-a)
    await expect(
      page.locator('[data-testid^="preset-card-"]')
    ).toHaveCount(14);
    await page.getByTestId('preset-card-eighth-sync-a').click();

    // 2. Switch to 3/4 meter -> verify 7 waltz presets & OLED readout
    await page.getByTestId('meter-btn-3').click();
    await expect(page.getByTestId('oled-meter')).toHaveText('3/4');
    await expect(
      page.locator('[data-testid^="preset-card-"]')
    ).toHaveCount(7);

    // Switch back to 4/4 even-4
    await page.getByTestId('meter-btn-4').click();
    await page.getByTestId('preset-card-even-4').click();

    // 3. Polyphonic column: stack TWO notes vertically in bar 0, slice 0 (Do & Sol)
    await page.getByTestId('roll-cell-0-0-1').click();
    await page.getByTestId('roll-cell-0-0-5').click();
    await expect(page.locator('[data-testid="note-block-0-0"]')).toHaveCount(2);

    // Verify 32+1 degrees (33 melodic rows) & custom vertical hardware scrollbar
    await expect(
      page.locator('[data-testid^="pitch-row-label-"]')
    ).toHaveCount(33);
    await expect(page.getByTestId('roll-vscroll-bar')).toBeVisible();
    const vThumbPct = Number(
      await page.getByTestId('roll-vscroll-thumb').getAttribute('data-height-pct')
    );
    expect(vThumbPct).toBeLessThan(60);

    // Verify top draggable playback progress scrubber is visible & interactive
    const scrubber = page.getByTestId('roll-progress-scrubber');
    await expect(scrubber).toBeVisible();
    const scrubBox = await scrubber.boundingBox();
    if (scrubBox) {
      await page.mouse.click(
        scrubBox.x + scrubBox.width * 0.5,
        scrubBox.y + scrubBox.height / 2
      );
      const thumbLeft = await page
        .getByTestId('roll-progress-thumb')
        .evaluate((el) => el.style.left);
      expect(parseFloat(thumbLeft)).toBeGreaterThan(35);
    }

    // Horizontal hardware scrollbar is always visible (100% at 2 bars, ~50% at 4 bars, ~25% at 8 bars)
    await expect(page.getByTestId('roll-hscroll-bar')).toBeVisible();

    // 4. Switch to 4 bars & 8 bars -> verify proportional hardware scrollbar thumb width (50% -> 25%)
    await page.getByTestId('bars-btn-4').click();
    const thumb4Pct = Number(
      await page.getByTestId('roll-scroll-thumb').getAttribute('data-width-pct')
    );
    expect(thumb4Pct).toBeGreaterThan(45);
    expect(thumb4Pct).toBeLessThan(55);

    await page.getByTestId('bars-btn-8').click();
    await expect(page.getByTestId('roll-bar-7')).toBeAttached();
    await expect(page.getByTestId('roll-hscroll-bar')).toBeVisible();
    const thumb8Pct = Number(
      await page.getByTestId('roll-scroll-thumb').getAttribute('data-width-pct')
    );
    expect(thumb8Pct).toBeGreaterThan(20);
    expect(thumb8Pct).toBeLessThan(30);

    // Verify single-ring mode toggle has been removed & tablet button sizes >= 44px
    await expect(page.getByTestId('mode-toggle-btn')).toHaveCount(0);
    const playBox = await page.getByTestId('play-toggle-btn').boundingBox();
    const presetBox = await page.getByTestId('preset-card-even-4').boundingBox();
    expect(playBox?.width ?? 0).toBeGreaterThanOrEqual(52);
    expect(presetBox?.width ?? 0).toBeGreaterThanOrEqual(44);

    // 5. Drag note horizontally from (bar 0, slice 0, degree 1) to (bar 0, slice 2, degree 1)
    const startCell = page.getByTestId('roll-cell-0-0-1');
    const targetCell = page.getByTestId('roll-cell-0-2-1');
    const startBox = await startCell.boundingBox();
    const targetBox = await targetCell.boundingBox();
    if (startBox && targetBox) {
      await page.mouse.move(
        startBox.x + startBox.width / 2,
        startBox.y + startBox.height / 2
      );
      await page.mouse.down();
      await page.mouse.move(
        targetBox.x + targetBox.width / 2,
        targetBox.y + targetBox.height / 2,
        { steps: 5 }
      );
      await page.mouse.up();
    }
    await expect(page.getByTestId('note-block-0-2')).toBeVisible();

    // 6. Add 4 more instruments via expandable menu (total 5 rings > old 4-ring cap)
    for (const inst of ['piano', 'guitar', 'drums', 'percussion'] as const) {
      await page.getByTestId('add-track-btn').click();
      await page.getByTestId(`add-instrument-${inst}`).click();
    }
    const trackCount = await page.evaluate(
      () => window.__APP_STATE__?.().tracks.length ?? 0
    );
    expect(trackCount).toBe(5);
    expect(errors).toEqual([]);
  });
});
