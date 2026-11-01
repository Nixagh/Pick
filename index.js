const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { spawn, execSync } = require('child_process');
require('dotenv').config();

const APP_ENTRY = path.join(__dirname, 'apps', 'server', 'dist', 'index.js');
const NODE_MODULES = path.join(__dirname, 'node_modules');

let serverProcess = null;
let shuttingDown = false;

if (!fs.existsSync(NODE_MODULES)) {
  // Container PROD không có NODE_ENV trong .env nên phải mặc định cài tối giản;
  // eslint/playwright/sharp chỉ cần cho máy dev và làm fail cài trên host yếu.
  const installCommand =
    process.env.NODE_ENV === 'development' ? 'npm install' : 'npm ci --omit=dev';
  console.log(`[Pterodactyl CLI] Chưa có node_modules, đang chạy "${installCommand}"...`);
  try {
    execSync(installCommand, { stdio: 'inherit', cwd: __dirname });
  } catch (err) {
    console.error('[Pterodactyl CLI] Cài dependency thất bại:', err.message);
  }
  if (!fs.existsSync(NODE_MODULES)) {
    console.error('[Pterodactyl CLI] Vẫn thiếu node_modules — xem lỗi phía trên, sửa xong gõ "start".');
  }
}

const isRunning = () => !!serverProcess && !serverProcess.killed;

function startServer() {
  if (isRunning()) {
    console.log('[Pterodactyl CLI] Server đang chạy, bỏ qua lệnh start.');
    return;
  }
  if (!fs.existsSync(APP_ENTRY)) {
    console.log('[Pterodactyl CLI] Chưa có bản build. Gõ "build" để tạo apps/server/dist.');
    return;
  }
  if (!fs.existsSync(NODE_MODULES)) {
    // Không spawn để rồi chết bằng MODULE_NOT_FOUND — báo rõ nguyên nhân.
    console.error('[Pterodactyl CLI] Thiếu node_modules. Chạy: npm ci --omit=dev');
    return;
  }
  serverProcess = spawn(process.execPath, [APP_ENTRY], {
    cwd: __dirname,
    env: process.env,
    stdio: 'inherit',
  });
  serverProcess.on('exit', (code, signal) => {
    serverProcess = null;
    if (shuttingDown) return;
    // EADDRINUSE thường do tiến trình cũ còn giữ cổng, nên chỉ báo rõ thay vì tự chạy lại vô hạn.
    console.log(`[Pterodactyl CLI] Server thoát (code=${code} signal=${signal}). Gõ "start" để chạy lại.`);
  });
  console.log(`[Pterodactyl CLI] Đã khởi động server (pid ${serverProcess.pid}).`);
}

function stopServer() {
  if (!isRunning()) {
    console.log('[Pterodactyl CLI] Không có server nào đang chạy.');
    return;
  }
  shuttingDown = true;
  serverProcess.kill('SIGTERM');
  serverProcess = null;
  setTimeout(() => {
    shuttingDown = false;
  }, 1500);
}

function runStep(command) {
  console.log(`[Executing]: ${command}`);
  execSync(command, { stdio: 'inherit', cwd: __dirname });
}

const commands = {
  help: () => {
    console.log('--- DANH SÁCH LỆNH ---');
    console.log('  start | stop | restart | status : điều khiển apps/server/dist');
    console.log('  build                           : npm run build (shared + server + web)');
    console.log('  deploy                          : git pull + npm ci + build + restart');
    console.log('  logs                            : 50 dòng log cuối của PM2 (nếu có)');
    console.log('  clear | exit                    : xoá màn hình | thoát container');
    console.log('  lệnh khác chuyển thẳng cho shell (VD: npm i lodash, git status)');
  },
  start: startServer,
  stop: stopServer,
  restart: () => {
    stopServer();
    setTimeout(startServer, 1200);
  },
  status: () => {
    console.log(isRunning() ? `Server đang chạy (pid ${serverProcess.pid}).` : 'Server đang dừng.');
  },
  build: () => runStep('npm run build'),
  deploy: () => {
    runStep('git pull --ff-only');
    runStep('npm ci');
    runStep('npm run build');
    stopServer();
    setTimeout(startServer, 1200);
  },
  logs: () => runStep('npx pm2 logs --lines 50 --nostream'),
  clear: () => console.clear(),
  exit: () => {
    stopServer();
    process.exit(0);
  },
};

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  prompt: 'banpick> ',
});

console.log('\n--- HỆ THỐNG ĐÃ SẴN SÀNG ---');
startServer();
rl.prompt();

rl.on('line', (line) => {
  const input = line.trim();
  if (input.length === 0) {
    rl.prompt();
    return;
  }
  const handler = commands[input.split(/\s+/)[0].toLowerCase()];
  try {
    if (handler) {
      handler();
    } else {
      runStep(input);
    }
  } catch (err) {
    console.error(`[Pterodactyl CLI] Lệnh "${input}" thất bại: ${err.message || 'lỗi không rõ'}`);
  }
  rl.prompt();
}).on('close', () => {
  stopServer();
  process.exit(0);
});

process.on('SIGTERM', () => {
  stopServer();
  process.exit(0);
});
