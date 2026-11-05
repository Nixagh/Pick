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
const { frames, motifs, fallbackGlyph } = require('./badge-art.cjs');
const { catalog } = require('./badge-catalog.cjs');
const { catalog: legacyCatalog } = require('./badge-legacy-catalog.cjs');

const OUT_DIR = path.resolve(__dirname, '../assets/badges');
const MANIFEST_PATH = path.resolve(__dirname, 'badge-icons.json');
const PUBLIC_PREFIX = '/media/badges/';
const ASSET_VERSION = 1;
const CHECK = process.argv.includes('--check');

const PALETTE = {
  RING: '#dbe4f2',
  RINGD: '#8f9eb5',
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

const fileNameFor = (code) => `${code.toLowerCase()}.svg`;

const render = (definition) => {
  const frame = frames[definition.rarity];
  const motif = motifs[definition.code];
  if (!frame) throw new Error(`Không có khung cho rarity ${definition.rarity} (${definition.code})`);
  if (!motif) throw new Error(`Không có mô-típ cho ${definition.code}`);

  const paints = {
    '{{AC}}': definition.color,
    '{{ACL}}': mix(definition.color, '#ffffff', 0.34),
    '{{ACD}}': mix(definition.color, '#0a0f1a', 0.34),
    '{{RING}}': PALETTE.RING,
    '{{RINGD}}': PALETTE.RINGD,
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
    manifest.push({
      code: definition.code,
      name: definition.name,
      rarity: definition.rarity,
      color: definition.color,
      file,
      assetUrl,
      version: ASSET_VERSION,
      fallbackGlyph: fallbackGlyph[definition.code] || 'medal',
      bytes: bytes.length,
      sha: crypto.createHash('sha1').update(bytes).digest('hex').slice(0, 12),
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
      if (crypto.createHash('sha1').update(current).digest('hex').slice(0, 12) !== entry.sha) {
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
