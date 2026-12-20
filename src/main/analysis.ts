import { categories, type Category, type Options } from '../shared/contracts';

export function extension(name: string) {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}
export function category(name: string): Category {
  const ext = extension(name);
  return (Object.keys(categories) as Category[]).find(key => key !== 'Other' && categories[key].split(' ').includes(ext)) ?? 'Other';
}
export function wildcard(pattern: string, value: string) {
  const source = [...value.toUpperCase()];
  let matched = [true, ...source.map(() => false)];
  for (const char of pattern.toUpperCase()) {
    const next = [char === '*' && matched[0]];
    for (let i = 1; i <= source.length; i++) {
      next[i] = char === '*' ? next[i - 1] || matched[i] : matched[i - 1] && (char === '?' || char === source[i - 1]);
    }
    matched = next;
  }
  return matched[source.length];
}
export function exclusion(name: string, settings: Options) {
  if (name.startsWith('.')) return 'Hidden file';
  if (/\.(crdownload|part|partial|tmp|download)$/i.test(name) || name.startsWith('~$')) return 'Temporary or in-progress file';
  if (settings.exclusions.some(p => wildcard(p, name))) return 'Excluded by settings';
  return undefined;
}
export function destination(name: string, bytes: string, modified: string, now: number, settings: Options) {
  const fallback = category(name);
  if (fallback === 'Other') return undefined;
  const match = settings.rules.find(({ enabled, condition }) => {
    if (!enabled) return false;
    switch (condition.kind) {
      case 'extension': return extension(name) === condition.value.replace(/^\./, '').toLowerCase();
      case 'pattern': return wildcard(condition.value, name);
      case 'size': return BigInt(bytes) >= BigInt(condition.value);
      case 'age': return BigInt(now) * 10000n + 116444736000000000n - BigInt(modified) >= BigInt(condition.value) * 864000000000n;
    }
  });
  return match ? { folder: match.destination, reason: match.name } : { folder: fallback, reason: fallback + ' category' };
}
