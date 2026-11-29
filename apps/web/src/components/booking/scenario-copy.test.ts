import { expect, it } from 'vitest';
import { friendlyScenario } from './scenario-copy';

it.each([
  ['S03', 'Driver gets stuck'],
  ['S13', "Driver texts 'please cancel'"],
  ['S15', 'No backup available'],
  ['S17', 'Network glitch: booking result unknown'],
])('uses friendly picker copy for %s', (id, title) => {
  const option = friendlyScenario({ id, title: 'Backend title', one_line_description: 'Backend description' });
  expect(option).toMatchObject({ id, title });
  expect(option.one_line_description).not.toBe('Backend description');
});

it('keeps the backend title and description for unfamiliar scenarios', () => {
  const option = { id: 'S99', title: 'Backend title', one_line_description: 'Backend description' };
  expect(friendlyScenario(option)).toEqual(option);
});
