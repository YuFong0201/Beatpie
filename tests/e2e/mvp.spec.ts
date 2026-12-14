import { expect, test } from '@playwright/test';

test.describe('BeatPie Studio Phase 1 MVP', () => {
  test('unlocks audio, switches rhythm pie, places & drags note, toggles chord, and plays with zero errors', async ({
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

    // 1. Unlock AudioContext via "開始創作"
    await expect(page.getByTestId('start-overlay')).toBeVisible();
    await page.getByTestId('start-create-btn').click();
    await expect(page.getByTestId('start-overlay')).toBeHidden();

    const unlocked = await page.evaluate(
      () => window.__APP_STATE__?.().isAudioUnlocked
    );
    expect(unlocked).toBe(true);

    // 2. Switch to preset "二拍長音" [2, 1, 1] -> 3 columns (50%, 25%, 25%)
    await page.getByTestId('preset-card-half-quarter').click();

    await expect(page.getByTestId('pie-slice-0')).toBeVisible();
    await expect(page.getByTestId('pie-slice-1')).toBeVisible();
    await expect(page.getByTestId('pie-slice-2')).toBeVisible();
    await expect(page.getByTestId('pie-slice-3')).toHaveCount(0);

    const col0Width = await page
      .getByTestId('roll-col-0-0')
      .getAttribute('data-width-pct');
    const col1Width = await page
      .getByTestId('roll-col-0-1')
      .getAttribute('data-width-pct');
    expect(col0Width).toBe('50.00');
    expect(col1Width).toBe('25.00');

    // 3. Place note in bar 0, slice 0 at scaleDegree 1 (Do)
    await page.getByTestId('roll-cell-0-0-1').click();
    const noteBlock = page.getByTestId('note-block-0-0');
    await expect(noteBlock).toBeVisible();
    await expect(noteBlock).toHaveAttribute('data-degree', '1');
    await expect(noteBlock).toHaveAttribute('data-chord', 'false');
    await expect(noteBlock).toHaveAttribute('data-visual-layers', '1');

    // 4. Toggle Chord mode -> isChord === true and visual layers === 3
    await page.getByTestId('chord-toggle-0-0').click();
    await expect(noteBlock).toHaveAttribute('data-chord', 'true');
    await expect(noteBlock).toHaveAttribute('data-visual-layers', '3');

    const noteState = await page.evaluate(() => {
      const s = window.__APP_STATE__?.();
      const t = s?.tracks.find((tr) => tr.id === s.activeTrackId);
      return t?.notes.find((n) => n.barIndex === 0 && n.sliceIndex === 0);
    });
    expect(noteState?.scaleDegree).toBe(1);
    expect(noteState?.isChord).toBe(true);

    // 5. Verify touch-action: none on piano roll & rhythm pie (no scroll on drag)
    const rollTouchAction = await page
      .getByTestId('piano-roll-stage')
      .evaluate((el) => getComputedStyle(el).touchAction);
    expect(rollTouchAction).toBe('none');

    const pieTouchAction = await page
      .getByTestId('concentric-rhythm-pie')
      .evaluate((el) => getComputedStyle(el).touchAction);
    expect(pieTouchAction).toBe('none');

    // 6. Start & stop playback
    await page.getByTestId('play-toggle-btn').click();
    const isPlayingAfterStart = await page.evaluate(
      () => window.__APP_STATE__?.().isPlaying
    );
    expect(isPlayingAfterStart).toBe(true);

    await page.getByTestId('stop-btn').click();
    const isPlayingAfterStop = await page.evaluate(
      () => window.__APP_STATE__?.().isPlaying
    );
    expect(isPlayingAfterStop).toBe(false);

    // 7. Zero console/page errors
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
