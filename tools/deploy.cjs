#!/usr/bin/env node
/**
 * Đẩy bản build lên PROD qua SFTP (Pterodactyl không cho exec từ xa).
 *
 *   node tools/deploy.cjs              # dry-run: in danh sách file sẽ đẩy
 *   node tools/deploy.cjs --apply      # đẩy thật, xác minh byte rồi mới ghi manifest
 *   node tools/deploy.cjs --full       # bỏ qua manifest, đẩy toàn bộ
 *   node tools/deploy.cjs --no-verify  # bỏ bước xác minh (chỉ khi PROD trả `ls -l` lạ)
 *
 * Chỉ đụng vào bản build, ảnh icon huy hiệu dựng sẵn và file khởi động. Không bao giờ chạm
 * .env, apps/server/uploads (BGM + icon huy hiệu admin tải lên) hay ảnh ngoại trang
 * (--with-assets mới đẩy cả apps/server/assets).
 *
 * PROD là SFTP-only nên không đọc được sha256 phía server; ".deploy-manifest.json" ở máy dev
 * ghi sha256 từng file và chỉ được coi là đáng tin khi file đó đã xác nhận bằng `ls -l`
 * (so kích thước byte). Tệp chưa xác nhận bị xoá khỏi manifest nên lần sau tự đẩy lại.
 *
 * Cấu hình qua biến môi trường: DEPLOY_SFTP_HOST, DEPLOY_SFTP_USER,
 * DEPLOY_SFTP_PORT (2022), DEPLOY_SFTP_KEY (đường dẫn private key). Các biến này đọc được
 * từ `.env` ở gốc repo (hoặc `apps/server/.env`), biến đã đặt trong shell luôn thắng.
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');

/**
 * Chỉ nạp nhóm biến DEPLOY_SFTP_* từ file .env để chạy `node tools/deploy.cjs --apply`
 * không cần nhớ gán tay; những key khác (DATABASE_URL, ADMIN_TOKEN...) không đụng tới.
 */
