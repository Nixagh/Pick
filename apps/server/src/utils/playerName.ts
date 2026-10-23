export const normalizePlayerName = (name?: string | null): string =>
  (name || '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

export const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
