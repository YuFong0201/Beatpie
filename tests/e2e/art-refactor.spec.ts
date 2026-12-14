import { expect, test } from '@playwright/test';

test.describe('BeatPie OP-1 Visual Refactor Acceptance (beatpieART.md §4)', () => {
  test('satisfies zero pure-white cards, full-bleed viewport, de-texted controls, and tactile keycap depth', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByTestId('start-create-btn').click();
    await expect(page.getByTestId('start-overlay')).toBeHidden();

    // 1. Zero pure-white (#FFFFFF) large containers in DOM
    const whiteContainers = await page.evaluate(() => {
      const elements = Array.from(document.querySelectorAll('section, header, main, div'));
      const found: string[] = [];
      for (const el of elements) {
        const rect = el.getBoundingClientRect();
        if (rect.width < 120 || rect.height < 60) continue;
        const bg = getComputedStyle(el).backgroundColor;
        if (bg === 'rgb(255, 255, 255)') {
          found.push(el.getAttribute('data-testid') || el.tagName);
        }
      }
      return found;
    });
    expect(whiteContainers).toEqual([]);

    // 2. Full-bleed viewport without vertical or horizontal scrollbars
    const viewportMetrics = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(viewportMetrics.scrollHeight).toBe(viewportMetrics.innerHeight);
    expect(viewportMetrics.scrollWidth).toBeLessThanOrEqual(
      viewportMetrics.innerWidth
    );

    // 3. De-texted satellite rhythm keycaps (pure geometric vector icons, zero text)
    const satelliteText = await page
      .getByTestId('satellite-rhythm-bank')
      .evaluate((el) => (el.textContent ?? '').trim());
    expect(satelliteText).toBe('');

    // Verify no explanatory sentence exists in Piano Roll
    const rollText = await page
      .getByTestId('dynamic-piano-roll')
      .evaluate((el) => el.textContent ?? '');
    expect(rollText).not.toContain('點擊放置積木');
    expect(rollText).not.toContain('動態變形鋼琴卷軸');

    // 4. Physical 3D keycap bottom depth & pressed translateY(2px) feedback
    const playBoxShadow = await page
      .getByTestId('play-toggle-btn')
      .evaluate((el) => getComputedStyle(el).boxShadow);
    expect(playBoxShadow).not.toBe('none');

    // Key C is selected by default -> data-pressed="true" -> translateY(2px) matrix
    const keyCTransform = await page
      .getByTestId('key-btn-C')
      .evaluate((el) => getComputedStyle(el).transform);
    expect(keyCTransform).toBe('matrix(1, 0, 0, 1, 0, 2)');

    // Active satellite rhythm preset keycap also sits depressed at translateY(2px)
    const activePresetTransform = await page
      .getByTestId('preset-card-even-4')
      .evaluate((el) => getComputedStyle(el).transform);
    expect(activePresetTransform).toBe('matrix(1, 0, 0, 1, 0, 2)');

    // 5. No OP-01 / OP-1 branding leaked into UI or page title
    const titleAndBody = await page.evaluate(
      () => `${document.title} ${document.body.innerText}`
    );
    expect(titleAndBody).not.toMatch(/OP-0?1/i);

    // 6. Whiteboard-friendly large touch targets (>= 36px) for chord toggle & delete
    await page.getByTestId('roll-cell-0-0-1').click();
    const chordBox = await page.getByTestId('chord-toggle-0-0').boundingBox();
    const deleteBox = await page.getByTestId('note-delete-0-0').boundingBox();
    expect(chordBox?.width ?? 0).toBeGreaterThanOrEqual(36);
    expect(chordBox?.height ?? 0).toBeGreaterThanOrEqual(36);
    expect(deleteBox?.width ?? 0).toBeGreaterThanOrEqual(36);
    expect(deleteBox?.height ?? 0).toBeGreaterThanOrEqual(36);
  });
});
