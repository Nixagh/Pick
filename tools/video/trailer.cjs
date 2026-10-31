'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
const {
  parseArgs, value, bool, parseSize, ensureDir, runFfmpeg, probeDuration, formatSeconds,
} = require('./util.cjs');

const GAME_BY_LABEL = {
  'PHẢN XẠ': 'REACTION',
  'TOÁN NHANH': 'MATH',
  'ĐUA GÕ': 'TYPING',
  'KÉO CO': 'TUG',
  'GIỮ THẢ': 'STOP_BAR',
};

const GAME_TIMEOUT_MS = { REACTION: 9000, MATH: 16000, TYPING: 21000, TUG: 13000, STOP_BAR: 11000 };

const HELP = `
Quay một luồng đầy đủ của app bằng nhiều tài khoản thật (1 camera được ghi hình, các account còn lại chạy nền).

Dùng:
  npm run dev &                       # hoặc npm start (server + web trên cùng origin)
  node tools/video/trailer.cjs --mode each
  node tools/video/trailer.cjs --mode first --cast qa.badge01,qa.badge02,qa.badge03,qa.badge04,qa.badge05

Options:
  --base <url>        Gốc app (mặc định http://localhost:4000)
  --mode each|first   EACH_PICK (minigame mỗi lượt) hoặc FIRST_PICK (1 minigame đầu draft)
  --cast <a,b,...>    Tài khoản tham gia, tài khoản đầu là camera/host (mặc định qa.badge01..06)
  --password <pw>     Mật khẩu chung của dàn cast (mặc định QaSeed@2026)
  --name <tên>        Tên file video (mặc định trailer-<mode>-<timestamp>)
  --out <dir>         Thư mục xuất (mặc định recordings)
  --size 1280x720     Kích thước video
  --tug <ms>          Thời gian bấm kéo co mỗi đội trưởng (mặc định 7000)
  --headed            Hiện trình duyệt khi quay
  --no-mp4            Chỉ giữ .webm

Lưu ý: draft chạy tới hết sẽ tạo một trận FINISHED trong DB mà .env trỏ tới (QA/test).
`.trim();

main().catch((error) => {
  console.error(`\n[trailer] ${error.message}`);
  process.exit(1);
});

