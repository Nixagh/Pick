#!/usr/bin/env node
/**
 * Chuyển ảnh ngoại trang từ tmp/downloads sang WebP nhỏ và sinh manifest catalogue.
 * Chạy: node apps/server/scripts/prepare-cosmetics.cjs
 */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const ROOT = path.resolve(__dirname, '../../..');
const SOURCE = path.join(ROOT, 'tmp/downloads');
const OUT_ROOT = path.join(ROOT, 'apps/server/assets/cosmetics');
const MANIFEST_PATH = path.join(__dirname, 'cosmetics-assets.json');

const CATEGORY_DIRS = {
  FRAME: { source: 'avatar_outline', out: 'frames', prefix: 'FRAME', filePrefix: 'frame' },
  ACCESSORY: { source: 'avatar_accessory', out: 'accessories', prefix: 'ACC', filePrefix: 'accessory' },
};

const RARITY_TABLE = [
  { rarity: 'COMMON', max: 45 },
  { rarity: 'RARE', max: 75 },
  { rarity: 'EPIC', max: 90 },
  { rarity: 'LEGENDARY', max: 98 },
  { rarity: 'MYTHIC', max: 100 },
];

const hashString = (value) => {
  let hash = 5381;
  for (let i = 0; i < value.length; i += 1) {
    hash = ((hash << 5) + hash + value.charCodeAt(i)) >>> 0;
  }
  return hash;
};

const rarityFor = (itemId) => {
  const bucket = hashString(itemId) % 100;
  return RARITY_TABLE.find((entry) => bucket < entry.max)?.rarity ?? 'COMMON';
};

const titleCase = (slug) =>
  slug
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());

const listSources = (dir, suffix) =>
  fs
    .readdirSync(dir)
    .filter((file) => file.endsWith(suffix))
    .sort((a, b) => a.localeCompare(b, 'en'));

async function main() {
  const manifest = [];
  let totalBytes = 0;
  const seenNames = new Set();

  for (const [category, config] of Object.entries(CATEGORY_DIRS)) {
    const sourceDir = path.join(SOURCE, config.source);
    if (!fs.existsSync(sourceDir)) {
      throw new Error(`Không tìm thấy thư mục nguồn: ${sourceDir}`);
    }
    const outDir = path.join(OUT_ROOT, config.out);
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.mkdirSync(outDir, { recursive: true });

    const files = listSources(sourceDir, '_small_origin.png');
    for (const file of files) {
      const match = /^(\d+)_(.+)_small_origin\.png$/.exec(file);
      if (!match) continue;
      const [, numeric, slug] = match;
      const sourceName = slug.trim().toLowerCase();
      if (seenNames.has(sourceName)) continue;
      seenNames.add(sourceName);
      const itemId = `${config.prefix}_${numeric}`;
      const outName = `${config.filePrefix}-${numeric}.webp`;
      const outPath = path.join(outDir, outName);
      const sourcePath = path.join(sourceDir, file);

      await sharp(sourcePath)
        .webp({ quality: 82, alphaQuality: 90 })
        .toFile(outPath);

      const stat = fs.statSync(outPath);
      totalBytes += stat.size;
      const metadata = await sharp(outPath).metadata();
      const name =
        category === 'FRAME' ? `Khung #${numeric}` : titleCase(slug);

      manifest.push({
        itemId,
        category,
        name,
        rarity: rarityFor(itemId),
        sourceName,
        assetUrl: `/media/cosmetics/${config.out}/${outName}`,
        width: metadata.width || 0,
        height: metadata.height || 0,
      });
    }
    console.log(`[cosmetics] ${category}: ${files.length} ảnh -> ${outDir}`);
  }

  manifest.sort((a, b) => a.category.localeCompare(b.category) || a.itemId.localeCompare(b.itemId, 'en'));
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  const counts = manifest.reduce((acc, entry) => {
    acc[entry.category] = (acc[entry.category] || 0) + 1;
    acc[`${entry.category}_${entry.rarity}`] = (acc[`${entry.category}_${entry.rarity}`] || 0) + 1;
    return acc;
  }, {});

  console.log(`[cosmetics] Tổng ${manifest.length} ảnh, ${(totalBytes / 1024 / 1024).toFixed(2)} MB`);
  console.log(`[cosmetics] Manifest: ${MANIFEST_PATH}`);
  console.log('[cosmetics] Phân bổ:', counts);
}

main().catch((error) => {
  console.error('[cosmetics] Lỗi:', error.message);
  process.exit(1);
});
