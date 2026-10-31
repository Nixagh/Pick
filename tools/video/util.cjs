'use strict';
const { spawn } = require('node:child_process');
const fsp = require('node:fs/promises');
const path = require('node:path');
const ffmpegPath = require('ffmpeg-static');

function parseArgs(argv) {
  const flags = {};
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) {
      rest.push(arg);
      continue;
    }
    const body = arg.slice(2);
    const eq = body.indexOf('=');
    if (eq >= 0) {
      push(flags, body.slice(0, eq), body.slice(eq + 1));
      continue;
    }
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) push(flags, body, true);
    else {
      push(flags, body, next);
      i++;
    }
  }
  return { flags, rest };
}

function push(flags, key, val) {
  if (!(key in flags)) {
    flags[key] = val;
    return;
  }
  flags[key] = Array.isArray(flags[key]) ? [...flags[key], val] : [flags[key], val];
}

function value(flags, key, fallback) {
  const val = flags[key];
  if (val === undefined || val === true) return fallback;
  return Array.isArray(val) ? val[val.length - 1] : val;
}

function list(flags, key) {
  const val = flags[key];
  if (val === undefined || val === true) return [];
  return Array.isArray(val) ? val : [val];
}

function bool(flags, key) {
  return flags[key] === true || flags[key] === 'true';
}

function toSeconds(input, fallback) {
  if (input === undefined || input === true || input === '') return fallback;
  const text = String(input).trim();
  const parts = text.split(':').map((part) => Number(part));
  if (parts.some((n) => Number.isNaN(n))) throw new Error(`Thời gian không hợp lệ: "${text}" (dùng 12, 75.5 hoặc 00:01:15)`);
  return parts.reduce((total, part) => total * 60 + part, 0);
}

function parseSize(input, fallback) {
  const [w, h] = String(input || fallback).toLowerCase().split(/x|,/).map(Number);
  if (!w || !h) throw new Error(`Kích thước không hợp lệ: "${input}" (dùng 1280x720)`);
  return { width: Math.round(w), height: Math.round(h) };
}

async function ensureDir(dir) {
  await fsp.mkdir(dir, { recursive: true });
  return dir;
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg thoát với mã ${code}`));
    });
  });
}

// bản có log để đọc số đo (loudness, stream) từ stderr
function runFfmpegCapture(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, ['-hide_banner', ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('error', reject);
    child.on('exit', (code) => (code === 0 ? resolve(stderr) : reject(new Error(`ffmpeg thoát với mã ${code}`))));
  });
}

async function probeMedia(file) {
  return new Promise((resolve) => {
    const child = spawn(ffmpegPath, ['-hide_banner', '-i', file], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('error', () => resolve({ seconds: null, width: null, height: null }));
    child.on('exit', () => {
      const duration = /Duration:\s(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
      const video = /Video:.*?\D(\d{2,5})x(\d{2,5})/.exec(stderr);
      resolve({
        seconds: duration ? Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3]) : null,
        width: video ? Number(video[1]) : null,
        height: video ? Number(video[2]) : null,
      });
    });
  });
}

async function probeDuration(file) {
  return (await probeMedia(file)).seconds;
}

function formatSeconds(seconds) {
  if (seconds === null || seconds === undefined) return '?';
  const total = Math.round(seconds * 100) / 100;
  return `${total.toFixed(2)}s`;
}

module.exports = {
  ffmpegPath,
  parseArgs,
  value,
  list,
  bool,
  toSeconds,
  parseSize,
  ensureDir,
  runFfmpeg,
  runFfmpegCapture,
  probeMedia,
  probeDuration,
  formatSeconds,
};