async function main() {
  const { flags } = parseArgs(process.argv.slice(2));
  if (bool(flags, 'help')) {
    console.log(HELP);
    return;
  }

  const base = String(value(flags, 'base', 'http://localhost:4000')).replace(/\/+$/, '');
  const password = String(value(flags, 'password', 'QaSeed@2026'));
  const castIds = String(value(flags, 'cast', 'qa.badge01,qa.badge02,qa.badge03,qa.badge04,qa.badge05,qa.badge06'))
    .split(',').map((entry) => entry.trim()).filter(Boolean);
  const mode = String(value(flags, 'mode', 'each'));
  const size = parseSize(value(flags, 'size', '1280x720'), '1280x720');
  const tugMs = Number(value(flags, 'tug', 7000));
  const outDir = path.resolve(String(value(flags, 'out', 'recordings')));
  const name = String(value(flags, 'name', `trailer-${mode}-${stamp()}`));

  if (!['each', 'first'].includes(mode)) throw new Error('--mode chỉ nhận each hoặc first');
  if (castIds.length < 4) throw new Error('Cần ít nhất 4 tài khoản cho 2 đội');

  await ensureDir(outDir);
  const tmpDir = path.join(outDir, '.tmp');
  await ensureDir(tmpDir);

  const started = Date.now();
  const timeline = [];
  const mark = (label) => {
    const at = round((Date.now() - started) / 1000);
    timeline.push({ at, label });
    console.log(`[trailer] +${at}s  ${label}`);
  };

  const browser = await chromium.launch({
    headless: !bool(flags, 'headed'),
    args: ['--autoplay-policy=no-user-gesture-required', '--disable-lcd-text'],
  });

  let camera = null;
  try {
    camera = await makeActor(browser, { size, videoDir: tmpDir });
    mark('mở app');
    await loginThroughUi(camera.page, base, castIds[0], password);
    mark('đăng nhập bằng UI');

    const cast = [{ username: castIds[0], displayName: await displayNameOf(camera, base, castIds[0]), page: camera.page }];
    for (const username of castIds.slice(1)) {
      const actor = await makeActor(browser, { size });
      const user = await loginThroughApi(actor.context, base, username, password);
      actor.user = user;
      cast.push({ username, displayName: user.displayName, page: actor.page, actor });
    }
    mark(`${cast.length} tài khoản sẵn sàng`);

    await camera.page.click('text=Tạo Phòng & Trở Thành Host');
    await camera.page.waitForFunction(() => /room=/.test(location.search), null, { timeout: 20000 });
    const code = new URL(camera.page.url()).searchParams.get('room');
    mark(`tạo phòng ${code}`);

    for (const member of cast.slice(1)) {
      await member.page.goto(`${base}/?room=${code}`, { waitUntil: 'domcontentloaded' });
      await member.page.waitForSelector('text=Gia Nhập Phòng Đấu', { timeout: 20000 });
      await tap(member.page, 'Gia nhập phòng', { optional: true, timeout: 2000 });
      await tap(member.page, 'Gia Nhập Phòng Đấu');
      await sleep(400);
    }
    mark(`${cast.length - 1} người vào phòng`);

    await configure(camera.page, { mode, players: cast.length });
    mark('cấu hình: Minigame + Đội trưởng chọn Tộc/Hệ');

    await sleep(800);
    await tap(camera.page, 'Bắt đầu Quay Danh Sách');
    const assigned = await waitUntil(() => hasText(camera.page, 'Captain', 500), 25000, 'màn chọn đội trưởng').catch(() => false);
    if (!assigned) throw new Error(`Không vào được màn chọn đội trưởng.\n${await dumpText(camera.page)}`);
    mark('quay danh sách xong');

    for (const member of cast.slice(0, 2)) {
      await clickOr(camera.page.getByText(member.displayName, { exact: false }).first(), 6000);
      await sleep(300);
    }
    mark(`đội trưởng: ${cast[0].displayName} vs ${cast[1].displayName}`);

    await tap(camera.page, /Xác nhận & Bắt đầu|Bắt đầu Minigame|Bắt đầu Vòng Ban\/Pick/);
    const rival = cast[1].page;
    mark('bắt đầu draft');

    const done = await runDraft(camera.page, rival, { mode, tugMs, mark });
    if (!done) throw new Error('Draft chưa hoàn tất trong thời gian cho phép');
    mark('draft hoàn tất');

    await runSummary(camera.page, rival, mark);
    mark('chọn Tộc/Hệ xong');

    await sleep(3000);
  } finally {
    const video = camera?.page.video();
    await Promise.allSettled(browser.contexts().map((context) => context.close()));
    await browser.close();

    if (video) {
      const webm = path.join(outDir, `${name}.webm`);
      try {
        await video.saveAs(webm);
      } catch {
        await fs.copyFile(await video.path(), webm);
      }
      const outputs = [webm];
      if (!bool(flags, 'no-mp4')) {
        const mp4 = path.join(outDir, `${name}.mp4`);
        await runFfmpeg(['-i', webm, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4]);
        outputs.push(mp4);
      }
      const report = [];
      for (const file of outputs) {
        const { size: bytes } = await fs.stat(file);
        report.push(`${file}  (${(bytes / 1048576).toFixed(1)} MB, ${formatSeconds(await probeDuration(file))})`);
      }
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
      const timelineFile = path.join(outDir, `${name}-timeline.json`);
      await fs.writeFile(timelineFile, JSON.stringify({ name, timeline }, null, 2));
      console.log(`\n[trailer] mốc thời gian trong các cảnh:`);
      for (const entry of timeline) console.log(`  ${String(entry.at).padStart(6)}s  ${entry.label}`);
      for (const line of report) console.log(`[trailer] ${line}`);
      console.log(`[trailer] timeline: ${timelineFile}`);
    }
  }
}

