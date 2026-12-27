import { expect, it } from 'vitest';
import { conInput } from '../src/validate';

it('Con-Beginn und Ende müssen in der lokalen Zeitzone existieren', () => {
  const c = { name: 'Zeit', slug: 'zeit', firstDay: '2027-03-28', lastDay: '2027-03-28', startTime: '01:30', endTime: '03:30' };
  expect(conInput(c)).toMatchObject(c);
  expect(() => conInput({ ...c, startTime: '02:30' })).toThrow(/Zeitumstellung/);
  expect(() => conInput({ ...c, endTime: '02:30' })).toThrow(/Zeitumstellung/);
  expect(conInput({ ...c, startTime: '02:30' }, 'UTC').startTime).toBe('02:30');
});
