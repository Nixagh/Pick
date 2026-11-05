#!/usr/bin/env node
/**
 * Sinh ảnh icon SVG cho từng huy hiệu trong catalogue.
 *
 *   node apps/server/scripts/build-badge-icons.cjs            # viết assets + manifest
 *   node apps/server/scripts/build-badge-icons.cjs --check     # chỉ kiểm tra, không ghi
 *
 * Output:
 * - apps/server/assets/badges/<code>.svg — một file cho một huy hiệu
 * - apps/server/scripts/badge-icons.json — manifest cho seed/migrate và test
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { frames, motifs, fallbackGlyph, familyOf, setTierMark } = require('./badge-art.cjs');
const { catalog } = require('./badge-catalog.cjs');
const { catalog: legacyCatalog } = require('./badge-legacy-catalog.cjs');

const argValue = (name, fallback) => {
  const flag = process.argv.find((arg) => arg.startsWith(`--${name}=`));
  return flag ? flag.slice(`--${name}=`.length) : fallback;
};

const OUT_DIR = path.resolve(argValue('out', path.join(__dirname, '../assets/badges')));
const MANIFEST_PATH = argValue('out')
  ? path.join(OUT_DIR, 'badge-icons.json')
  : path.resolve(__dirname, 'badge-icons.json');
const PUBLIC_PREFIX = '/media/badges/';
const ASSET_VERSION = 1;
const CHECK = process.argv.includes('--check');
/** own = màu riêng từng huy hiệu (khớp với viền chip trong DB); ramp = sáng dần theo bậc; flat = một màu cho cả họ. */
const COLOR_MODE = argValue('color-mode', 'own');
/** Dấu bậc trong họ: stars (mặc định) | contour | both | none. */
const TIER_MARK = argValue('tier-mark', 'stars');
setTierMark(TIER_MARK);

/** Ánh kim của khung theo rarity: hình khung là họ, chất liệu là độ hiếm. */
const METAL = {
  COMMON: ['#dbe4f2', '#8f9eb5'],
  RARE: ['#cfe4fb', '#7ba0cc'],
  EPIC: ['#e5d8fb', '#a184d6'],
  LEGENDARY: ['#f8e6bd', '#c9a35c'],
  MYTHIC: ['#f8d5e2', '#cf7f9e'],
  UNIQUE: ['#f2f5ff', '#b9c4d8'],
};

const PALETTE = {
  CORE: '#121a28',
};

const clamp = (value) => Math.max(0, Math.min(255, Math.round(value)));

const parseHex = (hex) => {
  const normalized = hex.replace('#', '');
  return [
    parseInt(normalized.slice(0, 2), 16),
    parseInt(normalized.slice(2, 4), 16),
    parseInt(normalized.slice(4, 6), 16),
  ];
};

const toHex = (rgb) => `#${rgb.map((channel) => clamp(channel).toString(16).padStart(2, '0')).join('')}`;

const mix = (hex, other, ratio) => {
  const a = parseHex(hex);
  const b = parseHex(other);
  return toHex(a.map((channel, i) => channel + (b[i] - channel) * ratio));
};

