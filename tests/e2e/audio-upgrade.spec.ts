import { expect, test } from '@playwright/test';

const ALL_10_INSTRUMENTS = [
  'piano',
  'marimba',
  'glockenspiel',
  'guitar',
  'pizzicato',
  'flute',
  'trumpet',
  'bass',
  'drums',
  'percussion',
] as const;

test.describe('BeatPie 10-Instrument Real MP3 Audio Upgrade (AUDIO_UPGRADE_SPEC.md §6)', () => {
  test.describe.configure({ timeout: 45000 });

  test('loads all 10 instruments via /samples/**/*.mp3 (200 OK, zero .ogg) and plays 4 chord rings with zero errors', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    const mp3Responses: Array<{ url: string; status: number }> = [];
    const oggRequests: string[] = [];

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('request', (req) => {
      if (req.url().toLowerCase().includes('.ogg')) {
        oggRequests.push(req.url());
      }
    });
    page.on('response', (res) => {
      if (res.url().includes('/samples/') && res.url().endsWith('.mp3')) {
        mp3Responses.push({ url: res.url(), status: res.status() });
      }
    });

    await page.goto('/');
    await page.getByTestId('start-create-btn').click();
    await expect(page.getByTestId('start-overlay')).toBeHidden();

    // Add remaining 9 instruments (marimba is already ring 0 -> total 10 rings!)
    for (const id of ALL_10_INSTRUMENTS) {
      if (id === 'marimba') continue;
      await page.getByTestId('add-track-btn').click();
      await page.getByTestId(`add-instrument-${id}`).click();
    }

    const trackCount = await page.evaluate(
      () => window.__APP_STATE__?.().tracks.length ?? 0
    );
    expect(trackCount).toBe(10);

    // Wait briefly for MP3 fetches to settle
    await page.waitForTimeout(800);

    // Every MP3 sample request must return 200 OK, and zero .ogg requests allowed
    expect(mp3Responses.length).toBeGreaterThanOrEqual(40);
    for (const res of mp3Responses) {
      expect(res.status).toBe(200);
    }
    expect(oggRequests).toEqual([]);

    // Place notes & start playback across the multi-ring composition
    await page.getByTestId('roll-cell-0-0-1').click();
    await page.getByTestId('play-toggle-btn').click();
    await page.waitForTimeout(500);
    await page.getByTestId('stop-btn').click();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
