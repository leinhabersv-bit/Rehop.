import { expect, test } from './mock-maps';
import { type APIRequestContext, type Page } from '@playwright/test';
import type { Event, Journey } from '../src/types';

const web = process.env.REHOP_TEST_WEB ?? 'http://localhost:3000';
const api = process.env.REHOP_TEST_API ?? 'http://localhost:8000';

const viewports = [
  { width: 390, height: 844 },
  { width: 1366, height: 900 },
] as const;

async function assertFitsViewport(page: Page, width: number) {
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth).toBeLessThanOrEqual(width);
}

async function getRiderId(page: Page) {
  await page.goto(web);
  return page.evaluate(() => new Promise<string>((resolve, reject) => {
    const open = indexedDB.open('rehop-booking', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('identity');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const transaction = db.transaction('identity', 'readwrite');
      const store = transaction.objectStore('identity');
      const read = store.get('rider');
      let id: string;
      read.onsuccess = () => {
        id = read.result ?? crypto.randomUUID();
        if (!read.result) store.put(id, 'rider');
      };
      transaction.oncomplete = () => { db.close(); resolve(id); };
      transaction.onabort = () => { db.close(); reject(transaction.error); };
    };
  }));
}

async function getJourney(request: APIRequestContext, id: string, rider?: string): Promise<Journey> {
  const response = await request.get(`${api}/api/v1/journeys/${id}`, {
    headers: rider ? { 'X-Ride-Rider': rider } : undefined,
  });
  expect(response.ok()).toBe(true);
  return response.json();
}

async function tick(request: APIRequestContext, id: string, steps: number, rider?: string) {
  const response = await request.post(`${api}/api/v1/journeys/${id}/tick`, {
    data: { steps },
    headers: rider ? { 'X-Ride-Rider': rider } : undefined,
  });
  expect(response.ok()).toBe(true);
}

async function openScenario(page: Page, request: APIRequestContext, scenario: string, quotes = false) {
  const rider = await getRiderId(page);
  const response = await request.post(`${api}/api/v1/scenarios/${scenario}/run`, {
    data: {},
    headers: { 'X-Ride-Rider': rider },
  });
  expect(response.ok()).toBe(true);
  const journey: Journey = await response.json();
  await page.goto(quotes ? `${web}/compare?journey=${journey.id}` : `${web}/journey/${journey.id}`);
  return { journey, rider };
}

async function bookFromSetup(page: Page, width: number, scenario: 'S01' | 'S03' = 'S01') {
  await page.goto(`${web}/book`);
  await expect(page.getByRole('button', { name: 'Find my ride' })).toBeVisible();
  await assertFitsViewport(page, width);
  if (scenario === 'S03') {
    await page.getByRole('button', { name: 'Recommended · Driver gets stuck' }).click();
    await expect(page.getByLabel('Pickup scenario')).toHaveValue('S03');
  }
  await expect(page.getByRole('switch', { name: /^Auto-rebook if my driver cancels/ })).not.toBeChecked();
  await page.getByRole('button', { name: 'Find my ride' }).click();
  await expect(page.getByRole('heading', { name: 'Review your ride' })).toBeVisible();
  await assertFitsViewport(page, width);
  const id = new URL(page.url()).searchParams.get('journey');
  if (!id) throw new Error('Missing journey ID on compare page');
  const submitted = page.waitForRequest((req) => req.method() === 'POST' && req.url().endsWith('/book'));
  await page.getByRole('button', { name: 'Book', exact: true }).click();
  const rider = (await submitted).headers()['x-ride-rider'];
  await expect(page).toHaveURL(`${web}/journey/${id}`);
  await expect(page.getByRole('heading', { name: 'Your pickup' })).toBeVisible();
  await assertFitsViewport(page, width);
  return { id, rider };
}

