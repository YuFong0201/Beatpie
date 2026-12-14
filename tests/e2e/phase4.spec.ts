import { expect, test } from '@playwright/test';

test.describe('BeatPie Studio Phase 4 Export, Dancer & Persistence', () => {
  test('renders Rive dancer, exports valid WAV file, and persists project across reload', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    await page.goto('/');
    await page.getByTestId('start-create-btn').click();
    await expect(page.getByTestId('start-overlay')).toBeHidden();

    // 1. Verify Rive Dancer bridge renders
    const dancer = page.getByTestId('rive-dancer');
    await expect(dancer).toBeVisible();
    await expect(dancer).toHaveAttribute(
      'data-rive-src',
      './assets/rive/dancer.riv'
    );

    // 2. Place a note & change key to F Major (triggers auto-save to localStorage)
    await page.getByTestId('key-btn-F').click();
    await page.getByTestId('roll-cell-0-0-2').click();
    await expect(page.getByTestId('note-block-0-0')).toBeVisible();

    // 3. Export offline WAV and verify download triggers cleanly
    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('export-wav-btn').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toContain('Fmajor');
    expect(download.suggestedFilename().endsWith('.wav')).toBe(true);

    // 4. Reload page and verify project state persisted via localStorage
    await page.reload();
    await page.getByTestId('start-create-btn').click();
    const persisted = await page.evaluate(() => {
      const s = window.__APP_STATE__?.();
      return {
        keySignature: s?.keySignature,
        noteCount: s?.tracks[0]?.notes.length ?? 0,
      };
    });
    expect(persisted.keySignature).toBe('F');
    expect(persisted.noteCount).toBe(1);

    // Clean up localStorage so other tests start fresh
    await page.evaluate(() => window.localStorage.clear());

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
