import { expect, test } from './mock-maps';
import type { Event, Journey } from '../src/types';

const web = process.env.REHOP_TEST_WEB ?? 'http://localhost:3000';
const api = process.env.REHOP_TEST_API ?? 'http://localhost:8000';

for (const width of [390, 1366]) {
  for (const scenario of ['S03', 'S04', 'S13', 'S15', 'S17']) {
    test(`${scenario} runs through the hosted picker at ${width}px`, async ({ page, request }) => {
      await page.setViewportSize({ width, height: 900 });
      if (scenario === 'S03' || scenario === 'S04') {
        await page.goto(web);
        const shortcuts = page.getByRole('region', { name: 'Try pickup protection' });
        const shortcut = shortcuts.getByRole('link', { name: scenario === 'S04' ? /Driver cancels/ : /Driver stops moving/ });
        await expect(shortcut).toBeInViewport();
        await shortcut.click();
        await expect(page).toHaveURL(`${web}/book?scenario=${scenario}`);
      } else {
        await page.goto(`${web}/book`);
      }
      const picker = page.getByLabel('Pickup scenario');
      await expect(picker.locator('option:not(:disabled)')).toHaveCount(6);
      await expect(page.getByRole('link', { name: 'See practice scenarios' })).toBeInViewport();
      await expect(page.getByRole('button', { name: 'Find my ride' })).toBeInViewport({ ratio: 1 });
      if (scenario !== 'S03' && scenario !== 'S04') await picker.selectOption(scenario);
      if (scenario === 'S04') {
        const auto = page.getByRole('switch', { name: /^Auto-rebook if my driver cancels/ });
        await expect(auto).toBeChecked();
        await expect(auto).toBeDisabled();
      }
      await expect(picker).toHaveValue(scenario);

      const creation = page.waitForResponse(response => response.request().method() === 'POST' &&
        new URL(response.url()).searchParams.get('scenario') === scenario);
      await page.getByRole('button', { name: 'Find my ride' }).click();
      const created = await creation;
      expect(created.status()).toBe(201);
      const rider = (await created.request().allHeaders())['x-ride-rider'];
      expect(rider).toMatch(/^[0-9a-f-]{36}$/);
      const initial: Journey = await created.json();
      expect(initial).toMatchObject({ scenario, state: 'WAITING_FOR_RIDE', active_ride_id: null });
      const journey = `${api}/api/v1/journeys/${initial.id}`;
      const headers = { 'X-Ride-Rider': rider };

      try {
        await expect(page.getByText('This practice ride runs at 20× after booking.')).toBeVisible();
        const book = page.getByRole('button', { name: 'Book', exact: true });
        await expect(book).toHaveCount(1);
        if (scenario === 'S04') {
          await expect(book).toHaveAccessibleDescription(/automatically book an eligible replacement/);
        }
        const booking = page.waitForResponse(response => response.url() === `${journey}/book`);
        const playback = page.waitForResponse(response => response.url() === `${journey}/play` && response.ok());
        await book.click();
        const booked = await booking;
        expect(booked.status()).toBe(200);
        expect((await booked.request().allHeaders())['x-ride-rider']).toBe(rider);
        const original: Journey = await booked.json();
        expect(original.active_ride_id).toBeTruthy();
        const playing = await playback;
        expect((await playing.request().allHeaders())['x-ride-rider']).toBe(rider);
        expect(await playing.json()).toMatchObject({ speed: 20, playing: true });
        await expect(page).toHaveURL(`${web}/journey/${initial.id}`);
        if (scenario === 'S04') {
          await expect(page.getByRole('status').filter({ hasText: 'Your driver cancelled. Replacement confirmed' })).toBeVisible();
          await expect(page.getByRole('button', { name: /Review replacement|Review switch/ })).toHaveCount(0);
          const replacement: Journey = await (await request.get(journey, { headers })).json();
          expect(replacement.active_ride_id).toBeTruthy();
          expect(replacement.active_ride_id).not.toBe(original.active_ride_id);
          const { events }: { events: Event[] } = await (await request.get(`${journey}/events`, { headers })).json();
          const types = events.map(event => event.type);
          expect(types).toContain('DRIVER_CANCELLED');
          expect(types).toContain('RECOVERY_SUCCEEDED');
          expect(types).not.toContain('APPROVAL_REQUIRED');
          expect(types.filter(type => type === 'RIDE_CONFIRMED')).toHaveLength(2);
          await page.getByRole('button', { name: 'Confirm boarding' }).click({ timeout: 30_000 });
          await page.getByRole('button', { name: 'Skip to drop-off' }).click();
          await expect(page.getByRole('heading', { name: 'Trip completed' })).toBeVisible();
          return;
        }
        const review = page.getByRole('button', { name: 'Review switch & fee' });
        await expect(review).toBeVisible({ timeout: 30_000 });
        await expect(review).toBeInViewport({ ratio: 1 });
        await expect(page.getByRole('heading', { name: 'Backup ride available' })).toBeInViewport();
        if (scenario === 'S03') {
          await expect(page.getByText(/Your driver hasn’t moved.*Your approval is required/)).toBeInViewport();
          const waiting: Journey = await (await request.get(journey, { headers })).json();
          expect(waiting.active_ride_id).toBe(original.active_ride_id);
        }
        await review.click();
        if (scenario === 'S13') {
          const card = page.getByRole('region', { name: 'Driver message' });
          await expect(card.getByText('Driver wants you to cancel')).toBeVisible();
          await expect(page.getByRole('complementary', { name: 'Ride activity' })
            .getByText('Driver wants you to cancel')).toBeVisible();
        }
        const approval = page.getByRole('dialog').getByRole('button', { name: 'Approve switch' });
        const reviewing: Journey = await (await request.get(journey, { headers })).json();
        // Cross several 20× ticks to prove the offer stays valid while the dialog is open.
        await new Promise(resolve => setTimeout(resolve, 1_000));
        const stillReviewing: Journey = await (await request.get(journey, { headers })).json();
        expect(stillReviewing.version).toBe(reviewing.version);
        const approved = page.waitForResponse(response => response.url() === `${journey}/rescue/approve`);
        await approval.click();
        const result = await approved;
        expect(result.status()).toBe(200);
        const resolved: Journey = await result.json();

        if (scenario === 'S15') {
          await expect(page.getByText('Your original ride was cancelled. You have no confirmed ride.')).toBeVisible();
          expect(resolved).toMatchObject({ state: 'EXHAUSTED', active_ride_id: null });
        } else {
          if (scenario === 'S17') {
            expect(resolved).toMatchObject({ state: 'RECONCILING', active_ride_id: original.active_ride_id });
            await expect(page.getByText('Provider status verified')).toBeVisible();
          }
          await expect(page.getByText(/Replacement booked with Provider/)).toBeVisible();
        }

        const response = await request.get(`${journey}/events`, { headers });
        expect(response.ok()).toBe(true);
        const { events }: { events: Event[] } = await response.json();
        const types = events.map(event => event.type);
        expect(types).toContain('APPROVAL_REQUIRED');
        expect(types.filter(type => type === 'RIDE_CONFIRMED')).toHaveLength(scenario === 'S15' ? 1 : 2);
        if (scenario === 'S13') expect(types).toContain('DRIVER_MESSAGE_CLASSIFIED');
        if (scenario === 'S15') expect(types).toContain('RECOVERY_EXHAUSTED');
        if (scenario === 'S17') {
          expect(types).toContain('RECONCILIATION_REQUIRED');
          expect(types.indexOf('RECONCILED')).toBeGreaterThan(types.indexOf('RECONCILIATION_REQUIRED'));
          expect(types.indexOf('RECOVERY_SUCCEEDED')).toBeGreaterThan(types.indexOf('RECONCILED'));
        }
      } finally {
        await request.post(`${journey}/cancel`, { headers, data: { idempotency_key: crypto.randomUUID() } }).catch(() => {});
      }
    });
  }
}