const loadDeployEnv = () => {
  for (const file of [path.join(ROOT, '.env'), path.join(ROOT, 'apps/server/.env')]) {
    let text;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    for (const line of text.split(/\r?\n/)) {
      const match = /^\s*(DEPLOY_SFTP_[A-Z0-9_]+)\s*=\s*(.*)$/i.exec(line);
      if (!match) continue;
      const value = match[2].trim().replace(/^(['"])(.*)\1$/, '$2');
      if (value && process.env[match[1]] === undefined) process.env[match[1]] = value;
    }
  }
};
loadDeployEnv();
const APPLY = process.argv.includes('--apply');
/** Provision một PROD vừa bị xoá trắng: đẩy thêm ảnh ngoại trang (không có trong dist). */
const WITH_ASSETS = process.argv.includes('--with-assets');
/** Ép đẩy lại mọi file, dùng khi nghi ngờ manifest không khớp với PROD thật. */
const FULL = process.argv.includes('--full') || WITH_ASSETS;
/** Bỏ bước xác minh byte sau khi đẩy — chỉ dùng nếu PROD trả định dạng `ls -l` khác dự kiến. */
const NO_VERIFY = process.argv.includes('--no-verify');

/** Bản hash của lần đẩy gần nhất thành công. */
const MANIFEST_FILE = path.join(ROOT, '.deploy-manifest.json');

const HOST = process.env.DEPLOY_SFTP_HOST || 'free.ca-1.lemonhost.me';
const USER = process.env.DEPLOY_SFTP_USER || '';
const PORT = process.env.DEPLOY_SFTP_PORT || '2022';
const KEY = process.env.DEPLOY_SFTP_KEY || path.join(os.homedir(), '.ssh', 'lemonhost_deploy');

/** Thư mục build đệ quy. */
const DIRS = ['packages/shared/dist', 'apps/server/dist', 'apps/web/dist', 'apps/server/assets/badges'];
if (WITH_ASSETS) DIRS.push('apps/server/assets');

/**
 * Script ops đẩy lên PROD. Chủ ý loại SCRIPTS_NEVER: seed-test-data,
 * seed-feature-test-data, cleanup-test-data và simulate-match đều ghi/xóa dữ liệu
 * thật — để chúng trên production chỉ tạo ra một lần bấm nhầm.
 */
const SCRIPTS = [
  'env.cjs',
  'badge-catalog.cjs',
  'badge-legacy-catalog.cjs',
  'badge-art.cjs',
  'badge-icons.json',
  'build-badge-icons.cjs',
  'seed-badge-catalog.cjs',
  'seed-badge-definitions.cjs',
  'seed-badge-icons.cjs',
  'migrate-live-badges.cjs',
  'migrate-drop-stale-user-index.cjs',
  'grant-tokens-all-users.cjs',
  'settle-missing-rewards.cjs',
  'seed-cosmetics.cjs',
  'prepare-cosmetics.cjs',
  'cosmetics-assets.json',
];
const SCRIPTS_NEVER = [
  'seed-test-data.cjs',
  'seed-feature-test-data.cjs',
  'cleanup-test-data.cjs',
  'simulate-match.cjs',
];

/**
 * File lẻ ở gốc repo. Bắt buộc phải có package.json của từng workspace: thiếu nó thì
 * `npm ci` trên server không nhận diện được workspace và cài thiếu dependency runtime
 * (helmet, cors, express...), app chết với MODULE_NOT_FOUND dù dist đã đẩy đủ.
 */
const FILES = [
  'package.json',
  'package-lock.json',
  'ecosystem.config.js',
  'index.js',
  'packages/shared/package.json',
  'apps/server/package.json',
  'apps/web/package.json',
  ...SCRIPTS.map((file) => `apps/server/scripts/${file}`),
];
/** Không bao giờ đẩy: secret, dữ liệu admin tải lên, dependency trên server và script test. */
const FORBIDDEN = [
  '.env',
  'apps/server/uploads',
  'node_modules',
  ...SCRIPTS_NEVER.map((file) => `apps/server/scripts/${file}`),
];

const walk = (dir, acc = []) => {
  for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const relative = `${dir}/${entry.name}`;
    if (entry.isDirectory()) walk(relative, acc);
    else acc.push(relative);
  }
  return acc;
};

const collect = () => {
  const files = [];
  for (const dir of DIRS) {
    const absolute = path.join(ROOT, dir);
    if (!fs.existsSync(absolute)) {
      console.error(`Thiếu ${dir} — chạy "npm run build" trước.`);
      process.exitCode = 1;
      continue;
    }
    files.push(...walk(dir));
  }
  for (const file of FILES) {
    if (fs.existsSync(path.join(ROOT, file))) files.push(file);
  }
  // --with-assets đẩy cả apps/server/assets lẫn assets/badges; loại trùng để không put hai lần.
  return [...new Set(files)].sort();
};

/** Hash từ nội dung đĩa, không qua git show — git có thể trả CRLF và làm sai hash. */
const hash = (file) =>
  crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, file))).digest('hex');

const readManifest = () => {
  if (!fs.existsSync(MANIFEST_FILE)) return {};
  try {
    return JSON.parse(fs.readFileSync(MANIFEST_FILE, 'utf8')).files || {};
  } catch {
    console.warn('Manifest hỏng hoặc sai cấu trúc — sẽ đẩy full và ghi lại.');
    return {};
  }
};

/**
 * File cần đẩy = file có hash khác manifest. FULL thì coi manifest rỗng.
 * Manifest rỗng mà danh sách file đã đầy nghĩa là lần đẩy đầu tiên, không phải "PROD đã mới".
 */
const delta = (files, manifest) => {
  const hashes = new Map(files.map((file) => [file, hash(file)]));
  if (FULL) return { hashes, toPush: files, skipped: [] };
  const toPush = files.filter((file) => manifest[file] !== hashes.get(file));
  return { hashes, toPush, skipped: files.filter((file) => !toPush.includes(file)) };
};

