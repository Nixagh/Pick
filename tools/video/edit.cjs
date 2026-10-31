'use strict';
const fsp = require('node:fs/promises');
const path = require('node:path');
const {
  parseArgs, value, list, bool, toSeconds, parseSize, ensureDir, runFfmpeg, probeMedia, probeDuration, formatSeconds,
} = require('./util.cjs');

const COLORS = {
  warm: 'eq=saturation=1.15:brightness=0.02:contrast=1.05',
  cool: 'eq=saturation=1.1:brightness=-0.02:contrast=1.05',
  pop: 'eq=saturation=1.35:contrast=1.12',
  flat: 'eq=saturation=0.9',
};

const HELP = `
Cắt / ghép / tua video bằng ffmpeg (nhị phân trong node_modules, không cần cài vào hệ thống).

Dùng:
  node tools/video/edit.cjs --in <file> [--in <file> ...] [options]
  npm run video:edit -- --in recordings/demo.mp4 --start 0:04 --end 0:22 --out clips/demo.mp4

Options:
  --in <file>          Input; lặp lại nhiều lần để ghép theo thứ tự
  --out <file|dir>     File xuất (.mp4/.webm/.mov) hoặc thư mục (mặc định: recordings)
  --name <tên>         Tên file xuất khi --out là thư mục (mặc định: edited-<timestamp>)
  --start <t>          Cắt từ (3 / 1:15 / 00:01:15). Khi ghép nhiều input, áp dụng cho từng input
  --end <t>            Cắt đến (mặc định: hết đoạn)
  --duration <t>       Thay cho --end
  --rate <x>           Tua: 2 = nhanh gấp đôi, 0.5 = chậm lại một nửa
  --fps <n>            Ép fps (mặc định 30)
  --width <n>          Đổi chiều rộng, giữ tỉ lệ
  --height <n>         Đổi chiều cao, giữ tỉ lệ
  --cover <s>          Fade đậm/dần đầu-cuối, s = số giây (mặc định tắt)
  --color <preset>     Chỉnh màu nhẹ: warm / cool / pop / flat
  --audio              Giữ âm thanh (video Playwright quay ra vốn không có tiếng)
  --copy               Chỉ cắt, không đổi mã (nhanh, 1 input, bỏ qua các tuỳ chọn khác)
  --help               Xem hướng dẫn
`.trim();

main().catch((error) => {
  console.error(`\n[edit] ${error.message}`);
  process.exit(1);
});

async function main() {
  const { flags } = parseArgs(process.argv.slice(2));
  if (bool(flags, 'help')) {
    console.log(HELP);
    return;
  }

  const inputs = list(flags, 'in').map((file) => path.resolve(String(file)));
  if (!inputs.length) throw new Error('Thiếu --in. Dùng: node tools/video/edit.cjs --in recordings/demo.mp4 --start 3 --end 20');

  const out = await resolveTarget(flags);
  await ensureDir(path.dirname(out));

  const start = toSeconds(value(flags, 'start', 0), 0);
  const duration = toSeconds(value(flags, 'duration'), null);
  const end = duration !== null ? start + duration : toSeconds(value(flags, 'end'), null);
  const rate = Number(value(flags, 'rate', 1));

  if (bool(flags, 'copy')) {
    await copyTrim(inputs, out, start, end);
    return report(out, inputs.length);
  }

  const plan = {
    start,
    end,
    rate,
    fps: Number(value(flags, 'fps', 30)),
    color: colorFilter(flags),
    cover: toSeconds(value(flags, 'cover'), 0),
    audio: bool(flags, 'audio'),
  };

  plan.sources = await Promise.all(inputs.map(probeMedia));
  plan.target = targetFrame(flags, plan.sources);

  const args = [];
  for (const file of inputs) args.push('-i', file);
  args.push('-filter_complex', buildFilterGraph(inputs.length, plan));
  args.push('-map', '[outv]', '-r', String(plan.fps), ...videoCodec(out));
  if (plan.audio) args.push('-map', '[outa]', '-c:a', 'aac', '-b:a', '160k');
  else args.push('-an');
  args.push(out);

  await runFfmpeg(args);
  await report(out, inputs.length);
}

async function copyTrim(inputs, out, start, end) {
  if (inputs.length > 1) throw new Error('--copy chỉ dùng cho 1 input (ghép file buộc phải đổi mã).');
  const args = [];
  if (start > 0) args.push('-ss', String(num(start)));
  if (end !== null) args.push('-to', String(num(end)));
  await runFfmpeg([...args, '-i', inputs[0], '-c', 'copy', out]);
}

