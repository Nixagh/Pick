import { config } from '../../config';
import { HttpError } from '../../utils/httpError';

const API_VERSION = '2.2.12';
const PACKAGE_ID = 'com.dragonest.pocket.google';
// Session sống ≥ ~21 phút nhưng có thể bị vô hiệu sớm hơn (~4 phút) → giữ ngắn.
const SESSION_TTL_MS = 3 * 60 * 1000;

interface Envelope {
  errno?: number;
  msg?: string;
  data?: any;
}

let session: { value: string; expiresAt: number } | null = null;
let loginInflight: Promise<string> | null = null;

const apiBase = (): string => {
  const base = config.gameApiBaseUrl;
  try {
    const parsed = new URL(base);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('protocol');
  } catch {
    throw new HttpError('Cấu hình API game không hợp lệ (GAME_API_BASE_URL)', 503, 'GAME_API_NOT_CONFIGURED');
  }
  return base.replace(/\/+$/, '');
};

const baseHeaders = (): Record<string, string> => ({
  version: API_VERSION,
  platform: 'android',
  isAbroad: '1',
  language: 'en',
  Accept: 'application/json',
});

const request = async (
  url: string,
  init: RequestInit,
  _stage: string,
): Promise<{ status: number; raw: string }> => {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, config.gameApiTimeoutMs);
  try {
    let res: Response;
    try {
      res = await fetch(url, { ...init, signal: controller.signal });
    } catch {
      if (timedOut) throw new HttpError('Game server phản hồi quá lâu', 504, 'GAME_API_TIMEOUT');
      throw new HttpError('Không kết nối được game server', 502, 'GAME_API_ERROR');
    }
    const raw = await res.text();
    return { status: res.status, raw };
  } finally {
    clearTimeout(timer);
  }
};

const parseJson = (raw: string, stage: string): any => {
  try {
    const doc = JSON.parse(raw);
    if (!doc || typeof doc !== 'object') throw new Error('shape');
    return doc;
  } catch {
    console.error(`[round-stats] Game API trả dữ liệu không phải JSON (${stage})`);
    throw new HttpError('Game server trả dữ liệu không hợp lệ', 502, 'GAME_API_ERROR');
  }
};

const login = async (): Promise<string> => {
  if (!config.gameApiUsername || !config.gameApiPassword) {
    const missing = [
      !config.gameApiUsername ? 'GAME_API_USERNAME' : '',
      !config.gameApiPassword ? 'GAME_API_PASSWORD' : '',
    ]
      .filter(Boolean)
      .join(', ');
    throw new HttpError(
      `Chưa cấu hình tài khoản game cho Round statistics (thiếu ${missing})`,
      503,
      'GAME_API_NOT_CONFIGURED',
    );
  }
  const body = JSON.stringify({
    channel: 'ly',
    pid: '',
    platform: 'android',
    version: API_VERSION,
    extraInfo: JSON.stringify({
      username: config.gameApiUsername,
      password: config.gameApiPassword,
      loginType: 0,
    }),
    LoginDetailRequest: {
      apkVersion: API_VERSION,
      brand: 'samsung',
      manufacturer: 'samsung',
      deviceId: process.env.GAME_API_DEVICE_ID || '',
      packageId: PACKAGE_ID,
    },
  });
  // Chỉ thử đúng 1 lượt để sai mật khẩu không đốt nhiều lần login (tránh khoá tài khoản).
  const { raw } = await request(
    `${apiBase()}/auth/login`,
    {
      method: 'POST',
      headers: { ...baseHeaders(), 'Content-Type': 'application/json; charset=utf-8' },
      body,
    },
    'login',
  );
  const doc = parseJson(raw, 'login') as Envelope;
  const token = doc?.errno === 200 ? doc.data?.session || doc.data?.token : null;
  if (!token) {
    console.error('[round-stats] Đăng nhập game API thất bại:', { errno: doc?.errno });
    throw new HttpError('Không đăng nhập được tài khoản game để tải round', 503, 'GAME_SESSION_FAILED');
  }
  session = { value: String(token), expiresAt: Date.now() + SESSION_TTL_MS };
  return session.value;
};

const ensureSession = async (force = false): Promise<string> => {
  if (!force && session && session.expiresAt > Date.now()) return session.value;
  if (!loginInflight) {
    loginInflight = login().finally(() => {
      loginInflight = null;
    });
  }
  return loginInflight;
};

const clearSession = (): void => {
  session = null;
};

