import { expect, test } from 'vitest';
import { category, destination, exclusion, wildcard } from '../src/main/analysis';
import { demoOptions } from '../src/main/demo';
import { commands, options } from '../src/shared/contracts';

test('classifies supported files and leaves unknown extensions metadata-only', () => {
  expect(category('report.Final.PDF')).toBe('Documents');
  expect(category('unknown')).toBe('Other');
  expect(destination('unknown', '9', '0', 0, demoOptions)).toBeUndefined();
});
test('demo precedence and exclusions match the manifest', () => {
  expect(destination('notes.txt', '5', '0', 0, demoOptions)?.folder).toBe('Work');
  expect(exclusion('PRIVATE.txt', demoOptions)).toBe('Excluded by settings');
  expect(exclusion('partial.crdownload', demoOptions)).toBe('Temporary or in-progress file');
  expect(wildcard('Notes?.*', 'notes1.TXT')).toBe(true);
  expect(wildcard('Notes?.*', 'notes.TXT')).toBe(false);
});
test('validates IPC selections and rule destination names', () => {
  expect(commands.review.safeParse(['bad', []]).success).toBe(false);
  expect(options.safeParse({ ...demoOptions, rules: [{ ...demoOptions.rules[0], destination: 'NUL' }] }).success).toBe(false);
  expect(options.safeParse({ ...demoOptions, rules: [{ ...demoOptions.rules[0], destination: '../outside' }] }).success).toBe(false);
});
