import { expect, test } from './mock-maps';
import { type Page } from '@playwright/test';
import type { Event, Journey } from '../src/types';

const web = process.env.REHOP_TEST_WEB ?? 'http://localhost:3000';
const api = process.env.REHOP_TEST_API ?? 'http://localhost:8000';

async function bookPractice(page: Page) {
  await page.goto(`${web}/book`);
  const picker = page.getByLabel('Pickup scenario');
  await expect(picker).toHaveValue('S01');
  await page.getByRole('button', { name: 'Recommended · Driver gets stuck' }).click();
  await expect(picker).toHaveValue('S03');
  await page.getByRole('switch', { name: /^Auto-rebook if my driver cancels/ }).uncheck();
  await page.getByRole('button', { name: 'Find my ride' }).click();
  await page.getByRole('button', { name: 'Book', exact: true }).click();
  const pickup = page.getByRole('region', { name: 'Simulated pickup speed' });
  await pickup.getByRole('button', { name: 'Normal speed' }).click();
  await expect(pickup.getByRole('status')).toContainText('Pickup running at 1×');
  return pickup;
}

for (const width of [390, 1366]) {
  test(`practice skips pickup and drop-off with boarding in between at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const pickup = await bookPractice(page);
    await expect(page.getByRole('button', { name: 'Skip to drop-off' })).toHaveCount(0);
    await pickup.getByRole('button', { name: 'Skip to pickup' }).click();
    await page.getByRole('button', { name: 'Confirm boarding' }).click();
    const trip = page.getByRole('region', { name: 'Simulated trip speed' });
    await expect(trip.getByRole('button', { name: /Fast-forward trip/ })).toBeVisible();
    await trip.getByRole('button', { name: 'Skip to drop-off' }).click();
    await expect(page.getByRole('heading', { name: 'Trip completed' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Trip completed' })).toBeVisible();
  });

  for (const action of ['Driver stops moving', 'Driver cancels']) {
    test(`practice applies ${action.toLowerCase()} through the backend at ${width}px`, async ({ page, request }) => {
      await page.setViewportSize({ width, height: 900 });
      const pickup = await bookPractice(page);
      const journey = `${api}/api/v1${new URL(page.url()).pathname}`.replace('/journey/', '/journeys/');
      const simulation = pickup.getByRole('region', { name: 'Simulate a pickup problem' });
      await expect(simulation.getByRole('button', { name: 'Driver stops moving' })).toBeInViewport();
      await expect(simulation.getByRole('button', { name: 'Driver cancels' })).toBeInViewport();
      const applied = page.waitForResponse(response => response.url() === `${journey}/practice`);
      await simulation.getByRole('button', { name: action }).click();
      const response = await applied;
      expect(response.status()).toBe(200);
      const state: Journey = await response.json();
      const headers = { 'X-Ride-Rider': (await response.request().allHeaders())['x-ride-rider'] };
      try {
        const eventsResponse = await request.get(`${journey}/events`, { headers });
        expect(eventsResponse.ok()).toBe(true);
        const { events }: { events: Event[] } = await eventsResponse.json();
        if (action === 'Driver stops moving') {
          const distances = events.filter(event => event.type === 'TELEMETRY_UPDATED' &&
            event.seq <= state.last_event_seq).slice(-4).map(event => event.payload.distance_to_pickup_m);
          expect(distances).toHaveLength(4);
          expect(new Set(distances).size).toBe(1);
          await expect(page.getByText('Driver position has stayed the same', { exact: true })).toBeVisible();
        } else {
          expect(events.some(event => event.type === 'DRIVER_CANCELLED')).toBe(true);
          expect(state.active_ride_id).toBeNull();
          await expect(page.getByRole('region', { name: 'Pickup status' }).getByText('Your driver cancelled', { exact: true })).toBeVisible();
          await expect(page.getByRole('button', { name: 'Review replacement' })).toBeVisible();
        }
      } finally {
        await request.post(`${journey}/cancel`, { headers, data: { idempotency_key: crypto.randomUUID() } }).catch(() => {});
      }
    });
  }
}
