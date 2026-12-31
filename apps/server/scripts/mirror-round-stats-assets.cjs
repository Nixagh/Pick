// Mirror ảnh icon của Round statistics vào apps/server/assets/round-stats/img.
// Ảnh đã mirror sẵn nằm trong repo; script chỉ cần khi mirror lại từ một thư mục ảnh nguồn
// vừa tải (chứa hai thư mục con zzq/ và headicon/). Không hotlink CDN game.
// Usage: node apps/server/scripts/mirror-round-stats-assets.cjs --from <imgRoot> [--out <dir>]
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../../..');
const arg = (name, fallback) => {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? path.resolve(process.argv[index + 1]) : fallback;
};
const FROM = arg('--from', '');
if (!FROM) {
  console.error('Thiếu --from <imgRoot>: thư mục ảnh nguồn chứa hai thư mục con zzq/ và headicon/');
  process.exit(1);
}
const OUT = arg('--out', path.join(ROOT, 'apps/server/assets/round-stats'));

const main = () => {
  const catalogPath = path.join(OUT, 'catalog.json');
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  const images = {};

  const copyOne = (folder, name) => {
    if (!name || images[name]) return;
    const source = path.join(FROM, folder, name);
    const targetDir = path.join(OUT, 'img', folder);
    if (!fs.existsSync(source)) {
      images[name] = { dir: folder, status: 'upstream404' };
      return;
    }
    fs.mkdirSync(targetDir, { recursive: true });
    fs.copyFileSync(source, path.join(targetDir, name));
    images[name] = { dir: folder, status: 'ok', bytes: fs.statSync(source).size };
  };

  for (const champ of Object.values(catalog.champions || {})) {
    copyOne('zzq', champ.icon);
    copyOne('zzq', champ.card);
  }
  for (const equip of Object.values(catalog.equipment || {})) copyOne('zzq', equip.icon);
  for (const syn of Object.values(catalog.synergy || {})) copyOne('zzq', syn.icon);
  for (const relic of Object.values(catalog.relics || {})) copyOne('zzq', relic.icon);

  // Ảnh đại diện người chơi: những headicon đã mirror sẵn; id khác web fallback chữ cái đầu.
  const headDir = path.join(FROM, 'headicon');
  if (fs.existsSync(headDir)) {
    for (const file of fs.readdirSync(headDir)) {
      if (!/^headicon_[\w-]+\.(png|jpe?g|webp)$/i.test(file)) continue;
      copyOne('headicon', file);
    }
  }

  const items = Object.values(images);
  const missing = items.filter((item) => item.status !== 'ok').length;
  const bytes = items.reduce((sum, item) => sum + (item.bytes || 0), 0);
  const manifest = {
    catalogVersion: catalog.version,
    generatedAt: new Date().toISOString(),
    total: items.length,
    ok: items.length - missing,
    missing,
    bytes,
    images,
  };
  fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 1) + '\n', 'utf8');
  console.log(
    `mirror ${manifest.catalogVersion}: ${manifest.ok}/${manifest.total} ảnh (${(bytes / 1024 / 1024).toFixed(1)} MB), ` +
      `thiếu ${missing} -> ${path.relative(ROOT, path.join(OUT, 'img'))}`,
  );
};

main();
