/**
 * Hợp đồng dữ liệu và trình phân tích markdown cho tab "Cập nhật".
 * Nội dung nằm trong các tệp tĩnh `apps/web/public/changelog/*.md` nên client chỉ fetch,
 * không có API riêng; đặt parser ở shared để lập trình viên chạy được unit test thật
 * (repo này không có test runner cho frontend).
 */

export interface ChangelogEntryMeta {
  /** Slug ổn định, dùng làm anchor và khoá React. */
  id: string;
  /** Tiêu đề mốc phát hành, hiển thị trên thẻ. */
  title: string;
  /** Ngày ISO `yyyy-MM-dd`; sai định dạng thì hiển thị nguyên văn. */
  date: string;
  /** Tệp markdown tương đối với `/changelog/`, ví dụ `2026-12.md`. */
  file: string;
  /** Một dòng tóm tắt cho thẻ đang gập; thiếu thì suy từ số gạch đầu dòng. */
  summary?: string;
  /** Phiên bản phát hành `v<major>.<minor>.<patch>`, dùng cho route `/changelog/<version>`. */
  version?: string;
}

export interface ChangelogIndex {
  entries: ChangelogEntryMeta[];
}

export interface AppVersion {
  major: number;
  minor: number;
  patch: number;
}

const APP_VERSION_PATTERN = /^v?(\d+)\.(\d+)\.(\d+)$/;

/** Đọc `v1.4.0`/`1.4.0` thành số; chuỗi lạ trả `null` để không làm đảo thứ tự danh sách. */
export const parseAppVersion = (value?: string | null): AppVersion | null => {
  const match = APP_VERSION_PATTERN.exec((value ?? '').trim());
  if (!match) return null;
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
};

/** So sánh hai version theo semver; thiếu hoặc sai định dạng coi như bằng nhau để dựa vào ngày. */
export const compareAppVersions = (a?: string | null, b?: string | null): number => {
  const left = parseAppVersion(a);
  const right = parseAppVersion(b);
  if (!left || !right) return 0;
  return left.major - right.major || left.minor - right.minor || left.patch - right.patch;
};

/** `1.4.0` → `v1.4.0`; chuỗi khác để nguyên vì admin có thể gõ nhãn tự do. */
export const formatAppVersion = (value?: string | null): string => {
  const raw = (value ?? '').trim();
  return parseAppVersion(raw) ? (raw.startsWith('v') ? raw : `v${raw}`) : raw;
};

/** Một đoạn chữ nhỏ, đã tách `**đậm**` và `code`. */
export interface ChangelogSegment {
  text: string;
  bold?: boolean;
  code?: boolean;
}

/**
 * Nhãn phân loại theo trục "đọc để làm gì": `func` là hành vi, `ui` là hình thức.
 * Tách khỏi loại mốc (Mới / Cải tiến / Sửa lỗi) vì một bản thường có cả hai.
 */
export type ChangelogTrack = 'func' | 'ui';

export const CHANGELOG_TRACK_LABELS: Record<ChangelogTrack, string> = {
  func: 'Chức năng',
  ui: 'Giao diện',
};

export type ChangelogBlock =
  | { kind: 'group'; title: string; track: ChangelogTrack }
  | { kind: 'bullets'; items: ChangelogSegment[][] }
  | { kind: 'steps'; items: ChangelogSegment[][] }
  | { kind: 'note'; segments: ChangelogSegment[] }
  | { kind: 'text'; segments: ChangelogSegment[] };