async function makeActor(browser, { size, videoDir }) {
  const context = await browser.newContext({
    viewport: size,
    deviceScaleFactor: 1,
    ...(videoDir ? { recordVideo: { dir: videoDir, size } } : {}),
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  return { context, page };
}

async function loginThroughUi(page, base, username, password) {
  await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('input[autocomplete="username"]', { timeout: 30000 });
  await page.fill('input[autocomplete="username"]', username);
  await page.fill('input[type="password"]', password);
  await page.click('form button[type="submit"]');
  await page.waitForSelector('text=Tạo Phòng & Trở Thành Host', { timeout: 30000 });
}

async function loginThroughApi(context, base, username, password) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const response = await context.request.post(`${base}/api/auth/login`, { data: { username, password } });
    if (response.status() === 429) {
      const waitMs = 20000;
      console.log(`[trailer] 429 khi đăng nhập ${username} (lần ${attempt}), chờ ${waitMs / 1000}s`);
      await sleep(waitMs);
      continue;
    }
    const body = await response.json().catch(() => null);
    if (response.ok() && body?.user) return body.user;
    throw new Error(`Đăng nhập ${username} thất bại (HTTP ${response.status()})`);
  }
  throw new Error(`Đăng nhập ${username} bị giới hạn số lần (429)`);
}

async function displayNameOf(actor, base, username) {
  const response = await actor.context.request.get(`${base}/api/auth/me`);
  const body = await response.json().catch(() => null);
  return body?.user?.displayName || username;
}

async function configure(page, { mode, players }) {
  // neo đầu chuỗi để không khớp nhầm các nút tooltip có aria-label "Xem mô tả: ..."
  await tap(page, /^2 Đội/, { optional: true });
  // RECENT_WINDOW có thể bắt tài khoản QA nghỉ vì đã vào Top gần đây
  await tap(page, /^Ngẫu nhiên đồng đều/, { optional: true });

  const select = page.locator('label:has-text("Top N") + select');
  const labels = await select.locator('option').allInnerTexts();
  const wanted = labels.find((label) => label.startsWith(`${players} người`)) || labels[0];
  if (!wanted) throw new Error('Không tìm thấy ô chọn Top N');
  await select.selectOption({ label: wanted });

  await tap(page, /^Host chỉ định/);
  await tap(page, /^Đội trưởng chọn 3 đợt/);
  if (!(await isEnabled(page, /^Không trùng/))) throw new Error('Không bật được chế độ đội trưởng chọn Tộc/Hệ');
  await tap(page, /^Minigame$/);
  await tap(page, mode === 'each' ? /^Mỗi lượt pick/ : /^Chỉ đầu draft/);
  await tap(page, /^Không trùng/, { optional: true });

  await waitUntil(() => isEnabled(page, 'Bắt đầu Quay'), 10000, 'nút bắt đầu quay danh sách');
}

async function isEnabled(page, name) {
  return page.getByRole('button', { name }).first().isEnabled().catch(() => false);
}

async function runDraft(cameraPage, rivalPage, { mode, tugMs, mark }) {
  const pages = [cameraPage, rivalPage];
  const deadline = Date.now() + (mode === 'each' ? 12 : 6) * 60 * 1000;

  while (Date.now() < deadline) {
    if (await hasText(cameraPage, 'VÒNG BAN / PICK ĐÃ HOÀN TẤT', 1200)) return true;

    const game = (await detectGame(cameraPage)) || (await detectGame(rivalPage));
    if (game) {
      mark(`minigame ${game}`);
      await playGame(cameraPage, game, tugMs);
      await playGame(rivalPage, game, tugMs);
      await waitUntil(async () => hasText(cameraPage, 'THẮNG · PICK TRƯỚC', 1000), GAME_TIMEOUT_MS[game] + 8000, `kết quả ${game}`);
      await tap(cameraPage, /Vào chọn người|Vào Ban\/Pick/, { optional: true });
      await sleep(700);
      continue;
    }

    const actor = await firstWithEnabled(pages, 'CHỌN NGAY (PICK)');
    if (actor) {
      await clickOr(actor.getByRole('button', { name: 'CHỌN NGAY (PICK)' }).first(), 5000);
      mark('pick người chơi');
      await sleep(900);
      continue;
    }

    await sleep(400);
  }
  return false;
}