function buildFilterGraph(count, plan) {
  const videoLabels = [];
  const audioLabels = [];
  const graph = [];

  for (let index = 0; index < count; index++) {
    const chain = trimChain(plan);
    if (plan.rate !== 1) chain.push(`setpts=${num(1 / plan.rate)}*PTS`);
    chain.push(`fps=${plan.fps}`);
    if (plan.target) {
      const { width, height } = plan.target;
      chain.push(`scale=${width}:${height}:force_original_aspect_ratio=decrease`, `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2`);
    }
    if (plan.color) chain.push(plan.color);
    chain.push(...fadeChain(index, plan));
    chain.push('setsar=1', 'format=yuv420p');
    graph.push(`[${index}:v]${chain.join(',')}${'[v' + index + ']'}`);
    videoLabels.push(`[v${index}]`);

    if (plan.audio) {
      const audio = trimChain(plan, 'a');
      if (plan.rate !== 1) audio.push(...atempoChain(plan.rate));
      audio.push('aresample=async=1:first_pts=0');
      graph.push(`[${index}:a]${audio.join(',')}[a${index}]`);
      audioLabels.push(`[a${index}]`);
    }
  }

  if (count > 1) graph.push(`${videoLabels.join('')}concat=n=${count}:v=1:a=0[outv]`);
  else graph.push(`${videoLabels.join('')}null[outv]`);

  if (plan.audio) {
    if (count > 1) graph.push(`${audioLabels.join('')}concat=n=${count}:v=0:a=1[outa]`);
    else graph.push(`${audioLabels.join('')}anull[outa]`);
  }

  return graph.join(';');
}

function trimChain(plan, kind = 'v') {
  const chain = [];
  const name = kind === 'a' ? 'atrim' : 'trim';
  if (plan.start > 0) chain.push(`${name}=start=${num(plan.start)}`);
  if (plan.end !== null) chain.push(`${name}=end=${num(plan.end)}`);
  if (chain.length) chain.push(kind === 'a' ? 'asetpts=PTS-STARTPTS' : 'setpts=PTS-STARTPTS');
  return chain;
}

function fadeChain(index, plan) {
  if (!plan.cover) return [];
  const count = plan.sources.length;
  const edge = num(Math.min(plan.cover, 1));
  const chain = [];
  // mỗi input có timeline riêng trước khi concat: fade in ở clip đầu, fade out ở clip cuối
  if (index === 0) chain.push(`fade=t=in:st=0:d=${edge}`);
  const span = segmentSeconds(index, plan);
  if (index === count - 1 && span !== null) {
    chain.push(`fade=t=out:st=${num(Math.max(0, span / plan.rate - edge))}:d=${edge}`);
  }
  return chain;
}

function segmentSeconds(index, plan) {
  const total = plan.sources[index]?.seconds;
  if (total === null || total === undefined) return null;
  const stop = plan.end ?? total;
  return Math.max(0, stop - plan.start);
}

// Khung hình chung cho toàn bộ output: theo --size/--width/--height, hoặc lấy từ clip đầu khi ghép
function targetFrame(flags, sources) {
  const first = sources[0];
  if (!first?.width || !first?.height) {
    if (sources.length > 1) throw new Error('Không đọc được kích thước video để ghép.');
    return null;
  }
  const size = flags.size ? parseSize(value(flags, 'size')) : null;
  const width = size?.width ?? (flags.width ? Number(value(flags, 'width')) : null);
  const height = size?.height ?? (flags.height ? Number(value(flags, 'height')) : null);
  if (!width && !height) return sources.length > 1 ? { width: even(first.width), height: even(first.height) } : null;
  if (width && height) return { width: even(width), height: even(height) };
  if (width) return { width: even(width), height: even((width * first.height) / first.width) };
  return { width: even((height * first.width) / first.height), height: even(height) };
}

function even(px) {
  return Math.max(2, Math.round(px / 2) * 2);
}

function colorFilter(flags) {
  const preset = value(flags, 'color');
  if (!preset) return null;
  const filter = COLORS[String(preset)];
  if (!filter) throw new Error(`--color không nhận "${preset}". Giá trị: ${Object.keys(COLORS).join(' / ')}`);
  return filter;
}

function videoCodec(out) {
  if (/\.webm$/i.test(out)) return ['-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '30'];
  const base = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p'];
  return /\.(mp4|mov|m4v)$/i.test(out) ? [...base, '-movflags', '+faststart'] : base;
}

async function resolveTarget(flags) {
  const out = path.resolve(String(value(flags, 'out', 'recordings')));
  if (path.extname(out)) return out;
  const name = value(flags, 'name', `edited-${stamp()}`);
  return path.join(out, `${name}.mp4`);
}

async function report(out, count) {
  const { size } = await fsp.stat(out);
  console.log(`[edit] ${count} input -> ${out}`);
  console.log(`[edit] ${(size / 1048576).toFixed(1)} MB, ${formatSeconds(await probeDuration(out))}`);
}

function num(input) {
  return Number(Number(input).toFixed(3));
}

// atempo chỉ nhận 0.5–2, nên tua mạnh phải nối nhiều bậc
function atempoChain(rate) {
  const steps = [];
  let rest = rate;
  while (rest < 0.5) {
    steps.push('atempo=0.5');
    rest /= 0.5;
  }
  while (rest > 2) {
    steps.push('atempo=2');
    rest /= 2;
  }
  steps.push(`atempo=${num(rest)}`);
  return steps;
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
}
