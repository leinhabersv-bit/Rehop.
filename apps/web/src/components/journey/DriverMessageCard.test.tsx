import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import type { Event } from '@/types';
import { DriverMessageCard } from './DriverMessageCard';
import { pickupActivity } from './pickup-activity';

function event(seq: number, type: string, payload: Event['payload']): Event {
  return {
    seq, type, payload, event_id: String(seq), journey_id: 'journey', ride_id: 'ride',
    timestamp: new Date(Date.UTC(2026, 10, 23, 8, 30, seq * 5)).toISOString(),
  };
}

it.each([
  { source: 'llm', model: 'test-model', reader: 'Read by AI (test-model)' },
  { source: 'rule_fallback', model: null, reader: 'Read by keyword rules' },
])('quotes the driver and credits $source in Pickup protection', ({ source, model, reader }) => {
  const { driverMessage, timeline } = pickupActivity([
    event(1, 'RIDE_CONFIRMED', {}),
    event(2, 'DRIVER_MESSAGE_CLASSIFIED', {
      message: 'Please cancel the ride',
      signal: { label: 'REQUEST_RIDER_CANCEL', source, model },
    }),
    event(3, 'RISK_SIGNAL_ADDED', { signal: 'driver_requests_rider_cancellation' }),
  ]);
  expect(driverMessage).toBeDefined();
  const html = renderToStaticMarkup(<DriverMessageCard message={driverMessage!} />);
  for (const text of [
    'Driver message', '“Please cancel the ride”', 'Driver wants you to cancel', reader,
    'Advisory only — RIDE & SEEK decides with telemetry and your limits.',
  ]) expect(html.replaceAll('&amp;', '&')).toContain(text);
  expect(timeline.slice(1)).toEqual([{ seq: 2, elapsed: '+0:05', label: 'Driver wants you to cancel' }]);
});

it.each([
  ['TRAFFIC_DELAY', 'Driver is delayed'],
  ['ARRIVING', "Driver says they're arriving"],
  ['OTHER', 'Message noted'],
  ['UNKNOWN', 'Message noted'],
])('uses rider-friendly wording for %s', (label, expected) => {
  const { driverMessage } = pickupActivity([
    event(1, 'DRIVER_MESSAGE_CLASSIFIED', { message: 'Quick update', signal: { label } }),
  ]);
  expect(driverMessage?.label).toBe(expected);
});