const sftpArgs = (batchFile) => [
  '-b', batchFile,
  '-P', PORT,
  '-i', KEY,
  '-o', 'BatchMode=yes',
  '-o', 'IdentitiesOnly=yes',
  '-o', 'StrictHostKeyChecking=accept-new',
  `${USER}@${HOST}`,
];

/**
 * Chạy một batch sftp. `capture` dùng cho các lệnh đọc (`ls -l`) cần parse output;
 * batch đẩy thì để stdio inherit vì người dùng phải thấy tiến độ từng `put`.
 */
const runSftp = (label, commands, { capture = false } = {}) => {
  const batchFile = path.join(os.tmpdir(), `deploy-batch-${label}.txt`);
  fs.writeFileSync(batchFile, `${commands.join('\n')}\n`);
  return spawnSync('sftp', sftpArgs(batchFile), capture
    ? { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' }
    : { stdio: 'inherit' });
};

/**
 * Xác minh các file vừa đẩy bằng `ls -l`: so kích thước byte với bản local.
 * Mỗi thư mục một lần nối riêng vì sftp in danh sách mà không ghi tên thư mục, gộp nhiều
 * `ls` vào một batch sẽ không biết dòng nào thuộc đâu. Các file ở gốc repo liệt kê từng cái
 * để không phải `ls -l .` (trên PROD có cả node_modules và thư mục data).
 */
const verifyPushed = (list) => {
  const byDir = new Map();
  for (const file of list) {
    const dir = path.posix.dirname(file);
    if (!byDir.has(dir)) byDir.set(dir, []);
    byDir.get(dir).push(file);
  }
  const remoteSize = new Map();
  for (const [dir, group] of [...byDir.entries()].sort()) {
    const commands = dir === '.'
      ? group.map((file) => `ls -l ${file}`)
      : [`ls -l ${dir}`];
    console.log(`  xác minh ${dir === '.' ? '(gốc repo)' : dir} — ${group.length} file`);
    const result = runSftp('ls', [...commands, 'bye'], { capture: true });
    if (result.status !== 0) {
      return { confirmed: [], failed: list, aborted: `ls ${dir} exit ${result.status}` };
    }
    for (const line of String(result.stdout).split(/\r?\n/)) {
      const t = line.trim().split(/\s+/);
      // Dòng thật: "-rw-r--r-- ? 999 987 2066 Nov 05 21:22 ten.file" — cột links là "?".
      if (t.length < 7 || !/^[-dl][-rwxstT-]{9}$/.test(t[0])) continue;
      const size = Number(t[4]);
      const name = t[t.length - 1];
      if (!Number.isFinite(size)) continue;
      for (const file of group) {
        if (path.posix.basename(file) === name) remoteSize.set(file, size);
      }
    }
  }
  const confirmed = [];
  const failed = [];
  for (const file of list) {
    if (remoteSize.get(file) === fs.statSync(path.join(ROOT, file)).size) confirmed.push(file);
    else failed.push(file);
  }
  return { confirmed, failed };
};

const main = () => {
  const files = collect();
  if (process.exitCode) return;

  const missingRequired = FILES.filter((file) => !files.includes(file));
  if (missingRequired.length > 0) {
    console.error(`Thiếu file bắt buộc: ${missingRequired.join(', ')} — không deploy.`);
    process.exitCode = 1;
    return;
  }

  const leaked = files.filter((file) => FORBIDDEN.some((bad) => file.startsWith(bad)));
  if (leaked.length > 0) {
    console.error('Danh sách chứa đường dẫn cấm, huỷ:', leaked.join(', '));
    process.exitCode = 1;
    return;
  }

  const manifest = readManifest();
  const { hashes, toPush, skipped } = delta(files, manifest);
  const total = (list) => list.reduce((sum, file) => sum + fs.statSync(path.join(ROOT, file)).size, 0);
  const reason = FULL
    ? 'đẩy full theo cờ'
    : Object.keys(manifest).length === 0
      ? 'chưa có manifest — đẩy full lần đầu'
      : `${skipped.length} file không đổi, bỏ qua`;

  console.log(`Mục tiêu: ${USER || '(chưa đặt DEPLOY_SFTP_USER)'}@${HOST}:${PORT}`);
  console.log(`${files.length} file, ~${(total(files) / 1024 / 1024).toFixed(1)} MB — ${reason}`);
  console.log(`Sẽ đẩy: ${toPush.length} file, ~${(total(toPush) / 1024).toFixed(0)} KB`);
  console.log(`Giữ nguyên: ${FORBIDDEN.join(', ')}`);
  for (const file of toPush) console.log(`  ${file}`);

  const stale = Object.keys(manifest).filter((file) => !files.includes(file));
  if (stale.length > 0) {
    console.log(`\nLưu ý: ${stale.length} file không còn trong bản build nhưng vẫn nằm trên PROD`);
    console.log('  (sftp không xoá được) — cần xoá thủ công nếu chúng gây hỏng:');
    for (const file of stale) console.log(`  ${file}`);
  }

  if (!APPLY) {
    console.log('\n[dry-run] Thêm --apply để đẩy thật. Sau khi đẩy, gõ "restart" trong console Pterodactyl.');
    return;
  }
  if (!USER) {
    console.error('Thiếu DEPLOY_SFTP_USER.');
    process.exitCode = 1;
    return;
  }
  if (toPush.length === 0) {
    console.log('\nPROD đã ở đúng bản này — không đẩy gì. Dùng --full nếu nghi ngờ manifest lệch.');
    return;
  }

  const dirs = [...new Set(toPush.map((file) => path.posix.dirname(file)))]
    .filter((dir) => dir !== '.')
    .sort((a, b) => a.split('/').length - b.split('/').length);

  const batch = [
    ...dirs.map((dir) => `-mkdir -p ${dir}`),
    ...toPush.map((file) => `put "${path.join(ROOT, file).replace(/\\/g, '/')}" "${file}"`),
    'bye',
  ];

  const result = runSftp('push', batch);

  if (result.status !== 0) {
    console.error(`sftp thoát với mã ${result.status} — manifest giữ nguyên, lần sau sẽ đẩy lại đủ.`);
    process.exitCode = result.status || 1;
    return;
  }

  const { confirmed, failed, aborted } = NO_VERIFY
    ? { confirmed: toPush, failed: [] }
    : verifyPushed(toPush);

  // Manifest chỉ được phép chứa file đã xác nhận nằm trên PROD. Ghi cả file chưa xác nhận
  // chính là cách PROD hôm 12/12 thiếu file CSS mà delta vẫn báo "đã ở đúng bản".
  const entries = { ...manifest };
  for (const file of confirmed) entries[file] = hashes.get(file);
  for (const file of failed) delete entries[file];
  for (const file of Object.keys(entries)) if (!files.includes(file)) delete entries[file];
  fs.writeFileSync(
    MANIFEST_FILE,
    `${JSON.stringify({ updatedAt: new Date().toISOString(), files: entries }, null, 2)}\n`
  );

  if (failed.length > 0) {
    console.error(
      `\n${failed.length}/${toPush.length} file đã put nhưng không xác nhận được trên PROD` +
        (aborted ? ` (dừng ở bước ${aborted})` : '') +
        ':',
    );
    for (const file of failed) console.error(`  ${file}`);
    console.error('Chúng bị xoá khỏi manifest nên lần chạy tới sẽ đẩy lại.');
    process.exitCode = 1;
    return;
  }
  console.log(`\nĐã đẩy và xác nhận ${confirmed.length} file. Mở console Pterodactyl và gõ "restart".`);
};

main();