async function runSummary(cameraPage, rivalPage, mark) {
  await waitUntil(async () => visible(cameraPage, 'Chốt kèo', 1000), 20000, 'màn Summary');
  await tap(cameraPage, 'Chốt kèo');
  const dialog = cameraPage.locator('[role="dialog"]');
  await clickOr(dialog.getByRole('button', { name: 'Chốt kèo' }).first(), 8000).catch(() => {});
  mark('chốt kèo');

  await tap(cameraPage, 'Bắt đầu chọn Tộc/Hệ');
  const pages = [cameraPage, rivalPage];
  const deadline = Date.now() + 120000;
  let picks = 0;
  while (Date.now() < deadline && picks < 6) {
    for (const page of pages) {
      const card = page.locator('div[class*="sm:grid-cols-3"] > button:not([disabled])').first();
      if (await card.waitFor({ state: 'visible', timeout: 800 }).then(() => true).catch(() => false)) {
        await clickOr(card, 4000).catch(() => {});
        picks += 1;
        mark(`chọn Tộc/Hệ #${picks}`);
        await sleep(900);
        break;
      }
    }
    await sleep(400);
  }
  await waitUntil(async () => (await cameraPage.locator('text=Đã công bố').count()) >= 3, 20000, '3 đợt công bố').catch(() => {});
}

async function detectGame(page) {
  const pill = page.locator('div', { hasText: /^MINIGAME · / }).last();
  const text = await pill.innerText({ timeout: 1500 }).catch(() => '');
  const label = text.replace(/MINIGAME\s*·\s*/i, '').trim().toUpperCase();
  return GAME_BY_LABEL[label] || null;
}

async function playGame(page, game, tugMs) {
  switch (game) {
    case 'REACTION': return playReaction(page);
    case 'MATH': return playMath(page);
    case 'TYPING': return playTyping(page);
    case 'TUG': return playTug(page, tugMs);
    case 'STOP_BAR': return playStopBar(page);
    default: throw new Error(`Không biết cách chơi ${game}`);
  }
}

async function playReaction(page) {
  const button = page.getByRole('button', { name: 'BẤM!' });
  await button.waitFor({ state: 'visible', timeout: GAME_TIMEOUT_MS.REACTION }).catch(() => {});
  await page.waitForFunction(() => {
    const target = [...document.querySelectorAll('button')].find((node) => node.textContent.trim() === 'BẤM!');
    return !!target && !target.disabled;
  }, null, { timeout: GAME_TIMEOUT_MS.REACTION }).catch(() => {});
  await button.click({ timeout: 3000 }).catch(() => {});
}

async function playMath(page) {
  const answers = await page.evaluate(() => {
    return [...document.querySelectorAll('span')]
      .map((node) => node.textContent.trim())
      .filter((text) => /^\d+\s*\+\s*\d+\s*=$/.test(text))
      .map((text) => {
        const [a, b] = text.match(/\d+/g);
        return Number(a) + Number(b);
      });
  });
  const inputs = page.locator('input[inputmode="numeric"]');
  for (let index = 0; index < answers.length; index += 1) {
    await inputs.nth(index).fill(String(answers[index]), { timeout: 3000 }).catch(() => {});
  }
  await page.getByRole('button', { name: 'GỬI ĐÁP ÁN' }).click({ timeout: 4000 }).catch(() => {});
}

