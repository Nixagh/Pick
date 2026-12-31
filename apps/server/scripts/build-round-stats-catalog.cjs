// Sinh catalog EN cho Round statistics từ dữ liệu Chesspedia đã giải mã.
// Nguồn mặc định là bản chép sẵn trong repo (apps/server/scripts/round-stats-source: champions.json,
// equipment.json, synergy.json, relics.json). Khi cần cập nhật catalog, truyền --source trỏ tới thư mục
// chứa 4 tệp JSON vừa tải (chấp nhận cả tên champions.json lẫn zzq-champions.json).
// Chỉ giữ tên EN + thuộc tính cần cho tooltip; KHÔNG gồm tiếng Việt/Trung.
// Usage: node apps/server/scripts/build-round-stats-catalog.cjs [--source <dir>] [--out <dir>]
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '../../..');
const arg = (name, fallback) => {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? path.resolve(process.argv[index + 1]) : fallback;
};
const SOURCE = arg('--source', path.join(__dirname, 'round-stats-source'));
const OUT = arg('--out', path.join(ROOT, 'apps/server/assets/round-stats'));

/** Đọc tệp nguồn theo tên mới trong repo hoặc tên gốc zzq-*.json khi trỏ --source ra ngoài. */
const readSource = (baseName) => {
  for (const candidate of [`${baseName}.json`, `zzq-${baseName}.json`]) {
    const file = path.join(SOURCE, candidate);
    if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8');
  }
  console.error(`Thiếu ${baseName}.json (hoặc zzq-${baseName}.json) trong thư mục nguồn: ${SOURCE}`);
  process.exit(1);
};
const base = (value) => {
  if (!value) return null;
  const name = String(value).split('/').pop()?.split('?')[0];
  return name || null;
};
/**
 * Tên EN từ Chesspedia đôi khi lẫn ký tự Trung hoặc dấu hỏi toàn góc (vd "Unknown Horror-" rồi tới
 * 3 dấu hỏi kiểu CJK). Round statistics chỉ dùng tiếng Anh nên lọc về ASCII in được và cắt ký tự
 * phân tách thừa ở cuối chuỗi.
 */
const cleanName = (value, fallback) => {
  const cleaned = String(value || '')
    .replace(/[^\x20-\x7E]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .replace(/[-–—:/,.\s]+$/, '')
    .trim();
  return cleaned || fallback;
};

const main = () => {
  const rawChampions = readSource('champions');
  const rawEquipment = readSource('equipment');
  const rawSynergy = readSource('synergy');
  const rawRelics = readSource('relics');
  const version = crypto
    .createHash('sha1')
    .update(rawChampions + rawEquipment + rawSynergy + rawRelics)
    .digest('hex')
    .slice(0, 10);

  const champions = {};
  for (const champ of JSON.parse(rawChampions).champions || []) {
    champions[String(champ.chessId)] = {
      name: cleanName(champ.name_en, `#${champ.chessId}`),
      cost: Number(champ.cost) || 0,
      quality: champ.quality || 'Common',
      races: Array.isArray(champ.races) ? champ.races.map(Number).filter(Boolean) : [],
      careers: Array.isArray(champ.careers) ? champ.careers.map(Number).filter(Boolean) : [],
      icon: base(champ.icon_local),
      card: base(champ.cardImg_local),
    };
  }

  const equipment = {};
  for (const equip of JSON.parse(rawEquipment) || []) {
    equipment[String(equip.equipId)] = {
      name: cleanName(equip.name_en, `#${equip.equipId}`),
      quality: equip.quality || 'Common',
      attribute: equip.attribute || null,
      icon: base(equip.icon_local),
    };
  }

  const synergy = {};
  const rawSyn = JSON.parse(rawSynergy) || {};
  for (const kind of ['race', 'career']) {
    for (const entry of rawSyn[kind] || []) {
      synergy[`${kind}:${entry.id}`] = {
        kind,
        id: Number(entry.id),
        name: cleanName(entry.name_en, `${kind} ${entry.id}`),
        icon: base(entry.icon_local),
      };
    }
  }

  const relics = {};
  for (const relic of JSON.parse(rawRelics) || []) {
    relics[String(relic.relicId)] = {
      name: cleanName(relic.name_en, `#${relic.relicId}`),
      type: relic.type || null,
      attribute: relic.attribute || null,
      icon: base(relic.icon_local),
    };
  }

  fs.mkdirSync(OUT, { recursive: true });
  // Không ghi timestamp vào catalog để chạy lại với cùng nguồn cho ra tệp y hệt (version = hash nguồn).
  const catalog = { version, champions, equipment, synergy, relics };
  fs.writeFileSync(path.join(OUT, 'catalog.json'), JSON.stringify(catalog, null, 1) + '\n', 'utf8');
  console.log(
    `catalog ${version}: champions=${Object.keys(champions).length} equipment=${Object.keys(equipment).length} ` +
      `synergy=${Object.keys(synergy).length} relics=${Object.keys(relics).length} -> ${path.relative(ROOT, path.join(OUT, 'catalog.json'))}`,
  );
};

main();
