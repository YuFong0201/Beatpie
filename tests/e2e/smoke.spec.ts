import { expect, test } from '@playwright/test';

test.describe('BeatPie Studio smoke check', () => {
  test('renders start overlay, unlocks audio, and switches rhythm preset', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');
    await expect(page.getByTestId('start-overlay')).toBeVisible();

    await page.getByTestId('start-create-btn').click();
    await expect(page.getByTestId('start-overlay')).toBeHidden();

    // Switch to preset "二拍長音" [2, 1, 1] (3 slices)
    await page.getByTestId('preset-card-half-quarter').click();

    const sliceCount = await page.evaluate(() => {
      const state = window.__APP_STATE__?.();
      const active = state?.tracks.find((t) => t.id === state.activeTrackId);
      return active?.slices.length ?? 0;
    });
    expect(sliceCount).toBe(3);
    expect(errors).toEqual([]);
  });
});