async function playTyping(page) {
  const target = await page.evaluate(() => {
    const box = [...document.querySelectorAll('div')].find((node) => (
      node.className.includes('font-mono') && node.className.includes('leading-relaxed')
    ));
    return box ? box.textContent.trim() : '';
  });
  if (!target) return;
  const input = page.locator('input[placeholder="Gõ cụm từ ở trên..."]');
  await input.click({ timeout: 4000 }).catch(() => {});
  await page.keyboard.type(target, { delay: 45 });
}

async function playTug(page, tugMs) {
  const button = page.getByRole('button', { name: 'BẤM!' });
  await button.waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
  const deadline = Date.now() + tugMs;
  while (Date.now() < deadline) {
    const clicked = await button.click({ timeout: 1200 }).then(() => true).catch(() => false);
    if (!clicked) break;
    await sleep(40);
  }
}

async function playStopBar(page) {
  const button = page.getByRole('button', { name: /GIỮ ĐỂ NẠP/ });
  await button.waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
  const box = await button.boundingBox().catch(() => null);
  if (!box) return;
  const target = await page.evaluate(() => {
    const label = [...document.querySelectorAll('span')].find((node) => /^Mốc \d+%$/.test(node.textContent.trim()));
    return label ? Number(label.textContent.match(/\d+/)[0]) : 50;
  });
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const current = await page.evaluate(() => {
      const node = [...document.querySelectorAll('span')].find((el) => /^\d+(\.\d+)?%$/.test(el.textContent.trim()));
      return node ? parseFloat(node.textContent) : 0;
    });
    if (current >= target - 2) break;
    await sleep(50);
  }
  await page.mouse.up();
}

async function firstWithEnabled(pages, name) {
  for (const page of pages) {
    const button = page.getByRole('button', { name });
    if (await button.first().isEnabled().catch(() => false)) return page;
  }
  return null;
}

async function tap(page, name, { optional = false, timeout = 8000 } = {}) {
  const locator = page.getByRole('button', { name }).first();
  try {
    await clickOr(locator, timeout);
    return true;
  } catch (error) {
    if (optional) return false;
    throw new Error(`Không bấm được nút ${describe(name)}: ${firstLine(error.message)}\n${await screenDump(page)}`);
  }
}

// các nút chính có animate-start-pulse nên Playwright không coi là "stable" -> bấm qua DOM.
// nút cũng có thể bị re-render ngay sau click nên lỗi ở đây không phải là thất bại.
async function clickOr(locator, timeout = 6000) {
  try {
    await locator.click({ timeout });
    return true;
  } catch {
    return locator.evaluate((node) => node.click()).then(() => true).catch(() => false);
  }
}

async function visible(page, name, timeout = 3000) {
  return page.getByRole('button', { name }).first()
    .waitFor({ state: 'visible', timeout }).then(() => true).catch(() => false);
}

async function hasText(page, text, timeout = 3000) {
  return page.getByText(text).first()
    .waitFor({ state: 'visible', timeout }).then(() => true).catch(() => false);
}

async function waitUntil(check, timeout, label) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await check()) return true;
    await sleep(300);
  }
  throw new Error(`Hết thời gian chờ ${label}`);
}

async function dumpText(page) {
  const text = await page.evaluate(() => document.body.innerText).catch(() => '');
  return `Màn hình hiện tại: ${text.replace(/\s+/g, ' ').slice(0, 700)}`;
}

async function screenDump(page) {
  const buttons = await page.evaluate(() => (
    [...document.querySelectorAll('button:not([disabled])')].slice(0, 12).map((node) => node.textContent.trim()).filter(Boolean)
  )).catch(() => []);
  return `Các nút đang bật: ${buttons.join(' | ') || '(không có)'}`;
}

function describe(name) {
  return typeof name === 'string' ? `"${name}"` : String(name);
}

function firstLine(text) {
  return String(text).split('\n')[0];
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function round(value) {
  return Math.round(value * 100) / 100;
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
}
