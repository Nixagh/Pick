'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const {
  parseArgs, value, bool, parseSize, ensureDir, runFfmpeg, probeDuration, formatSeconds,
} = require('./util.cjs');

const HELP = `
Quay loạt card tiêu đề (title card) cho trailer, tất cả trong một phiên trình duyệt.

Dùng:
  node tools/video/cards.cjs --file tools/video/trailer-cards.json --out recordings/clips
  node tools/video/cards.cjs --title "AutoChess *BanPick*" --sub "Demo" --name intro

Options:
  --file <cards.json>   Mảng card: {name, tag, title, sub, accent, seconds}
  --name/--title/--sub  Một card duy nhất
  --out <dir>           Thư mục xuất (mặc định recordings)
  --prefix <tiền_tố>    Tên file dạng <prefix>-<name>.mp4
  --size 1280x720       Kích thước khung hình
  --no-mp4              Chỉ giữ .webm
`.trim();

main().catch((error) => {
  console.error(`\n[cards] ${error.message}`);
  process.exit(1);
});

async function main() {
  const { flags } = parseArgs(process.argv.slice(2));
  if (bool(flags, 'help')) {
    console.log(HELP);
    return;
  }

  const cards = await loadCards(flags);
  const size = parseSize(value(flags, 'size', '1280x720'), '1280x720');
  const outDir = path.resolve(String(value(flags, 'out', 'recordings')));
  const prefix = String(value(flags, 'prefix', 'card'));
  const tmpDir = path.join(outDir, '.tmp-cards');
  await ensureDir(outDir);
  await ensureDir(tmpDir);

  const page = pathToFileURL(path.join(__dirname, 'title-card.html')).href;
  const browser = await chromium.launch({ headless: !bool(flags, 'headed') });
  const outputs = [];

  try {
    for (const card of cards) {
      const seconds = Number(card.seconds ?? 2.4);
      const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1, recordVideo: { dir: tmpDir, size } });
      const view = await context.newPage();
      const query = new URLSearchParams({ tag: card.tag ?? '', title: card.title ?? '', sub: card.sub ?? '', accent: card.accent ?? '' });
      await view.goto(`${page}?${query}`, { waitUntil: 'domcontentloaded' });
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000));

      const video = view.video();
      await context.close();
      const webm = path.join(outDir, `${prefix}-${card.name}.webm`);
      try {
        await video.saveAs(webm);
      } catch {
        await fs.copyFile(await video.path(), webm);
      }
      outputs.push(webm);
      if (!bool(flags, 'no-mp4')) {
        const mp4 = path.join(outDir, `${prefix}-${card.name}.mp4`);
        await runFfmpeg(['-i', webm, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4]);
        outputs.push(mp4);
      }
      console.log(`[cards] ${card.name} (${seconds}s)`);
    }
  } finally {
    await browser.close();
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }

  for (const file of outputs.filter((entry) => entry.endsWith('.mp4'))) {
    const { size: bytes } = await fs.stat(file);
    console.log(`[cards] ${file}  (${(bytes / 1048576).toFixed(1)} MB, ${formatSeconds(await probeDuration(file))})`);
  }
}

async function loadCards(flags) {
  if (flags.file) {
    const raw = await fs.readFile(path.resolve(String(value(flags, 'file'))), 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : parsed.cards;
  }
  if (!flags.title) throw new Error('Cần --file cards.json hoặc --title');
  return [{ name: String(value(flags, 'name', 'card')), tag: value(flags, 'tag', ''), title: value(flags, 'title'), sub: value(flags, 'sub', ''), accent: value(flags, 'accent', '') }];
}
