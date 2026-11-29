import { expect, test } from '@playwright/test';

const web = process.env.REHOP_TEST_WEB ?? 'http://localhost:3000';

for (const width of [320, 1366]) {
  test(`the feature tour highlights one booking control at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 760 });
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
    const selected = await spotlight.boundingBox();
    const card = await tour.getByRole('heading').locator('..').boundingBox();
    expect(card!.y >= selected!.y + selected!.height || card!.y + card!.height <= selected!.y).toBe(true);
    await tour.getByRole('button', { name: 'Back' }).click();
    await expect(tour.getByRole('heading', { name: 'Pickup and destination' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(tour).toHaveCount(0);
    await expect(help).toBeFocused();
  });
}

test('help follows the rider from home through booking, tracking and the receipt', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const help = page.getByRole('button', { name: 'Help and feature tour' });
  const tour = page.getByRole('dialog');
  async function checkFirstStep(title: string) {
    await help.click();
    await expect(tour.getByRole('heading', { name: title })).toBeFocused();
    await expect(tour.locator('[data-tour-spotlight]')).toBeVisible();
    await tour.getByRole('button', { name: 'Close tour' }).click();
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
  await checkFirstStep('Your driver’s approach');
  await pickup.getByRole('button', { name: 'Skip to pickup' }).click();
  await page.getByRole('button', { name: 'Confirm boarding' }).click();
  await expect(page.getByRole('button', { name: 'Skip to drop-off' })).toBeVisible();
  await checkFirstStep('Your destination ETA');
  await page.getByRole('button', { name: 'Skip to drop-off' }).click();
  await expect(page.getByRole('heading', { name: 'Trip completed' })).toBeVisible();
  await checkFirstStep('Trip receipt');
  await page.goto(`${web}/trips`);
  await expect(page.getByRole('heading', { name: 'Your rides' })).toBeVisible();
  await checkFirstStep('Your rides');
});