for (const { width, height } of viewports) {
  test(`preemptive switch rejection keeps original ride active through completion at ${width}px`, async ({ page, request }) => {
    await page.setViewportSize({ width, height });
    const { id, rider } = await bookFromSetup(page, width, 'S03');
    const original = await getJourney(request, id, rider);
    expect(original.state).toBe('MONITORING');
    expect(original.active_ride_id).toBeTruthy();

    await tick(request, id, 24, rider);
    await expect(page.getByRole('button', { name: 'Review switch & fee' })).toBeVisible();
    await assertFitsViewport(page, width);

    await page.getByRole('button', { name: 'Keep waiting' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'You chose to keep waiting. Your current ride remains active.' }),
    ).toBeVisible();
    await assertFitsViewport(page, width);

    await expect.poll(async () => (await getJourney(request, id, rider)).state).toBe('MONITORING');
    const kept = await getJourney(request, id, rider);
    expect(kept.active_ride_id).toBe(original.active_ride_id);
    expect(kept.pending_backup).toBeNull();

    const eventsResponse = await request.get(`${api}/api/v1/journeys/${id}/events`, {
      headers: { 'X-Ride-Rider': rider },
    });
    expect(eventsResponse.ok()).toBe(true);
    const { events }: { events: Event[] } = await eventsResponse.json();
    expect(events.some((event) => event.type === 'SWITCH_REJECTED')).toBe(true);

    const pickupControls = page.getByRole('region', { name: 'Simulated pickup speed' });
    await pickupControls.getByRole('button', { name: 'Normal speed' }).click();
    await expect(pickupControls.getByRole('status')).toHaveText('Pickup running at 1×.');
    await pickupControls.getByRole('button', { name: 'Skip to pickup' }).click();

    await page.getByRole('button', { name: 'Confirm boarding' }).click();
    await expect(page.getByRole('heading', { name: 'You’re on your way' })).toBeVisible();
    const transit = page.getByRole('region', { name: 'Trip progress' });
    await expect(transit.getByText('Arrival ETA', { exact: true })).toBeVisible();
    await expect(transit.getByText('Remaining distance', { exact: true })).toBeVisible();
    await assertFitsViewport(page, width);

    const tripControls = page.getByRole('region', { name: 'Simulated trip speed' });
    await tripControls.getByRole('button', { name: 'Skip to drop-off' }).click();
    await expect(page.getByRole('heading', { name: 'Trip completed' })).toBeVisible();
    await assertFitsViewport(page, width);
  });

  test(`manual replacement decline after driver cancellation ends in EXHAUSTED at ${width}px`, async ({ page, request }) => {
    await page.setViewportSize({ width, height });
    const { id, rider } = await bookFromSetup(page, width, 'S03');

    const pickupControls = page.getByRole('region', { name: 'Simulated pickup speed' });
    await pickupControls.getByRole('button', { name: 'Normal speed' }).click();
    await expect(pickupControls.getByRole('status')).toHaveText('Pickup running at 1×.');

    await page.getByRole('region', { name: 'Simulate a pickup problem' })
      .getByRole('button', { name: 'Driver cancels' }).click();

    const pickup = page.getByRole('region', { name: 'Pickup status' });
    await expect(pickup.getByRole('status').filter({ hasText: 'Your driver cancelled' })).toBeInViewport();
    await expect(pickup.getByRole('button', { name: 'Review replacement' })).toBeVisible();
    await assertFitsViewport(page, width);

    await pickup.getByRole('button', { name: 'Decline backup' }).click();
    await expect.poll(async () => (await getJourney(request, id, rider)).state).toBe('EXHAUSTED');
    await expect(
      pickup.getByRole('status').filter({ hasText: 'You declined the backup. You have no confirmed ride.' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /^(Book|Confirm boarding|Approve.*)$/i })).toHaveCount(0);
    await assertFitsViewport(page, width);

    await page.goto(`${web}/home`);
    const update = page.getByRole('region', { name: 'Ride update' });
    await expect(update.getByRole('status')).toContainText('Your driver cancelled');
    await expect(update.getByRole('status')).toContainText('You have no confirmed ride.');
    await expect(update).toBeInViewport();
    const retryLink = update.getByRole('link', { name: 'Get a new ride' });
    await expect(retryLink).toBeVisible();
    await retryLink.click();
    await expect(page).toHaveURL(`${web}/book?edit=${encodeURIComponent(id)}`);
    await expect(page.getByRole('button', { name: 'Find my ride' })).toBeVisible();
    await assertFitsViewport(page, width);
  });

  test(`pause playback and driver asks to cancel practice control at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const { id } = await bookFromSetup(page, width, 'S03');

    const pickupControls = page.getByRole('region', { name: 'Simulated pickup speed' });
    await pickupControls.getByRole('button', { name: 'Normal speed' }).click();
    await expect(pickupControls.getByRole('status')).toHaveText('Pickup running at 1×.');

    const pauseResponsePromise = page.waitForResponse(
      (res) => res.url().endsWith(`/journeys/${id}/pause`) && res.request().method() === 'POST',
    );
    await pickupControls.getByRole('button', { name: 'Pause' }).click();
    const pauseResponse = await pauseResponsePromise;
    expect(pauseResponse.status()).toBe(200);
    expect(await pauseResponse.json()).toMatchObject({ playing: false });
    await expect(pickupControls.getByRole('status')).toHaveText('Pickup paused. Choose 1× or 20× to resume.');
    await assertFitsViewport(page, width);

    const messageResponsePromise = page.waitForResponse(
      (res) => res.url().endsWith(`/journeys/${id}/driver-message`) && res.request().method() === 'POST',
    );
    await page.getByRole('region', { name: 'Simulate a pickup problem' })
      .getByRole('button', { name: 'Driver asks to cancel' }).click();
    const messageResponse = await messageResponsePromise;
    expect(messageResponse.status()).toBe(200);

    const driverMessageRegion = page.getByRole('region', { name: 'Driver message' });
    await expect(driverMessageRegion).toContainText('Driver wants you to cancel');
    await expect(driverMessageRegion).toContainText('Advisory only — RIDE & SEEK decides with telemetry and your limits.');
    await assertFitsViewport(page, width);
  });

  test(`S12 reconciliation ends in EXHAUSTED and USER_CANCELLED offers Plan a new ride at ${width}px`, async ({ page, request }) => {
    await page.setViewportSize({ width, height });
    const { journey, rider } = await openScenario(page, request, 'S12', true);
    await expect(page.getByRole('heading', { name: 'Review your ride' })).toBeVisible();
    await assertFitsViewport(page, width);

    await page.getByRole('button', { name: 'Book', exact: true }).click();
    await expect(page).toHaveURL(`${web}/journey/${journey.id}`);
    await expect(page.getByRole('status').filter({ hasText: 'Checking whether your booking went through…' })).toBeVisible();
    await assertFitsViewport(page, width);

    await tick(request, journey.id, 25, rider);
    await expect.poll(async () => (await getJourney(request, journey.id, rider)).state).toBe('EXHAUSTED');
    const exhausted = await getJourney(request, journey.id, rider);
    expect(exhausted.last_ride).toBeNull();

    await expect(
      page.getByRole('status').filter({ hasText: 'The provider could not confirm a booking. You have no confirmed ride.' }),
    ).toBeVisible();
    const newRideLink = page.getByRole('link', { name: 'Get a new ride' });
    await expect(newRideLink).toBeVisible();
    await expect(newRideLink).toHaveAttribute('href', `/book?edit=${encodeURIComponent(journey.id)}`);
    await assertFitsViewport(page, width);

    const { id: cancelledId, rider: cancelRider } = await bookFromSetup(page, width, 'S01');
    await page.getByRole('button', { name: 'Cancel ride', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm cancellation' }).click();
    await expect.poll(async () => (await getJourney(request, cancelledId, cancelRider)).state).toBe('USER_CANCELLED');
    await expect(
      page.getByRole('status').filter({ hasText: 'Journey stopped. No further recovery actions will run.' }),
    ).toBeVisible();
    const planNewLink = page.getByRole('link', { name: 'Plan a new ride' });
    await expect(planNewLink).toBeVisible();
    await expect(planNewLink).toHaveAttribute('href', '/book');
    await assertFitsViewport(page, width);

    await planNewLink.click();
    await expect(page).toHaveURL(`${web}/book`);
    await assertFitsViewport(page, width);
  });

  test(`S06 no eligible backup and S07 fare cap exhaustion at ${width}px`, async ({ page, request }) => {
    await page.setViewportSize({ width, height });

    const s06 = await openScenario(page, request, 'S06');
    await expect(page.getByRole('heading', { name: 'Your pickup' })).toBeVisible();
    await tick(request, s06.journey.id, 25, s06.rider);
    await expect.poll(async () => (await getJourney(request, s06.journey.id, s06.rider)).state).toBe('EXHAUSTED');
    const s06Pickup = page.getByRole('region', { name: 'Pickup status' });
    await expect(s06Pickup.getByText('Your driver cancelled', { exact: true })).toBeVisible();
    await expect(
      s06Pickup.getByRole('status').filter({ hasText: 'No eligible backup ride was available. You have no confirmed ride.' }),
    ).toBeVisible();
    const s06Link = s06Pickup.getByRole('link', { name: 'Get a new ride' });
    await expect(s06Link).toBeVisible();
    await expect(s06Link).toHaveAttribute('href', `/book?edit=${encodeURIComponent(s06.journey.id)}`);
    await assertFitsViewport(page, width);

    const s07 = await openScenario(page, request, 'S07');
    await expect(page.getByRole('heading', { name: 'Your pickup' })).toBeVisible();
    await tick(request, s07.journey.id, 25, s07.rider);
    await expect.poll(async () => (await getJourney(request, s07.journey.id, s07.rider)).state).toBe('EXHAUSTED');
    const s07Pickup = page.getByRole('region', { name: 'Pickup status' });
    await expect(s07Pickup.getByText('Your driver cancelled', { exact: true })).toBeVisible();
    await expect(
      s07Pickup.getByRole('status').filter({ hasText: 'All available backup rides exceeded your ₹330 max fare. You have no confirmed ride.' }),
    ).toBeVisible();
    const s07Link = s07Pickup.getByRole('link', { name: 'Get a new ride' });
    await expect(s07Link).toBeVisible();
    await expect(s07Link).toHaveAttribute('href', `/book?edit=${encodeURIComponent(s07.journey.id)}`);
    await assertFitsViewport(page, width);
  });

  test(`rapid scenario-picker selection submits S15 at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto(`${web}/book`);
    const picker = page.getByLabel('Pickup scenario');
    await expect(picker.locator('option:not(:disabled)')).toHaveCount(5);
    await expect(page.getByRole('button', { name: 'Find my ride' })).toBeEnabled();

    const creation = page.waitForResponse(
      (res) => res.request().method() === 'POST' && new URL(res.url()).pathname.endsWith('/api/v1/journeys'),
    );
    await picker.selectOption('S15');
    await page.getByRole('button', { name: 'Find my ride' }).click();
    const created = await creation;
    expect(new URL(created.url()).searchParams.get('scenario')).toBe('S15');
    expect(created.status()).toBe(201);

    await expect(page.getByText('This practice ride runs at 20× after booking.')).toBeVisible();
    await assertFitsViewport(page, width);
  });

  test(`AI max-fare flow supports explicit edit and omits invented budget at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto(`${web}/book`);
    await expect(page.getByRole('button', { name: 'Find my ride' })).toBeEnabled();
    await assertFitsViewport(page, width);

    const summary = page.getByText('Describe your trip with AI', { exact: true });
    await summary.click();
    await page.getByLabel('Describe your ride').fill('From VIT Chennai to Chennai Airport, under ₹350');
    await page.getByRole('button', { name: /interpret/i }).click();

    const reviewHeading = page.getByRole('heading', { name: 'Review your ride request' });
    await expect(reviewHeading).toBeVisible();
    const reviewCard = reviewHeading.locator('..').locator('..');
    await expect(reviewCard.getByText('₹350', { exact: true })).toBeVisible();

    await reviewCard.getByRole('button', { name: 'Quick edit' }).click();
    await reviewCard.getByLabel('Suggested max fare (₹)').fill('200');
    await reviewCard.getByRole('button', { name: 'Use these trip details' }).click();

    await expect(page.getByLabel('Max fare (₹)')).toHaveValue('200');
    await page.getByRole('button', { name: 'Find my ride' }).click();

    await expect(page.getByRole('heading', { name: 'No rides within your budget' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Book', exact: true })).toHaveCount(0);
    await assertFitsViewport(page, width);

    await page.goto(`${web}/book`);
    await expect(page.getByRole('button', { name: 'Find my ride' })).toBeEnabled();
    await page.getByText('Describe your trip with AI', { exact: true }).click();
    await page.getByLabel('Describe your ride').fill('From VIT Chennai to Chennai Airport');
    await page.getByRole('button', { name: /interpret/i }).click();

    await expect(reviewHeading).toBeVisible();
    await expect(reviewCard.getByText('Max fare (₹)')).toHaveCount(0);
    await expect(reviewCard.getByText(/₹/)).toHaveCount(0);

    await reviewCard.getByRole('button', { name: 'Use these trip details' }).click();
    await expect(page.getByLabel('Max fare (₹)')).toHaveValue('650');
    await assertFitsViewport(page, width);
  });
}
