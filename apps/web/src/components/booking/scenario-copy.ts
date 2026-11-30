import type { DemoScenario } from '@/lib/api/client';

const scenarioCopy: Record<string, Omit<DemoScenario, 'id'>> = {
  S03: {
    title: 'Driver gets stuck',
    one_line_description: 'Your driver stops moving. Review a backup and decide whether to switch.',
  },
  S04: {
    title: 'Driver cancels',
    one_line_description: 'Watch Ride & Seek automatically book an eligible replacement and track the new driver.',
  },
  S13: {
    title: "Driver texts 'please cancel'",
    one_line_description: 'A driver message raises a concern. Ride & Seek checks the pickup and asks before switching.',
  },
  S15: {
    title: 'No backup available',
    one_line_description: 'The original ride is cancelled, but replacement attempts fail. See the final ride status.',
  },
  S17: {
    title: 'Network glitch: booking result unknown',
    one_line_description: 'The original ride’s cancellation is unclear. Ride & Seek verifies it before booking a replacement.',
  },
};

export function friendlyScenario(scenario: DemoScenario): DemoScenario {
  return Object.hasOwn(scenarioCopy, scenario.id) ? { ...scenario, ...scenarioCopy[scenario.id] } : scenario;
}
