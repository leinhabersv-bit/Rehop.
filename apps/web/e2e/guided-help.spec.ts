import { expect, test, type Locator, type Page } from '@playwright/test';

const web = process.env.REHOP_TEST_WEB ?? 'http://localhost:3000';

async function checkPlacement(page: Page, tour: Locator) {
  const spotlight = tour.locator('[data-tour-spotlight]');
  const card = tour.locator('[data-tour-card]');
  await expect(spotlight).toBeVisible();
  const target = (await spotlight.boundingBox())!;
  const panel = (await card.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(panel.x).toBeGreaterThanOrEqual(0);
  expect(panel.y).toBeGreaterThanOrEqual(0);
  expect(panel.x + panel.width).toBeLessThanOrEqual(viewport.width + 1);
  expect(panel.y + panel.height).toBeLessThanOrEqual(viewport.height + 1);
  expect(
    panel.x >= target.x + target.width || panel.x + panel.width <= target.x ||
    panel.y >= target.y + target.height || panel.y + panel.height <= target.y,
  ).toBe(true);
  await expect(tour.getByRole('heading')).toBeInViewport();
  await expect(tour.getByRole('button', { name: 'Close tour' })).toBeInViewport({ ratio: 1 });
  await expect(tour.getByRole('button', { name: /^(Next|Done)$/ })).toBeInViewport({ ratio: 1 });
}

async function walkTour(page: Page, tour: Locator) {
  const next = tour.getByRole('button', { name: 'Next', exact: true });
  const done = tour.getByRole('button', { name: 'Done', exact: true });
  const titles: string[] = [];
  for (let count = 0; count < 20; count++) {
    const heading = tour.getByRole('heading');
    await expect(heading).toBeFocused();
    titles.push(await heading.innerText());
    await checkPlacement(page, tour);
    if (await done.isVisible()) {
      await done.click();
      return titles;
    }
    await next.click();
  }
  throw new Error('Tour never reached its last step');
}

for (const { width, height } of [
  { width: 320, height: 568 }, { width: 390, height: 844 },
  { width: 1024, height: 550 }, { width: 1366, height: 768 },
]) {
  test(`the feature tour highlights one booking control at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto(`${web}/book`);
    const help = page.getByRole('button', { name: 'Help and feature tour' });
    await expect(page.getByRole('button', { name: 'Find my ride' })).toBeEnabled();
    await help.click();
    const tour = page.getByRole('dialog');
    await expect(tour.getByRole('heading', { name: 'Pickup and destination' })).toBeFocused();
    const spotlight = tour.locator('[data-tour-spotlight]');
    await expect(spotlight).toBeVisible();
    const first = await spotlight.boundingBox();
    const locations = await page.locator('[data-help="locations"]').boundingBox();
    expect(first!.x).toBeCloseTo(locations!.x - 6, 0);
    expect(first!.y).toBeCloseTo(locations!.y - 6, 0);
    expect(first!.width).toBeGreaterThanOrEqual(locations!.width);
    await tour.getByRole('button', { name: 'Next' }).click();
    await expect(tour.getByRole('heading', { name: 'Describe your trip with AI' })).toBeFocused();
    await checkPlacement(page, tour);
    await tour.getByRole('button', { name: 'Back' }).click();
    await expect(tour.getByRole('heading', { name: 'Pickup and destination' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(tour).toHaveCount(0);
    await expect(help).toBeFocused();
    await help.click();
    expect(await walkTour(page, tour)).toEqual(expect.arrayContaining([
      'Pickup and destination', 'Describe your trip with AI', 'Trip timing and map',
      'Max fare', 'Auto-rebooking', 'Try a scenario', 'Find my ride', 'Find your way around',
    ]));
  });
}

test('help follows the rider from home through booking, tracking and the receipt', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const help = page.getByRole('button', { name: 'Help and feature tour' });
  const tour = page.getByRole('dialog');
  async function checkFirstStep(title: string) {
    await help.click();
    await expect(tour.getByRole('heading', { name: title })).toBeFocused();
    return walkTour(page, tour);
  }

  await page.goto(web);
  await expect(page.getByRole('link', { name: 'Plan your ride' })).toBeVisible();
  await checkFirstStep('Plan your ride');
  await page.goto(`${web}/book`);
  await page.getByText('Try a scenario', { exact: true }).click();
  await page.getByLabel('Pickup scenario').selectOption('S03');
  await page.getByRole('button', { name: 'Find my ride' }).click();
  const booking = page.getByRole('button', { name: 'Book', exact: true });
  await expect(booking).toBeEnabled();
  await checkFirstStep('Book your recommended ride');
  await booking.click();
  const pickup = page.getByRole('region', { name: 'Simulated pickup speed' });
  await pickup.getByRole('button', { name: 'Normal speed' }).click();
  await expect(pickup.getByRole('status')).toContainText('Pickup running at 1×');
  expect(await checkFirstStep('Your driver’s approach')).toEqual(expect.arrayContaining([
    'Playback speed', 'Skip ahead', 'Simulate a pickup problem', 'Pickup protection', 'Ride activity',
  ]));
  await pickup.getByRole('button', { name: 'Skip to pickup' }).click();
  await page.getByRole('button', { name: 'Confirm boarding' }).click();
  await expect(page.getByRole('button', { name: 'Skip to drop-off' })).toBeVisible();
  expect(await checkFirstStep('Your destination ETA')).toEqual(expect.arrayContaining(['Playback speed', 'Skip ahead']));
  await page.getByRole('button', { name: 'Skip to drop-off' }).click();
  await expect(page.getByRole('heading', { name: 'Trip completed' })).toBeVisible();
  await checkFirstStep('Trip receipt');
  await page.goto(`${web}/trips`);
  await expect(page.getByRole('heading', { name: 'Your rides' })).toBeVisible();
  expect(await checkFirstStep('Your rides')).toContain('Delete a past ride');
});

for (const width of [390, 1366]) {
  test(`help explains the driver message and backup offer at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 760 });
    await page.goto(`${web}/book`);
    await page.getByText('Try a scenario', { exact: true }).click();
    await page.getByLabel('Pickup scenario').selectOption('S13');
    await page.getByRole('button', { name: 'Find my ride' }).click();
    await page.getByRole('button', { name: 'Book', exact: true }).click();
    const protection = page.getByRole('region', { name: 'Pickup protection' });
    await expect(protection.getByRole('region', { name: 'Driver message' })).toBeVisible();
    await expect(protection.getByRole('button', { name: 'Review switch & fee' })).toBeVisible();
    await page.getByRole('button', { name: 'Help and feature tour' }).click();
    const tour = page.getByRole('dialog');
    expect(await walkTour(page, tour)).toEqual(expect.arrayContaining(['Driver messages', 'Review a backup']));
    await expect(protection.getByText('Driver wants you to cancel')).toBeVisible();
    await page.getByRole('button', { name: 'Cancel ride', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm cancellation' }).click();
  });
}
