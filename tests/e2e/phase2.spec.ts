import { expect, test } from '@playwright/test';

test.describe('BeatPie Studio Phase 2 Multi-Ring, Instrument Picker & Ghost Notes', () => {
  test('opens expandable instrument picker, adds split drum ring, switches focus, shows ghost notes, and loads assets 200 OK', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    const assetStatuses: Array<{ url: string; status: number }> = [];

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('response', (res) => {
      if (res.url().includes('/samples/') && res.url().endsWith('.mp3')) {
        assetStatuses.push({ url: res.url(), status: res.status() });
      }
    });

    await page.goto('/');
    await page.getByTestId('start-create-btn').click();
    await expect(page.getByTestId('start-overlay')).toBeHidden();

    // 1. Place a note on track 0 (Marimba) at bar 0, slice 0, degree 1 (Do)
    await page.getByTestId('roll-cell-0-0-1').click();
    await expect(page.getByTestId('note-block-0-0')).toBeVisible();

    const firstTrackId = await page.evaluate(
      () => window.__APP_STATE__?.().activeTrackId ?? ''
    );

    // 2. Open expandable instrument picker & select "原聲爵士鼓" (drums)
    await page.getByTestId('add-track-btn').click();
    await expect(page.getByTestId('instrument-picker-menu')).toBeVisible();
    await page.getByTestId('add-instrument-drums').click();
    await expect(page.getByTestId('instrument-picker-menu')).toBeHidden();

    const secondTrackId = await page.evaluate(
      () => window.__APP_STATE__?.().activeTrackId ?? ''
    );
    expect(secondTrackId).not.toBe(firstTrackId);

    // 3. Verify Piano Roll switched to Drums 4-row lane (Kick/Snare/HiHat/Clap)
    await expect(page.getByTestId('dynamic-piano-roll')).toHaveAttribute(
      'data-instrument-type',
      'drums'
    );
    await expect(page.getByTestId('pitch-row-label-1')).toContainText('Kick');

    // 4. Verify original Marimba track's note appears as a same-hue 18% opacity Ghost Note
    const ghostNote = page.getByTestId(`ghost-note-${firstTrackId}-0-0`);
    await expect(ghostNote).toHaveCount(1);
    await expect(ghostNote).toHaveAttribute('data-opacity', '0.18');

    // 5. Place a Kick hit and verify chord toggle is hidden on percussion blocks
    await page.getByTestId('roll-cell-0-0-1').click();
    await expect(page.getByTestId('note-block-0-0')).toBeVisible();
    await expect(page.getByTestId('chord-toggle-0-0')).toHaveCount(0);

    // 6. Click back on the first concentric ring 12 o'clock glyph to switch focus to Marimba
    await page.getByTestId(`select-track-${firstTrackId}`).click();
    await expect(page.getByTestId('dynamic-piano-roll')).toHaveAttribute(
      'data-active-track-id',
      firstTrackId
    );
    await expect(
      page.getByTestId(`ghost-note-${secondTrackId}-0-0`)
    ).toHaveCount(1);

    // 7. Verify sample manifest loaded with 200 OK and zero console/page errors
    expect(assetStatuses.length).toBeGreaterThan(0);
    for (const item of assetStatuses) {
      expect(item.status).toBe(200);
    }
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