const INLINE_PATTERN = /(\*\*[^*]+\*\*|`[^`]+`)/;

/** Tách chữ đậm và code ngay trong một dòng; không có HTML nên không cần escape. */
export const parseChangelogInline = (line: string): ChangelogSegment[] =>
  line
    .split(INLINE_PATTERN)
    .filter((part) => part !== '')
    .map((part) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return { text: part.slice(2, -2), bold: true };
      }
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
        return { text: part.slice(1, -1), code: true };
      }
      return { text: part };
    });

/** `2026-12-10` → `10/12/2026`; chuỗi lạ hoặc ngày tháng vô lý giữ nguyên để không hiện `NaN`. */
export const formatChangelogDate = (iso: string): string => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return iso.trim();
  const [, year, month, day] = match;
  const monthNum = Number(month);
  const dayNum = Number(day);
  if (monthNum < 1 || monthNum > 12 || dayNum < 1 || dayNum > 31) return iso.trim();
  return `${day}/${month}/${year}`;
};

/**
 * Mốc mới nhất lên trước: version bán được thì semver quyết định, còn lại theo `date`;
 * ngày bằng nhau thì id quyết định để thứ tự ổn định.
 */
export const sortChangelogEntries = (entries: readonly ChangelogEntryMeta[]): ChangelogEntryMeta[] =>
  [...entries].sort((a, b) => {
    const byVersion = compareAppVersions(a.version, b.version);
    if (byVersion !== 0) return -byVersion;
    return a.date === b.date ? a.id.localeCompare(b.id) : b.date.localeCompare(a.date);
  });

const isBullet = (line: string): boolean => /^[-*]\s+/.test(line);
const isStep = (line: string): boolean => /^\d+[.)]\s+/.test(line);

const TRACK_PREFIX = /^(giao diện|chức năng)\s*(?:[·•:—–-]\s*(.*))?$/i;

/**
 * Tiêu đề nhóm có thể mở đầu bằng nhãn trục: `## Giao diện · Mới`. Không có nhãn thì coi là
 * `func` vì phần lớn điểm cập nhật là hành vi, nhờ vậy thẻ cũ chưa gắn nhãn vẫn hiển thị đúng.
 */
export const readChangelogGroup = (raw: string): { title: string; track: ChangelogTrack } => {
  const match = TRACK_PREFIX.exec(raw.trim());
  if (!match) return { title: raw.trim(), track: 'func' };
  const track: ChangelogTrack = match[1].toLowerCase() === 'giao diện' ? 'ui' : 'func';
  return { title: match[2]?.trim() || CHANGELOG_TRACK_LABELS[track], track };
};

/**
 * Đọc markdown theo dòng, gộp gạch đầu dòng liên tiếp thành một khối.
 * Hỗ trợ đúng tập ký hiệu các tệp changelog dùng: `## [nhãn trục ·] nhóm`, `- gạch`, `1. bước`, `> ghi chú`.
 */
export const parseChangelogMarkdown = (md: string): ChangelogBlock[] => {
  const blocks: ChangelogBlock[] = [];
  const bullets: ChangelogSegment[][] = [];
  const steps: ChangelogSegment[][] = [];

  const flush = (): void => {
    if (bullets.length) blocks.push({ kind: 'bullets', items: bullets.splice(0, bullets.length) });
    if (steps.length) blocks.push({ kind: 'steps', items: steps.splice(0, steps.length) });
  };

  for (const rawLine of md.replace(/\r\n?/g, '\n').split('\n')) {
    const line = rawLine.trim();
    if (!line) {
      flush();
      continue;
    }
    if (isBullet(line)) {
      if (steps.length) blocks.push({ kind: 'steps', items: steps.splice(0, steps.length) });
      bullets.push(parseChangelogInline(line.replace(/^[-*]\s+/, '')));
      continue;
    }
    if (isStep(line)) {
      if (bullets.length) blocks.push({ kind: 'bullets', items: bullets.splice(0, bullets.length) });
      steps.push(parseChangelogInline(line.replace(/^\d+[.)]\s+/, '')));
      continue;
    }
    flush();
    if (line.startsWith('### ')) {
      blocks.push({ kind: 'group', ...readChangelogGroup(line.slice(4)) });
    } else if (line.startsWith('## ')) {
      blocks.push({ kind: 'group', ...readChangelogGroup(line.slice(3)) });
    } else if (line.startsWith('# ')) {
      continue;
    } else if (line.startsWith('>')) {
      blocks.push({ kind: 'note', segments: parseChangelogInline(line.replace(/^>\s?/, '')) });
    } else {
      blocks.push({ kind: 'text', segments: parseChangelogInline(line) });
    }
  }
  flush();
  return blocks;
};

/** Số gạch đầu dòng + bước, dùng làm nhãn đếm khi thẻ đang gập. */
export const countChangelogPoints = (blocks: readonly ChangelogBlock[]): number =>
  blocks.reduce((sum, block) => sum + (block.kind === 'bullets' || block.kind === 'steps' ? block.items.length : 0), 0);
