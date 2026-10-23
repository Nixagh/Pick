#!/usr/bin/env node
/**
 * upload-clans.mjs
 * 
 * Đọc clans.json + file ảnh từ src/assets → encode base64 → POST /api/clans/bulk-upsert
 * 
 * Cách dùng:
 *   node scripts/upload-clans.mjs [SERVER_URL]
 * 
 * Mặc định SERVER_URL = http://localhost:3000
 * Ví dụ:
 *   node scripts/upload-clans.mjs http://localhost:3000
 *   node scripts/upload-clans.mjs https://my-production-server.com
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const SERVER_URL = process.argv[2] || 'http://localhost:3000';
const CLANS_JSON_PATH = path.resolve(__dirname, '../src/assets/clans.json');
const ASSETS_ROOT = path.resolve(__dirname, '../src/assets');

console.log(`\n🚀  Upload Clans Script`);
console.log(`   Server  : ${SERVER_URL}`);
console.log(`   JSON    : ${CLANS_JSON_PATH}`);
console.log(`   Assets  : ${ASSETS_ROOT}\n`);

// ── Helpers ───────────────────────────────────────────────────────────────────

function toBase64(filePath) {
  try {
    const buf = fs.readFileSync(filePath);
    return buf.toString('base64');
  } catch {
    return null;
  }
}

function resolveMime(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.webp') return 'image/webp';
  return 'image/png';
}

/**
 * Given a path string like "assets/races/Goblin.png" → resolve to absolute path
 * inside ASSETS_ROOT.
 */
function resolveAssetPath(imagePath) {
  if (!imagePath) return null;
  // Normalise: strip leading slashes/backslashes, convert backslashes to forward
  const normalised = imagePath.replace(/^[/\\]+/, '').replace(/\\/g, '/');
  return path.join(ASSETS_ROOT, '..', normalised); // src/ + assets/races/... 
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  if (!fs.existsSync(CLANS_JSON_PATH)) {
    console.error(`❌  clans.json not found at ${CLANS_JSON_PATH}`);
    process.exit(1);
  }

  const rawJson = JSON.parse(fs.readFileSync(CLANS_JSON_PATH, 'utf-8'));
  console.log(`📋  Found ${rawJson.length} clans in JSON\n`);

  const payload = [];
  let missing = 0;

  for (let idx = 0; idx < rawJson.length; idx++) {
    const entry = rawJson[idx];
    const absPath = resolveAssetPath(entry.image);
    const base64 = absPath ? toBase64(absPath) : null;
    const mime = absPath ? resolveMime(absPath) : 'image/png';

    if (!base64) {
      console.warn(`  ⚠️   [${entry.id}] image not found → ${absPath}`);
      missing++;
    } else {
      const kb = Math.round((base64.length * 3) / 4 / 1024);
      console.log(`  ✅  [${entry.id}] ${path.basename(absPath)} (${kb} KB)`);
    }

    payload.push({
      id: entry.id,
      name: entry.name,
      description: entry.description ?? '',
      imageBase64: base64 ?? undefined,
      imageMimeType: mime,
      order: idx,
    });
  }

  console.log(`\n📤  Uploading ${payload.length} clans to ${SERVER_URL}/api/clans/bulk-upsert ...`);

  try {
    const res = await fetch(`${SERVER_URL}/api/clans/bulk-upsert`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.ADMIN_TOKEN ? { 'x-admin-token': process.env.ADMIN_TOKEN } : {}),
      },
      body: JSON.stringify({ clans: payload }),
    });

    const data = await res.json();

    if (!res.ok) {
      console.error(`❌  Server returned ${res.status}:`, data);
      process.exit(1);
    }

    console.log(`\n✅  Upload complete!`);
    console.log(`   Upserted : ${data.upserted}`);
    if (missing > 0) {
      console.warn(`   Missing images: ${missing} (uploaded without image)`);
    }
  } catch (err) {
    console.error('\n❌  Network error:', err.message);
    console.error('   Make sure the server is running and reachable.');
    process.exit(1);
  }
}

main();
