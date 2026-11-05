#!/usr/bin/env node
/**
 * Đẩy bản build lên PROD qua SFTP (Pterodactyl không cho exec từ xa).
 *
 *   node tools/deploy.cjs              # dry-run: in danh sách file sẽ đẩy
 *   node tools/deploy.cjs --apply      # đẩy thật
 *
 * Chỉ đụng vào bản build, ảnh icon huy hiệu dựng sẵn và file khởi động. Không bao giờ chạm
 * .env, apps/server/uploads (BGM + icon huy hiệu admin tải lên) hay ảnh ngoại trang
 * (--with-assets mới đẩy cả apps/server/assets).
 *
 * Cấu hình qua biến môi trường: DEPLOY_SFTP_HOST, DEPLOY_SFTP_USER,
 * DEPLOY_SFTP_PORT (2022), DEPLOY_SFTP_KEY (đường dẫn private key).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const APPLY = process.argv.includes('--apply');
/** Provision một PROD vừa bị xoá trắng: đẩy thêm ảnh ngoại trang (không có trong dist). */
const WITH_ASSETS = process.argv.includes('--with-assets');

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

  const bytes = files.reduce((sum, file) => sum + fs.statSync(path.join(ROOT, file)).size, 0);
  console.log(`Mục tiêu: ${USER || '(chưa đặt DEPLOY_SFTP_USER)'}@${HOST}:${PORT}`);
  console.log(`${files.length} file, ~${(bytes / 1024 / 1024).toFixed(1)} MB`);
  console.log(`Giữ nguyên: ${FORBIDDEN.join(', ')}`);
  for (const file of files) console.log(`  ${file}`);

  if (!APPLY) {
    console.log('\n[dry-run] Thêm --apply để đẩy thật. Sau khi đẩy, gõ "restart" trong console Pterodactyl.');
    return;
  }
  if (!USER) {
    console.error('Thiếu DEPLOY_SFTP_USER.');
    process.exitCode = 1;
    return;
  }

  const dirs = [...new Set(files.map((file) => path.posix.dirname(file)))]
    .filter((dir) => dir !== '.')
    .sort((a, b) => a.split('/').length - b.split('/').length);

  const batch = [
    ...dirs.map((dir) => `-mkdir -p ${dir}`),
    ...files.map((file) => `put "${path.join(ROOT, file).replace(/\\/g, '/')}" "${file}"`),
    'bye',
  ].join('\n');

  const batchFile = path.join(os.tmpdir(), 'deploy-batch.txt');
  fs.writeFileSync(batchFile, `${batch}\n`);

  const result = spawnSync(
    'sftp',
    [
      '-b', batchFile,
      '-P', PORT,
      '-i', KEY,
      '-o', 'BatchMode=yes',
      '-o', 'IdentitiesOnly=yes',
      '-o', 'StrictHostKeyChecking=accept-new',
      `${USER}@${HOST}`,
    ],
    { stdio: 'inherit' }
  );

  if (result.status === 0) {
    console.log('\nĐã đẩy xong. Mở console Pterodactyl và gõ "restart" để nạp bản mới.');
  } else {
    console.error(`sftp thoát với mã ${result.status}.`);
    process.exitCode = result.status || 1;
  }
};

main();
