import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api/client';

vi.mock('@/lib/rider-id', () => ({ bookingRiderId: async () => 'test-rider' }));
vi.mock('@/lib/recent-rides', () => ({ readRecentRides: () => ['journey_123456789abc'] }));

afterEach(() => vi.unstubAllGlobals());

describe('Versioned journey actions', () => {
  it('uses the same rider header for journey reads, actions and scenario runs', async () => {
    vi.stubGlobal('window', {});
    const fetch = vi.fn<(url: string, options: RequestInit) => Promise<Response>>(async () => Response.json({}));
    vi.stubGlobal('fetch', fetch);
    await api.scenarioRun('S15');
    await api.journey('journey-1');
    await api.events('journey-1', 3, '"cursor"');
    await api.tick('journey-1');
    await api.setPlaybackSpeed('journey-1', 20);
    await api.driverMessage('journey-1', 'Running late');
    await api.locations();
    const headers = fetch.mock.calls.map(([, options]) => new Headers(options.headers));
    expect(headers.slice(0, 6).map(header => header.get('X-Ride-Rider'))).toEqual(Array(6).fill('test-rider'));
    expect(headers[0].get('X-Ride-Recent')).toBe('journey_123456789abc');
    expect(headers[2].get('If-None-Match')).toBe('"cursor"');
    expect(headers[6].has('X-Ride-Rider')).toBe(false);
  });

  it('sends the observed journey version and a distinct idempotency key for each action', async () => {
    const fetch = vi.fn<(url: string, options: RequestInit) => Promise<Response>>(async () => Response.json({}));
    vi.stubGlobal('fetch', fetch);
    await api.approve('journey-1', true, 12);
    await api.cancel('journey-1', 13);
    await api.confirmPickup('journey-1', 14);

    const requests = fetch.mock.calls.map(([url, options]) => ({
      endpoint: new URL(url).pathname,
      method: options.method,
      body: JSON.parse(String(options.body)),
    }));
    expect(requests.map(({ endpoint, method, body }) => [endpoint, method, body.expected_version])).toEqual([
      ['/api/v1/journeys/journey-1/rescue/approve', 'POST', 12],
      ['/api/v1/journeys/journey-1/cancel', 'POST', 13],
      ['/api/v1/journeys/journey-1/pickup/confirm', 'POST', 14],
    ]);
    expect(requests[0].body.approved).toBe(true);
    expect(requests.every(({ body }) => typeof body.idempotency_key === 'string' && body.idempotency_key.length > 0)).toBe(true);
    expect(new Set(requests.map(({ body }) => body.idempotency_key)).size).toBe(3);
  });

  it('surfaces a stale approval without silently submitting it again', async () => {
    const fetch = vi.fn(async () => Response.json({
      error: { code: 'STALE_JOURNEY_VERSION', message: 'Refresh journey state before acting.' },
    }, { status: 409 }));
    vi.stubGlobal('fetch', fetch);
    await expect(api.approve('journey-1', true, 12)).rejects.toMatchObject({ code: 'STALE_JOURNEY_VERSION' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    () => api.setPlaybackSpeed('journey-1', 20),
    () => api.pause('journey-1'),
    () => api.practice('journey-1', 'ride-1', 'pickup'),
    () => api.approve('journey-1', true, 12),
  ])('gives a clear message when an action belongs to another session', async (action) => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({
      error: { code: 'JOURNEY_NOT_OWNED', message: 'Server owner check failed.' },
    }, { status: 403 })));
    await expect(action()).rejects.toMatchObject({
      code: 'JOURNEY_NOT_OWNED',
      status: 403,
      message: 'This ride belongs to another session. Book a new ride to try the demo.',
    });
  });

  it('sends POST /api/v1/journeys/.../pause with X-Ride-Rider', async () => {
    vi.stubGlobal('window', {});
    const fetch = vi.fn<(url: string, options: RequestInit) => Promise<Response>>(
      async () => Response.json({ playing: false, speed: 20 }),
    );
    vi.stubGlobal('fetch', fetch);

    const result = await api.pause('journey-1');

    expect(result).toEqual({ playing: false, speed: 20 });
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, options] = fetch.mock.calls[0];
    expect(new URL(url).pathname).toBe('/api/v1/journeys/journey-1/pause');
    expect(options.method).toBe('POST');
    expect(new Headers(options.headers).get('X-Ride-Rider')).toBe('test-rider');
  });
});
