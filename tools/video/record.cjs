'use strict';
const fsp = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
const {
  parseArgs, value, bool, toSeconds, parseSize, ensureDir, runFfmpeg, probeDuration, formatSeconds,
} = require('./util.cjs');

const HELP = `
Quay lại thao tác trên trang web bằng Playwright (Chromium) và xuất video.

Dùng:
  node tools/video/record.cjs <url> [options]
  npm run video:record -- http://localhost:4000 --name demo --steps demo.json

Options:
  --name <tên>          Tên file xuất ra (mặc định: demo-<timestamp>)
  --out <thư_mục>       Thư mục chứa video (mặc định: recordings)
  --steps <file|json>   Kịch bản thao tác: đường dẫn JSON hoặc mảng JSONinline
  --size 1280x720       Kích thước viewport + video (mặc định 1280x720)
  --hold <ms>           Chờ thêm ở cuối trước khi dừng máy quay (mặc định 500)
  --timeout <ms>        Thời gian tối đa cho 1 bước (mặc định 15000)
  --headed              Mở trình duyệt thật (mặc định headless)
  --no-mp4              Giữ .webm, không đổi sang .mp4
  --help                Xem hướng dẫn

Bước trong file JSON, mỗi object là 1 hành động:
  {"goto": "http://..."}                 mở trang
  {"label": "Mở phòng"}                  in dòng tiến độ, ghi đè chú thích trên console
  {"click": "#start-btn"}                click
  {"fill": "#name", "text": "Nixagh"}    nhập liệu
  {"press": "Enter"}                      phím tắt
  {"hover": "#menu"}
  {"waitFor": ".board"}                  chờ selector xuất hiện (tuỳ chọn "state": "visible|hidden|attached|detached")
  {"wait": 1200}                          chờ bao nhiêu ms
  {"scroll": 400}                         cuộn xuống (số) hoặc {"scroll": "#row", "to": "top"}
  {"eval": "document.title"}              chạy JS trong trang
`.trim();

const ACTIONS = {
  goto: (page, target) => page.goto(target, { waitUntil: 'domcontentloaded' }),
  label: (_page, target) => target,
  click: (page, target) => page.click(target),
  dblclick: (page, target) => page.dblclick(target),
  hover: (page, target) => page.hover(target),
  fill: (page, target, step) => page.fill(target, String(step.text ?? '')),
  press: (page, target) => page.keyboard.press(target),
  waitFor: (page, target, step) => page.waitForSelector(target, { state: step.state || 'visible' }),
  wait: (_page, ms) => sleep(Number(ms)),
  scroll: (page, target) => (typeof target === 'number'
    ? page.mouse.wheel(0, target)
    : page.locator(String(target)).scrollIntoViewIfNeeded()),
  eval: (page, code) => page.evaluate(String(code)),
};

main().catch((error) => {
  console.error(`\n[record] ${error.message}`);
  process.exit(1);
});

async function main() {
  const { flags, rest } = parseArgs(process.argv.slice(2));
  if (bool(flags, 'help') || flags.h) {
    console.log(HELP);
    return;
  }

  const url = rest[0] ?? value(flags, 'url');
  if (!url) throw new Error('Thiếu URL. Dùng: node tools/video/record.cjs http://localhost:4000 --name demo');

  const name = value(flags, 'name', `demo-${stamp()}`);
  const outDir = path.resolve(String(value(flags, 'out', 'recordings')));
  const tmpDir = path.join(outDir, '.tmp');
  const size = parseSize(value(flags, 'size', '1280x720'), '1280x720');
  const stepTimeout = Number(value(flags, 'timeout', 15000));
  const steps = await loadSteps(value(flags, 'steps'));

  await ensureDir(outDir);
  await ensureDir(tmpDir);

  const browser = await chromium.launch({
    headless: !bool(flags, 'headed'),
    args: ['--autoplay-policy=no-user-gesture-required', '--disable-lcd-text'],
  });
  const context = await browser.newContext({
    viewport: size,
    deviceScaleFactor: 1,
    recordVideo: { dir: tmpDir, size },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(stepTimeout);

  console.log(`[record] ${url} -> ${path.relative(process.cwd(), path.join(outDir, `${name}.webm`))}`);
  await runPlan(page, [{ goto: url }, ...steps, { wait: Number(value(flags, 'hold', 500)) }]);

  const video = page.video();
  await context.close();
  const webm = path.join(outDir, `${name}.webm`);
  await saveVideo(video, webm);
  await browser.close();
  // Windows có thể còn giữ khoá file trong thư mục tạm ngay sau khi đóng trình duyệt
  await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {});

  const result = [webm];
  if (!bool(flags, 'no-mp4')) {
    const mp4 = path.join(outDir, `${name}.mp4`);
    await runFfmpeg(['-i', webm, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4]);
    result.push(mp4);
  }

  for (const file of result) {
    const { size: bytes } = await fsp.stat(file);
    console.log(`[record] ${file}  (${(bytes / 1048576).toFixed(1)} MB, ${formatSeconds(await probeDuration(file))})`);
  }
}

async function runPlan(page, plan) {
  for (const [index, step] of plan.entries()) {
    const [action, target] = Object.entries(step).find(([key]) => key !== 'text' && key !== 'state') ?? [];
    if (!action) continue;
    const handler = ACTIONS[action];
    if (!handler) throw new Error(`Bước ${index + 1}: không nhận diện hành động "${action}"`);
    if (action === 'label') {
      console.log(`  ${index + 1}. ${target}`);
      continue;
    }
    try {
      await handler(page, target, step);
    } catch (error) {
      throw new Error(`Bước ${index + 1} ("${action}: ${target}") lỗi: ${String(error.message).split('\n')[0]}`);
    }
  }
}

async function loadSteps(source) {
  if (!source) return [];
  const text = String(source).trim();
  if (text.startsWith('[') || text.startsWith('{')) return normalise(JSON.parse(text));
  const raw = await fsp.readFile(path.resolve(text), 'utf8');
  return normalise(JSON.parse(raw));
}

function normalise(steps) {
  return Array.isArray(steps) ? steps : [steps];
}

async function saveVideo(video, target) {
  if (!video) throw new Error('Trình duyệt không trả về video (cần Chromium + recordVideo).');
  try {
    await video.saveAs(target);
  } catch {
    await fsp.copyFile(await video.path(), target);
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
}