const escapeXml = (value) =>
  String(value).replace(/[<>&"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** Bão hoà và độ sáng nhân theo hệ số, dùng cho dốc màu theo bậc. */
const shade = (hex, saturation, lightness) => {
  const [r, g, b] = parseHex(hex).map((channel) => channel / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const delta = max - min;
  const s = delta === 0 ? 0 : delta / (1 - Math.abs(2 * l - 1));
  const hue = Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b) * (180 / Math.PI);
  const targetS = Math.max(0, Math.min(1, s * saturation));
  const targetL = Math.max(0, Math.min(0.94, l * lightness));
  const c = (1 - Math.abs(2 * targetL - 1)) * targetS;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = targetL - c / 2;
  const sector = ((hue % 360) + 360) % 360;
  const [r1, g1, b1] =
    sector < 60 ? [c, x, 0] : sector < 120 ? [x, c, 0] : sector < 180 ? [0, c, x]
      : sector < 240 ? [0, x, c] : sector < 300 ? [x, 0, c] : [c, 0, x];
  return toHex([r1, g1, b1].map((channel) => (channel + m) * 255));
};

/** Dốc màu nội họ: bậc 1 xỉn và tối, bậc cuối là màu gốc của họ. */
const TIER_RAMP = { 1: [0.5, 0.62], 2: [0.7, 0.76], 3: [0.86, 0.88], 4: [1, 1] };

const fileNameFor = (code) => `${code.toLowerCase()}.svg`;

/**
 * Windows checkout với core.autocrlf có thể đổi LF thành CRLF, nên sha tính trên
 * nội dung đã chuẩn hoá để manifest đúng ở mọi máy và mọi lần checkout.
 */
const contentSha = (buffer) =>
  crypto
    .createHash('sha1')
    .update(buffer.toString('utf8').replace(/\r\n/g, '\n'))
    .digest('hex')
    .slice(0, 12);

const render = (definition) => {
  const family = familyOf(definition.code);
  const frameKey = family ? family.frame : definition.rarity;
  const frame = frames[frameKey];
  const motif = motifs[definition.code];
  if (!frame) throw new Error(`Không có khung ${frameKey} cho ${definition.code}`);
  if (!motif) throw new Error(`Không có mô-típ cho ${definition.code}`);

  const [ring, ringDark] = METAL[definition.rarity] || METAL.COMMON;
  const accent = !family || COLOR_MODE === 'own'
    ? definition.color
    : COLOR_MODE === 'ramp'
      ? shade(family.color, ...(TIER_RAMP[family.tier] || [1, 1]))
      : family.color;

  const paints = {
    '{{AC}}': accent,
    '{{ACL}}': mix(accent, '#ffffff', 0.34),
    '{{ACD}}': mix(accent, '#0a0f1a', 0.34),
    '{{RING}}': ring,
    '{{RINGD}}': ringDark,
    '{{CORE}}': PALETTE.CORE,
  };

  const body = `${frame()}${motif()}`;
  const unknown = [...body.matchAll(/\{\{([A-Z]+)\}\}/g)]
    .map((match) => match[1])
    .filter((key) => !paints[`{{${key}}}`]);
  if (unknown.length) throw new Error(`${definition.code}: token màu lạ ${[...new Set(unknown)].join(', ')}`);

  const painted = body.replace(/\{\{[A-Z]+\}\}/g, (token) => paints[token]);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><title>${escapeXml(
    definition.name
  )}</title>${painted}</svg>\n`;
};

const main = () => {
  const definitions = [...legacyCatalog, ...catalog];
  const errors = [];

  const codes = definitions.map((definition) => definition.code);
  const duplicated = codes.filter((code, index) => codes.indexOf(code) !== index);
  if (duplicated.length) errors.push(`Code trùng trong catalogue: ${[...new Set(duplicated)].join(', ')}`);

  const orphanMotifs = Object.keys(motifs).filter((code) => !codes.includes(code));
  if (orphanMotifs.length) errors.push(`Mô-típ không có huy hiệu tương ứng: ${orphanMotifs.join(', ')}`);

  const seenMarkup = new Map();
  const manifest = [];

  for (const definition of codes.map((code) => definitions.find((item) => item.code === code))) {
    if (!definition) continue;
    const svg = render(definition);
    const markup = svg.replace(/<title>.*?<\/title>/, '').replace(/#[0-9a-f]{6}/gi, '');
    if (seenMarkup.has(markup)) {
      errors.push(`Hai huy hiệu trùng hình: ${seenMarkup.get(markup)} và ${definition.code}`);
    } else {
      seenMarkup.set(markup, definition.code);
    }

    const file = fileNameFor(definition.code);
    const assetUrl = `${PUBLIC_PREFIX}${file}`;
    if (definition.iconType !== 'IMAGE' || definition.iconValue !== assetUrl) {
      errors.push(
        `${definition.code}: catalogue trỏ ${definition.iconType} ${definition.iconValue}, lẽ ra IMAGE ${assetUrl}`
      );
    }

    const bytes = Buffer.from(svg, 'utf8');
    const family = familyOf(definition.code);
    manifest.push({
      code: definition.code,
      name: definition.name,
      rarity: definition.rarity,
      color: definition.color,
      frame: family ? family.frame : definition.rarity,
      family: family ? family.key : null,
      tier: family ? family.tier : null,
      file,
      assetUrl,
      version: ASSET_VERSION,
      fallbackGlyph: fallbackGlyph[definition.code] || 'medal',
      bytes: bytes.length,
      sha: contentSha(bytes),
    });
  }

  if (errors.length) {
    console.error('[badges] Không đạt:');
    for (const error of errors) console.error(`- ${error}`);
    process.exitCode = 1;
    return;
  }

  if (CHECK) {
    for (const entry of manifest) {
      const target = path.join(OUT_DIR, entry.file);
      if (!fs.existsSync(target)) {
        console.error(`[badges] Thiếu file ${entry.file} — chạy npm run badges:assets.`);
        process.exitCode = 1;
        return;
      }
      const current = fs.readFileSync(target);
      if (contentSha(current) !== entry.sha) {
        console.error(`[badges] ${entry.file} lệch so với badge-art.cjs — chạy lại npm run badges:assets.`);
        process.exitCode = 1;
        return;
      }
    }
    console.log(`[badges] ${manifest.length} icon khớp manifest.`);
    return;
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const entry of manifest) {
    const definition = definitions.find((item) => item.code === entry.code);
    fs.writeFileSync(path.join(OUT_DIR, entry.file), render(definition), 'utf8');
  }
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  const totalKb = (manifest.reduce((sum, entry) => sum + entry.bytes, 0) / 1024).toFixed(1);
  const byRarity = manifest.reduce((acc, entry) => {
    acc[entry.rarity] = (acc[entry.rarity] || 0) + 1;
    return acc;
  }, {});
  console.log(`[badges] Đã sinh ${manifest.length} icon (${totalKb} KB) vào ${OUT_DIR}`);
  console.log(`[badges] Manifest: ${MANIFEST_PATH}`);
  console.log('[badges] Theo rarity:', byRarity);
};

main();
