import type { Event, Journey, Location, RecoveryPolicy, Scenario } from '@/types';
import { readRecentRides } from '@/lib/recent-rides';
import { bookingRiderId } from '@/lib/rider-id';

export const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000';

export class ApiError extends Error {
  constructor(public code: string, message: string, public status?: number) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request(path: string, options?: RequestInit): Promise<Response> {
  const signal = options?.signal ?? AbortSignal.timeout(12_000);
  const headers = new Headers(options?.headers);
  headers.set('Content-Type', 'application/json');
  const riderScoped = /^\/api\/v1\/(?:journeys(?:[/?]|$)|scenarios\/[^/]+\/run(?:\?|$))/.test(path);
  if (riderScoped && typeof window !== 'undefined') {
    try {
      headers.set('X-Ride-Rider', await bookingRiderId());
      if (path.endsWith('/book') || path.endsWith('/run')) {
        headers.set('X-Ride-Recent', readRecentRides().filter(id => /^journey_[a-f0-9]{12}$/.test(id)).join(','));
      }
    } catch {
      throw new ApiError('RIDER_STORAGE_UNAVAILABLE', 'Allow browser storage to use ride tracking and booking.', 400);
    }
  }
  try {
    return await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
      cache: 'no-store',
      signal,
    });
  } catch (err) {
    if (signal.aborted) throw new ApiError('TIMEOUT', 'The request timed out.');
    throw new ApiError('NETWORK_ERROR', err instanceof Error ? err.message : 'Network request failed');
  }
}

async function parseJson<T>(response: Response): Promise<T> {
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    if (!response.ok) {
      throw new ApiError(`HTTP_${response.status}`, `HTTP ${response.status}: ${response.statusText}`, response.status);
    }
    throw new ApiError('PARSE_ERROR', 'Failed to parse JSON response');
  }

  if (!response.ok) {
    const err = data as { error?: { code?: string; message?: string }; detail?: string | { msg?: string }[] };
    const code = err?.error?.code || `HTTP_${response.status}`;
    if (code === 'JOURNEY_NOT_OWNED') {
      throw new ApiError(code, 'This ride belongs to another session. Book a new ride to try the demo.', response.status);
    }
    if (response.status === 409 && code === 'PLAYBACK_CATCHING_UP') {
      throw new ApiError(code, 'Ride playback is catching up. Please wait a moment and try again.', response.status);
    }
    const message =
      err?.error?.message ||
      (typeof err?.detail === 'string'
        ? err.detail
        : Array.isArray(err?.detail)
        ? err.detail.map((d) => d.msg).join(', ')
        : `HTTP ${response.status}`);
    throw new ApiError(code, message, response.status);
  }
  return data as T;
}

async function json<T>(path: string, options?: RequestInit): Promise<T> {
  const signal = options?.signal ?? AbortSignal.timeout(12_000);
  try {
    return await parseJson<T>(await request(path, { ...options, signal }));
  } catch (error) {
    if (signal.aborted) throw new ApiError('TIMEOUT', 'The request timed out.');
    throw error;
  }
}

const post = <T>(path: string, body: unknown) =>
  json<T>(path, { method: 'POST', body: JSON.stringify(body) });

export type DemoScenario = { id: string; title: string; one_line_description: string };
export type PracticeAction = 'pickup' | 'dropoff' | 'stall' | 'driver_cancel';

export const api = {
  locations: () => json<{ locations: Location[]; is_simulated?: boolean }>('/api/v1/locations'),
  demoScenarios: () => json<DemoScenario[]>('/api/v1/demo/scenarios'),
  scenarios: () => json<{ scenarios: Scenario[] }>('/api/v1/scenarios'),
  scenarioRun: (id: string) => post<Journey>(`/api/v1/scenarios/${id}/run`, {}),
  createJourney: (pickup: Location, dropoff: Location, policy: RecoveryPolicy, needBy: string, scenario = 'S01') =>
    post<Journey>(scenario === 'S01' ? '/api/v1/journeys' : `/api/v1/journeys?scenario=${encodeURIComponent(scenario)}`, { pickup, dropoff, policy, need_by: needBy }),
  parseIntent: (text: string) =>
    post<{
      pickup: string | null;
      dropoff: string | null;
      need_in_minutes: number | null;
      max_fare_inr?: number | null;
      source: string;
      requires_confirmation: boolean;
    }>('/api/v1/intent/parse', { text }),
  driverMessage: (id: string, text: string) =>
    post<Journey>(`/api/v1/journeys/${id}/driver-message`, { text, idempotency_key: crypto.randomUUID() }),
  journey: (id: string): Promise<Journey> => json<Journey>(`/api/v1/journeys/${id}`),
  events: async (id: string, sinceSeq: number, etag?: string) => {
    const response = await request(`/api/v1/journeys/${encodeURIComponent(id)}/events?since_seq=${sinceSeq}`, {
      headers: etag ? { 'If-None-Match': etag } : undefined,
    });
    const validator = response.headers.get('ETag') ?? undefined;
    if (response.status === 304) return { etag: validator ?? etag, page: null };
    const page = await parseJson<{ events: Event[]; last_event_seq: number }>(response);
    return { etag: validator, page };
  },
  book: async (id: string, quoteId: string, expectedVersion?: number, key = crypto.randomUUID()): Promise<Journey> => {
    const payload: { quote_id: string; idempotency_key: string; expected_version?: number } = {
      quote_id: quoteId,
      idempotency_key: key,
    };
    if (typeof expectedVersion === 'number') {
      payload.expected_version = expectedVersion;
    }
    return post<Journey>(`/api/v1/journeys/${id}/book`, payload);
  },
  tick: (id: string, steps = 6) => post<Journey>(`/api/v1/journeys/${id}/tick`, { steps }),
  setPlaybackSpeed: (id: string, speed: 1 | 20) =>
    post<{ playing: boolean; speed: 1 | 20 }>(`/api/v1/journeys/${encodeURIComponent(id)}/play`, { speed }),
  pause: (id: string) => post<{ playing: boolean; speed: 1 | 20 }>(`/api/v1/journeys/${encodeURIComponent(id)}/pause`, {}),
  practice: (id: string, rideId: string, action: PracticeAction) =>
    post<Journey>(`/api/v1/journeys/${encodeURIComponent(id)}/practice`, {
      action,
      ride_id: rideId,
      idempotency_key: crypto.randomUUID(),
    }),
  approve: (id: string, approved: boolean, version: number) =>
    post<Journey>(`/api/v1/journeys/${id}/rescue/approve`, {
      approved,
      expected_version: version,
      idempotency_key: crypto.randomUUID(),
    }),
  cancel: (id: string, expectedVersion?: number) =>
    post<Journey>(`/api/v1/journeys/${id}/cancel`, {
      idempotency_key: crypto.randomUUID(),
      expected_version: expectedVersion,
    }),
  confirmPickup: (id: string, expectedVersion?: number) =>
    post<Journey>(`/api/v1/journeys/${id}/pickup/confirm`, {
      idempotency_key: crypto.randomUUID(),
      expected_version: expectedVersion,
    }),
};
