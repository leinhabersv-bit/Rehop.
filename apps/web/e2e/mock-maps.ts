import { test as base } from '@playwright/test';

export { expect } from '@playwright/test';

export const test = base.extend({
  context: async ({ context }, run) => {
    // Page-specific mocks can override this fixture for tests that check route data.
    await context.route('**/api/maps', async (route) => {
      const { q, from, to, source } = route.request().postDataJSON();
      if (source === 'google-map') throw new Error('Mock Google Routes explicitly in tests that use Google traffic.');
      await route.fulfill({ json: q ? { places: [] } : {
        coordinates: [from.split(',').map(Number), to.split(',').map(Number)],
        distanceMeters: 19200,
        durationSeconds: 1200,
        calculatedAt: '2026-11-23T13:30:00.000Z',
      } });
    });
    await context.route('https://tile.openstreetmap.org/**', (route) => route.abort());
    await context.route(/^https:\/\/(?:maps\.googleapis\.com|routes\.googleapis\.com|maps\.gstatic\.com)\//, (route) => route.abort());
    await run(context);
  },
});
