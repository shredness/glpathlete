import { expect, it } from 'vitest';
import { movePart, readParts, writeParts } from '../../src/core/layout';

it('an order is read back as written, and rubbish or a missing part never loses one', () => {
  const p = movePart(readParts(null), 'doses', -1);
  expect(writeParts(p)).toBe('doses,chart,training,checkin');
  expect(readParts('-checkin,doses,nonsense,doses').map((x) => `${x.id}${x.on ? '' : ' off'}`)).toEqual(['checkin off', 'doses', 'chart', 'training']);
  expect(readParts('-chart')[0]).toEqual({ id: 'chart', on: true });
  expect(writeParts(readParts(''))).toBeNull();
  expect(movePart(readParts(null), 'chart', -1)).toEqual(readParts(null));
});
