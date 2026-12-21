import { describe, expect, test } from 'vitest';
import { category, destination, exclusion, wildcard } from '../src/main/analysis';
import { commands, options, rule, type Options } from '../src/shared/contracts';

describe('classification and rules', () => {
  test.each([
    ['report.final.PDF', 'Documents'], ['photo.JPEG', 'Images'], ['film.mp4', 'Videos'],
    ['tune.wav', 'Audio'], ['archive.tar.GZ', 'Archives'], ['setup.msi', 'Installers'],
    ['budget.pdf.backup', 'Other'], ['LICENSE', 'Other'], ['資料.txt', 'Documents'],
  ])('classifies %s as %s', (name, expected) => expect(category(name)).toBe(expected));

  const now = Date.UTC(2026, 0, 1);
  const ticks = BigInt(now) * 10000n + 116444736000000000n;
  const day = 864000000000n;
  const settings: Options = {
    theme: 'system', exclusions: ['private*'],
    rules: [
      { name: 'Old', enabled: true, destination: 'Old', condition: { kind: 'age', value: 2 } },
      { name: 'Large', enabled: true, destination: 'Large', condition: { kind: 'size', value: '5' } },
      { name: 'Empty', enabled: false, destination: 'Empty', condition: { kind: 'size', value: '0' } },
    ],
  };

  test('uses inclusive age and size boundaries and ignores future dates', () => {
    expect(destination('x.txt', '5', String(ticks - 2n * day), now, settings)?.folder).toBe('Old');
    expect(destination('x.txt', '5', String(ticks - 2n * day + 1n), now, settings)?.folder).toBe('Large');
    expect(destination('x.txt', '4', String(ticks - day), now, settings)?.folder).toBe('Documents');
    expect(destination('x.txt', '0', String(ticks + 1n), now, settings)?.folder).toBe('Documents');
  });
  test('honors priority, disabled rules, literals and Unicode names', () => {
    expect(destination('x.txt', '5', String(ticks - 2n * day), now, { ...settings, rules: [...settings.rules].reverse() })?.folder).toBe('Large');
    expect(wildcard('資料?.txt', '資料1.TXT')).toBe(true);
    expect(wildcard('note[1].txt', 'note1.txt')).toBe(false);
    expect(exclusion('PRIVATE-note.txt', settings)).toBe('Excluded by settings');
    expect(exclusion('active.PART', settings)).toBe('Temporary or in-progress file');
    expect(destination('archive.unknown', '1000', '0', now, settings)).toBeUndefined();
  });
  test('rejects invalid paths, destination names, patterns, limits and malformed selections', () => {
    for (const name of ['../outside', 'NUL', 'LPT1', 'ends ', 'folder/sub']) {
      expect(rule.safeParse({ ...settings.rules[0], destination: name }).success).toBe(false);
    }
    for (const pattern of ['nested/*.txt', 'name:stream', '', 'a'.repeat(129)]) {
      expect(options.safeParse({ ...settings, exclusions: [pattern] }).success).toBe(false);
    }
    expect(commands.startScan.safeParse(['synthetic-path']).success).toBe(false);
    expect(commands.review.safeParse(['invalid', []]).success).toBe(false);
    expect(commands.review.safeParse(['5d3c7dcc-dc34-4263-915e-c4db08c45264', []]).success).toBe(false);
    expect(rule.safeParse({ ...settings.rules[1], condition: { kind: 'size', value: '9223372036854775808' } }).success).toBe(false);
  });
  test('returns a validation error for non-numeric size input', () => {
    expect(rule.safeParse({ ...settings.rules[1], condition: { kind: 'size', value: 'five' } }).success).toBe(false);
  });
  test('settings IPC accepts only canonical unsigned decimals in the signed 64-bit range', () => {
    function parseSize(value: string) {
      const sizeRule = { ...settings.rules[1], condition: { kind: 'size', value } };
      return commands.saveSettings.safeParse([0, { ...settings, rules: [sizeRule] }]);
    }
    for (const invalid of ['', ' ', 'five', '-1', '+2', '01', '1.5', '0x10', '1e4', '9223372036854775808']) {
      expect(parseSize(invalid).success, invalid).toBe(false);
    }
    for (const valid of ['0', '1', '9007199254740993', '9223372036854775807']) {
      expect(parseSize(valid).success, valid).toBe(true);
    }
  });
});