const fetchCampInfo = async (
  pvpId: string,
): Promise<{ doc: any; raw: string; entries: any[] }> => {
  const url = `${apiBase()}/combat/campInfo?pvpId=${encodeURIComponent(pvpId)}&server=${encodeURIComponent(config.gameApiServer)}`;
  const { raw } = await request(url, { headers: baseHeaders() }, 'campInfo');
  const doc = parseJson(raw, 'campInfo') as Envelope;
  if (Number(doc.errno) === 10014) {
    throw new HttpError('Trận không thuộc game server hoặc tài khoản chưa mở khoá server này', 404, 'MATCH_NOT_FOUND');
  }
  if (Number(doc.errno) !== 200) {
    console.error('[round-stats] campInfo errno lỗi:', { errno: doc.errno });
    throw new HttpError('Game server trả lỗi khi lấy thông tin trận', 502, 'GAME_API_ERROR');
  }
  const data = doc.data;
  const entries = (Array.isArray(data) ? data : Object.values(data || {})).filter(
    (entry: any) => entry && typeof entry === 'object' && entry.pvpId,
  );
  if (entries.length === 0) {
    throw new HttpError('Không tìm thấy trận trên game server', 404, 'MATCH_NOT_FOUND');
  }
  return { doc, raw, entries };
};

const fetchRoundOnce = async (pvpId: string, timeSeconds: number): Promise<{ doc: Envelope; raw: string }> => {
  const token = await ensureSession();
  const url = `${apiBase()}/combat/round?pvpId=${encodeURIComponent(pvpId)}&server=${encodeURIComponent(config.gameApiServer)}&time=${timeSeconds}`;
  const { raw } = await request(url, { headers: { ...baseHeaders(), session: token } }, 'round');
  return { doc: parseJson(raw, 'round') as Envelope, raw };
};

const fetchRoundUrl = async (pvpId: string, timeSeconds: number): Promise<{ url: string; raw: string }> => {
  // time sai/thiếu khiến server sinh URL CDN theo ngày 1970 → 404; chặn ngay từ đầu.
  if (!Number.isFinite(timeSeconds) || timeSeconds <= 0) {
    throw new HttpError('Thiếu thời gian diễn ra trận để tải round', 502, 'GAME_API_ERROR');
  }
  let result = await fetchRoundOnce(pvpId, Math.trunc(timeSeconds));
  if (Number(result.doc.errno) === 10003) {
    // Session hết hạn/không hợp lệ: login lại đúng 1 lần rồi retry.
    clearSession();
    result = await fetchRoundOnce(pvpId, Math.trunc(timeSeconds));
  }
  const errno = Number(result.doc.errno);
  const url = typeof result.doc.data?.url === 'string' ? result.doc.data.url : '';
  if (errno === 200 && url) return { url, raw: result.raw };
  if (errno === 10003) {
    throw new HttpError('Phiên đăng nhập game không hợp lệ, thử lại sau ít phút', 503, 'GAME_SESSION_FAILED');
  }
  console.error('[round-stats] /combat/round thất bại:', { errno });
  throw new HttpError('Game server không trả liên kết dữ liệu round', 502, 'GAME_API_ERROR');
};

const fetchRoundFromCdn = async (url: string): Promise<{ doc: any; raw: string }> => {
  let parsed: URL;
  try {
    parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new Error('protocol');
  } catch {
    throw new HttpError('Liên kết dữ liệu round không hợp lệ', 502, 'ROUND_SOURCE_UNAVAILABLE');
  }
  const { status, raw } = await request(parsed.toString(), { headers: { Accept: 'application/json' } }, 'cdn');
  if (status !== 200) {
    console.error('[round-stats] CDN trả HTTP lỗi:', { status });
    throw new HttpError('Không tải được dữ liệu round từ CDN', 502, 'ROUND_SOURCE_UNAVAILABLE');
  }
  const doc = parseJson(raw, 'cdn');
  if (!Array.isArray(doc.PlayerRound)) {
    throw new HttpError('Dữ liệu round trả về không đúng định dạng', 502, 'ROUND_SOURCE_UNAVAILABLE');
  }
  return { doc, raw };
};

export const gameApiClient = {
  ensureSession,
  clearSession,
  fetchCampInfo,
  fetchRoundUrl,
  fetchRoundFromCdn,
  /** Chỉ dùng trong test để xoá cache session. */
  __resetForTests(): void {
    session = null;
    loginInflight = null;
  },
};
