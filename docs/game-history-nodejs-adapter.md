# Adapter Node.js — API lịch sử trận đấu (Pocket Dragonest 2.2.11)

Tài liệu mô tả cách xây dựng một adapter Node.js cho luồng:

```
gameId
  → POST /combat/camp          (lấy danh sách trận gần nhất)
  → GET  /combat/campInfo      (lấy chi tiết một trận theo pvpId)
  → trích xuất bảng xếp hạng   (rank của từng người chơi trong trận)
```

**Nguyên tắc thiết kế:** adapter **giữ nguyên toàn bộ payload gốc** (`raw`) từ upstream; chỉ tạo thêm một lớp dữ liệu đã chuẩn hoá (`ranking`) cho phía server dùng. Không xoá field nào khỏi dữ liệu gốc.

> **Cập nhật 2026-10-25:** app banpick **không dùng adapter trung gian** nữa. Server gọi thẳng
> `POST /combat/camp` rồi `GET /combat/campInfo` (mục 6) để lấy trận đầu tiên và chi tiết thứ hạng.
> Các mục 1–10 giữ lại làm tài liệu tham khảo về upstream và cách dựng adapter; mục 11 mô tả luồng
> đã triển khai trong app.

- Thời điểm kiểm chứng: **2026-10-25**
- Phiên bản app tham chiếu: **2.2.11**
- Node.js khuyến nghị: **>= 18** (dùng `fetch` built-in) hoặc dùng `axios`

---

## 1. Kiến trúc adapter

```
┌──────────────────┐     ┌──────────────────────────┐     ┌─────────────────────┐
│  Client/Server   │────▶│  Adapter API (Node.js)    │────▶│  Upstream game API  │
│  của bạn         │◀────│  Express route + service  │◀────│  zzb-server...      │
└──────────────────┘     └──────────────────────────┘     └─────────────────────┘
                                  │
                                  ├─ giữ full `raw` (envelope + từng item)
                                  └─ trả thêm `ranking` đã chuẩn hoá
```

Các lớp:

| Lớp | File gợi ý | Trách nhiệm |
|---|---|---|
| Config | `src/config.js` | host, server, version, timeout, TTL cache |
| Upstream client | `src/upstream/gameApi.js` | gọi HTTP, kiểm tra `errno`, retry, timeout |
| Service | `src/services/matchHistory.js` | phân trang, lấy chi tiết, trích ranking, cache |
| HTTP routes | `src/routes/matches.js` | validate input, expose API nội bộ |

---

## 2. Thông tin upstream

### 2.1. Base URL

Host production hiện tại:

```
http://zzb-server2023.dragonest.com
```

Host này lấy từ danh sách môi trường:

```
GET http://zzb-abroad-hk-dl.dragonest.com/version/server_env_url
→ data[] có label "正式服", url "https://zzb-server2023.dragonest.com"
```

Nên cấu hình host qua biến môi trường và **không cho client tự truyền URL**:

```env
GAME_API_BASE_URL=http://zzb-server2023.dragonest.com
GAME_API_SERVER=global
GAME_API_LANGUAGE=en
GAME_API_VERSION=2.2.11
```

> Ghi chú HTTPS: gọi `http://` đã kiểm chứng là được và không cần client certificate.
> Gọi `https://` tới host này yêu cầu **mutual TLS** (client certificate). App bundle
> `assets/client.bks` + `assets/ca.bks` với mật khẩu `longyuan`. Node muốn dùng HTTPS
> phải chuyển các keystore này sang PEM (`client.key`, `client.crt`, `ca.crt`) rồi cấu
> hình `https.Agent` (xem mục 9.3). Trong môi trường nội bộ, nếu buộc phải dùng HTTP,
> hãy đảm bảo đường truyền nằm trong mạng tin cậy.

### 2.2. Header

App gửi các header sau ([x9/c.java:238](../work/jadx_out/sources/x9/c.java#L238)):

| Header | Giá trị | Ghi chú |
|---|---|---|
| `version` | `2.2.11` | phiên bản app |
| `language` | `en` | ngôn ngữ |
| `gameSerialNo` | — | app lấy từ thiết bị; **không bắt buộc** khi test |
| `isAbroad` | `1` | bản quốc tế |
| `session` | có thể rỗng | auth chính của app; **không bắt buộc** cho 2 endpoint dưới |
| `Authorization` | có thể rỗng | app dùng `openToken`; **không bắt buộc** cho 2 endpoint dưới |
| `Content-Type` | `application/json; charset=utf-8` | chỉ khi có body |

> Đã kiểm tra: cả `/combat/camp` và `/combat/campInfo` trả dữ liệu khi **không** gửi
> `session`/`Authorization`. Tuy nhiên đây là API không chính thức, có thể thay đổi;
> adapter vẫn nên cho phép override 2 header này qua env nếu upstream bật auth lại.

### 2.3. Envelope chung

Mọi response đều có dạng:

```json
{
  "errno": 200,
  "msg": "",
  "data": [],
  "traceId": "..."
}
```

- `errno === 200`: thành công.
- `errno === 10014`: gameId chưa vào game server / sai `server`.
- `errno` khác: lỗi nghiệp vụ, đọc `msg`.
- `pvpId` không tồn tại: upstream vẫn trả `errno: 200` với `data: []`.

### 2.4. Endpoint cần dùng

| # | Method | Path | Query | Body | Auth |
|---|---|---|---|---|---|
| 1 | `POST` | `/combat/camp` | `server`, `mode`, `time` | `{"gameId":"..."}` | không |
| 2 | `GET` | `/combat/campInfo` | `pvpId`, `server` | — | không |

Code tham chiếu:

- Path: [x9/j.java:61](../work/jadx_out/sources/x9/j.java#L61) (`/combat/camp`), [x9/j.java:81](../work/jadx_out/sources/x9/j.java#L81) (`/combat/campInfo`).
- Hàm gọi: [x9/k.java:1126](../work/jadx_out/sources/x9/k.java#L1126) (`h1` — camp), [x9/k.java:1199](../work/jadx_out/sources/x9/k.java#L1199) (`j2` — campInfo).
- Hàm `rank/gamerRank` (BXH toàn server, không thuộc luồng này): [x9/k.java:1257](../work/jadx_out/sources/x9/k.java#L1257), path [x9/j.java:107](../work/jadx_out/sources/x9/j.java#L107).

### 2.5. Mode

| `mode` | Chế độ |
|---|---|
| `1` | Solo (mặc định trong app) |
| `6` | Double |
| `16` | Group |
| `7` | Ba người / custom |

Mapping lấy từ UI: [MainRecordFragment.java:847](../work/jadx_out/sources/com/ilong/autochesstools/fragment/record/MainRecordFragment.java#L847).

### 2.6. Phân trang

`/combat/camp` trả **tối đa 20 trận/trang**.

- Trang đầu: `time=` (rỗng).
- Trang tiếp: `time=<time của item cuối trang trước>` (Unix giây).
- Đã kiểm tra: 2 trang liên tiếp không trùng `pvpId`.

### 2.7. Ví dụ request thật

```bash
# Danh sách trận solo
curl -sS -X POST \
  "http://zzb-server2023.dragonest.com/combat/camp?server=global&mode=1&time=" \
  -H "Content-Type: application/json; charset=utf-8" \
  -H "version: 2.2.11" \
  -H "language: en" \
  -H "isAbroad: 1" \
  -d '{"gameId":"GXVKZH"}'

# Chi tiết trận
curl -sS \
  "http://zzb-server2023.dragonest.com/combat/campInfo?pvpId=5a6c9f182f9e86b2856b6159bf2faeb6&server=global" \
  -H "version: 2.2.11" -H "language: en" -H "isAbroad: 1"
```

---

## 3. Luồng xử lý trong adapter

```text
GET /api/players/:gameId/matches
  └─ getRecentMatches()
       ├─ POST /combat/camp (lặp trang nếu limit > 20)
       ├─ dedupe theo pvpId
       └─ trả matches (full) + raw pages

GET /api/matches/:pvpId
  └─ getMatchDetail()
       ├─ GET /combat/campInfo
       └─ trả players (full) + raw + ranking

GET /api/matches/:pvpId/ranking
  └─ getMatchRanking()
       └─ ranking (đã chuẩn hoá) + raw

GET /api/players/:gameId/latest-match
  └─ getLatestMatchWithRanking()
       ├─ lấy danh sách (20 trận gần nhất)
       ├─ chọn trận có time lớn nhất
       ├─ lấy chi tiết trận đó
       └─ trả match summary + players (full) + ranking + raw
```

---

## 4. Cấu trúc dữ liệu upstream

### 4.1. Item trong `/combat/camp` và `/combat/campInfo`

Hai endpoint trả **cùng schema cho mỗi người chơi**:

| Field | Kiểu | Ý nghĩa |
|---|---|---|
| `pvpId` | string | ID trận, 32 ký tự hex, dùng chung cho mọi người |
| `id` | string | gameId người chơi |
| `usrName` | string | tên hiển thị |
| `headPic` | string | URL avatar |
| `rank` | int | thứ hạng chung cuộc |
| `winType` | int | `1` = top 1/thắng, `0` = thua (quan sát thực tế) |
| `death` | string | `"true"` = đã bị loại, `"false"` = còn sống |
| `hp` | int | máu còn lại |
| `cup` | int | cup/điểm rank |
| `chessPlayer` | int | ID linh thú (little legend) |
| `chessPlayerLvl` | int | level linh thú |
| `chessList` | int[] | đội hình, mã hoá `chessId * 1000 + star * 100` (2 chữ số cuối quan sát luôn là `00`) |
| `chess` | int[] | danh sách ID quân cờ |
| `relation` | string | chuỗi `bondId=count&bondId=count...` |
| `round` | int | số round người chơi đã chơi |
| `winRound` | int | số round thắng |
| `failRound` | int | số round thua |
| `drawRound` | int | số round hoà |
| `killNum` | int | số kill (mode 1 quan sát luôn 0) |
| `surviveTime` | int | thời gian sống (giây) |
| `money` | int | vàng |
| `totalValue` | int | tổng giá trị đội hình |
| `time` | int | Unix timestamp (giây) |
| `mode` | int | chế độ chơi |

### 4.2. Giải mã `chessList`

Theo [BattleStatisticsActivity.java:516](../work/jadx_out/sources/com/ilong/autochesstools/act/record/BattleStatisticsActivity.java#L516):

```text
chessId = encoded / 1000
star    = (encoded % 1000) / 100
```

Ví dụ: `1089200` → `chessId: 1089`, `star: 2`.

### 4.3. Giải mã `relation`

Ví dụ: `"108=1&202=1&215=2"` → 3 bond:

```json
[
  { "id": 108, "count": 1 },
  { "id": 202, "count": 1 },
  { "id": 215, "count": 2 }
]
```

Tên bond cần map với config local của game ([ja/d1.java:281](../work/jadx_out/sources/ja/d1.java#L281)); adapter chỉ giữ ID/count.

### 4.4. Response mẫu thực tế

`GET /combat/campInfo?pvpId=5a6c9f182f9e86b2856b6159bf2faeb6&server=global`:

```json
{
  "errno": 200,
  "msg": "",
  "data": [
    {
      "pvpId": "5a6c9f182f9e86b2856b6159bf2faeb6",
      "rank": 8,
      "winType": 0,
      "id": "GXVKZH",
      "usrName": "Zunmeaux",
      "headPic": "https://open-dl.dragonest.com/static/headicon/headicon_21801.png",
      "chessPlayer": 10305,
      "chessList": [1089200, 1027200, 1024200, 1073100, 1050100, 1024300, 1022200, 1022100],
      "round": 24,
      "winRound": 11,
      "failRound": 13,
      "drawRound": 0,
      "killNum": 0,
      "surviveTime": 1556,
      "hp": 0,
      "chessPlayerLvl": 8,
      "death": "true",
      "time": 1792884104,
      "cup": 36,
      "chess": [1024, 1089, 1073, 1027, 1050, 1022],
      "relation": "108=1&202=1&215=2",
      "money": 257,
      "totalValue": 62,
      "mode": 1
    }
  ],
  "traceId": "..."
}
```

Trong trận này có 8 người, `data` chứa cả 8 item với `rank` từ 1 đến 8.

---

## 5. Thiết kế response của adapter

### 5.1. Nguyên tắc giữ full dữ liệu

Mỗi response nội bộ gồm 3 nhóm:

| Nhóm | Nội dung | Mục đích |
|---|---|---|
| `raw` | nguyên envelope upstream (`errno`, `msg`, `data`, `traceId`) | không mất dữ liệu, dễ debug, chịu được upstream thêm field |
| `matches` / `players` | từng item **nguyên vẹn** từ `raw.data` | server tự lọc field nếu cần |
| `ranking` | dữ liệu đã chuẩn hoá, chỉ các field cần cho xếp hạng | dùng trực tiếp |

> `raw` chỉ dùng phía server để debug/đối chiếu; khi app banpick trả dữ liệu ra FE thì bỏ `raw`,
> chỉ giữ phần đã chuẩn hoá (mục 11.3).

### 5.2. API nội bộ

| Method | Route | Mô tả |
|---|---|---|
| `GET` | `/api/players/:gameId/matches?mode=1&limit=10&server=global` | danh sách trận gần nhất (full) |
| `GET` | `/api/matches/:pvpId` | chi tiết trận (full players + ranking) |
| `GET` | `/api/matches/:pvpId/ranking` | chỉ bảng xếp hạng + raw |
| `GET` | `/api/players/:gameId/latest-match?mode=1` | trận mới nhất + chi tiết + ranking |

> Các route nội bộ trên **không yêu cầu header xác thực**: không cần `Authorization`, `Cookie`,
> `session` hay `x-admin-token`. Chỉ cần path/query; body (nếu có) dùng
> `Content-Type: application/json`. Adapter tự dựng header cho upstream từ env (mục 2.2/6.2).

---

## 6. Code Node.js (native fetch, ESM)

Cấu trúc thư mục:

```text
src/
├── config.js
├── upstream/
│   └── gameApi.js
├── services/
│   └── matchHistory.js
├── routes/
│   └── matches.js
└── server.js
```

`package.json` tối thiểu:

```json
{
  "type": "module",
  "engines": { "node": ">=18" },
  "dependencies": {
    "express": "^4.21.0"
  }
}
```

### 6.1. `src/config.js`

```js
export const config = {
  baseUrl: (process.env.GAME_API_BASE_URL ?? 'http://zzb-server2023.dragonest.com').replace(/\/+$/, ''),
  server: process.env.GAME_API_SERVER ?? 'global',
  language: process.env.GAME_API_LANGUAGE ?? 'en',
  version: process.env.GAME_API_VERSION ?? '2.2.11',
  timeoutMs: Number(process.env.GAME_API_TIMEOUT_MS ?? 10_000),
  retries: Number(process.env.GAME_API_RETRIES ?? 1),
  cache: {
    listTtlMs: Number(process.env.GAME_API_LIST_TTL_MS ?? 30_000),
    detailTtlMs: Number(process.env.GAME_API_DETAIL_TTL_MS ?? 86_400_000),
  },
};
```

### 6.2. `src/upstream/gameApi.js`

```js
import { config } from '../config.js';

export class GameApiError extends Error {
  constructor(message, { code, status, errno, traceId, body } = {}) {
    super(message);
    this.name = 'GameApiError';
    this.code = code ?? 'UPSTREAM_ERROR';
    this.status = status ?? null;
    this.errno = errno ?? null;
    this.traceId = traceId ?? null;
    this.body = body ?? null;
  }
}

function buildHeaders(hasBody) {
  const headers = {
    version: config.version,
    language: config.language,
    isAbroad: '1',
    Accept: 'application/json',
    ...(hasBody ? { 'Content-Type': 'application/json; charset=utf-8' } : {}),
  };

  // Không bắt buộc cho 2 endpoint hiện tại; để sẵn nếu upstream bật auth lại.
  if (process.env.GAME_API_SESSION) headers.session = process.env.GAME_API_SESSION;
  if (process.env.GAME_API_AUTHORIZATION) headers.Authorization = process.env.GAME_API_AUTHORIZATION;

  return headers;
}

function buildUrl(path, query = {}) {
  const url = new URL(path, config.baseUrl);
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null) {
      url.searchParams.set(key, String(value));
    }
  }
  return url;
}

async function requestOnce(path, { method = 'GET', query, body } = {}) {
  const url = buildUrl(path, query);
  const hasBody = body !== undefined;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);

  let response;
  try {
    response = await fetch(url, {
      method,
      headers: buildHeaders(hasBody),
      body: hasBody ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new GameApiError(`Upstream timeout sau ${config.timeoutMs}ms`, { code: 'TIMEOUT' });
    }
    throw new GameApiError(`Không kết nối được upstream: ${error.message}`, { code: 'NETWORK' });
  } finally {
    clearTimeout(timer);
  }

  const text = await response.text();
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new GameApiError(`Upstream trả về non-JSON (HTTP ${response.status})`, {
      code: 'INVALID_RESPONSE',
      status: response.status,
      body: text.slice(0, 500),
    });
  }

  if (!response.ok) {
    throw new GameApiError(`Upstream HTTP ${response.status}`, {
      code: 'UPSTREAM_HTTP_ERROR',
      status: response.status,
      errno: payload?.errno ?? null,
      traceId: payload?.traceId ?? null,
      body: payload,
    });
  }

  if (payload?.errno !== 200) {
    throw new GameApiError(payload?.msg || `Upstream errno ${payload?.errno}`, {
      code: 'UPSTREAM_BUSINESS_ERROR',
      status: response.status,
      errno: payload?.errno ?? null,
      traceId: payload?.traceId ?? null,
      body: payload,
    });
  }

  return payload; // giữ nguyên envelope gốc
}

export async function upstreamRequest(path, options) {
  let lastError;

  for (let attempt = 0; attempt <= config.retries; attempt += 1) {
    try {
      return await requestOnce(path, options);
    } catch (error) {
      lastError = error;
      const retryable =
        error.code === 'TIMEOUT' ||
        error.code === 'NETWORK' ||
        error.status === 429 ||
        (error.status !== null && error.status >= 500);

      if (!retryable || attempt === config.retries) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
    }
  }

  throw lastError;
}

export function fetchMatchList({ gameId, mode = 1, cursor = '', server = config.server }) {
  return upstreamRequest('/combat/camp', {
    method: 'POST',
    query: { server, mode, time: cursor },
    body: { gameId },
  });
}

export function fetchMatchDetail({ pvpId, server = config.server }) {
  return upstreamRequest('/combat/campInfo', {
    method: 'GET',
    query: { pvpId, server },
  });
}
```

### 6.3. `src/services/matchHistory.js`

```js
import { config } from '../config.js';
import { fetchMatchDetail, fetchMatchList } from '../upstream/gameApi.js';

const GAME_ID_RE = /^[A-Za-z0-9_]{4,16}$/;
const PVP_ID_RE = /^[a-f0-9]{32}$/i;
const SERVER_RE = /^[A-Za-z0-9_-]{1,32}$/;
const VALID_MODES = new Set([1, 6, 7, 16]);

export class InputError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'InputError';
    this.code = code;
  }
}

export class NotFoundError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'NotFoundError';
    this.code = code;
  }
}

function assertGameId(gameId) {
  if (typeof gameId !== 'string' || !GAME_ID_RE.test(gameId)) {
    throw new InputError('INVALID_GAME_ID', 'gameId không hợp lệ');
  }
}

function assertPvpId(pvpId) {
  if (typeof pvpId !== 'string' || !PVP_ID_RE.test(pvpId)) {
    throw new InputError('INVALID_PVP_ID', 'pvpId phải là 32 ký tự hex');
  }
}

function assertServer(server) {
  if (typeof server !== 'string' || !SERVER_RE.test(server)) {
    throw new InputError('INVALID_SERVER', 'server không hợp lệ');
  }
}

function assertMode(mode) {
  if (!VALID_MODES.has(mode)) {
    throw new InputError('INVALID_MODE', 'mode phải là 1, 6, 7 hoặc 16');
  }
}

// ---------------------------------------------------------------------------
// Cache in-memory (1 instance). Production nhiều instance nên dùng Redis.
// ---------------------------------------------------------------------------
const memoryCache = new Map();

function withCache(key, ttlMs, loader) {
  const hit = memoryCache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.value;
  if (hit) memoryCache.delete(key);

  const pending = loader();
  memoryCache.set(key, { expiresAt: Date.now() + ttlMs, value: pending });
  pending.catch(() => memoryCache.delete(key));
  return pending;
}

// ---------------------------------------------------------------------------
// Chuẩn hoá
// ---------------------------------------------------------------------------
export function decodeChessEntry(value) {
  const encoded = Number(value);
  if (!Number.isFinite(encoded)) return { raw: value };
  return {
    chessId: Math.trunc(encoded / 1000),
    star: Math.trunc((encoded % 1000) / 100),
    raw: encoded,
  };
}

export function decodeRelation(relation) {
  if (typeof relation !== 'string' || relation.length === 0) return [];

  return relation.split('&').flatMap((pair) => {
    const [id, count] = pair.split('=');
    const numericId = Number(id);
    const numericCount = Number(count);
    if (!Number.isFinite(numericId) || !Number.isFinite(numericCount)) return [];
    return [{ id: numericId, count: numericCount }];
  });
}

function toIsoString(unixSeconds) {
  const value = Number(unixSeconds);
  return Number.isFinite(value) ? new Date(value * 1000).toISOString() : null;
}

export function extractRanking(players) {
  if (!Array.isArray(players)) return [];

  return [...players]
    .sort((a, b) => Number(a.rank) - Number(b.rank))
    .map((player) => {
      const lineup = Array.isArray(player.chessList) ? player.chessList : [];

      return {
        rank: Number(player.rank),
        gameId: player.id ?? null,
        name: player.usrName ?? null,
        avatar: player.headPic ?? null,
        isWinner: Number(player.winType) === 1,
        eliminated: String(player.death) === 'true',
        hp: Number(player.hp ?? 0),
        cup: Number(player.cup ?? 0),
        playedRounds: Number(player.round ?? 0),
        rounds: {
          win: Number(player.winRound ?? 0),
          lose: Number(player.failRound ?? 0),
          draw: Number(player.drawRound ?? 0),
        },
        surviveSeconds: Number(player.surviveTime ?? 0),
        littleLegend: {
          id: Number(player.chessPlayer ?? 0),
          level: Number(player.chessPlayerLvl ?? 0),
        },
        lineup: lineup.map(decodeChessEntry),
        synergies: decodeRelation(player.relation),
        totalValue: Number(player.totalValue ?? 0),
        gold: Number(player.money ?? 0),
        playedAt: toIsoString(player.time),
        mode: Number(player.mode ?? 0),
      };
    });
}

// ---------------------------------------------------------------------------
// Lấy danh sách trận gần nhất
// ---------------------------------------------------------------------------
export async function getRecentMatches({ gameId, mode = 1, limit = 10, server = config.server }) {
  assertGameId(gameId);
  assertMode(mode);
  assertServer(server);

  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new InputError('INVALID_LIMIT', 'limit phải là số nguyên từ 1 đến 100');
  }

  const cacheKey = `list:${server}:${gameId}:${mode}:${limit}`;
  return withCache(cacheKey, config.cache.listTtlMs, async () => {
    const rawPages = [];
    const matches = [];
    const seen = new Set();
    let cursor = '';

    while (matches.length < limit) {
      const raw = await fetchMatchList({ gameId, mode, cursor, server });
      rawPages.push(raw);

      const items = Array.isArray(raw.data) ? raw.data : [];
      if (items.length === 0) break;

      for (const item of items) {
        if (matches.length >= limit) break;
        const pvpId = item?.pvpId;
        if (!pvpId || seen.has(pvpId)) continue;
        seen.add(pvpId);
        matches.push(item);
      }

      const nextCursor = items.at(-1)?.time;
      if (!nextCursor || String(nextCursor) === String(cursor)) break;
      cursor = String(nextCursor);
    }

    return {
      gameId,
      mode,
      requested: limit,
      count: matches.length,
      matches,   // full item, không lọc field
      raw: rawPages, // full envelope từng trang
    };
  });
}

// ---------------------------------------------------------------------------
// Chi tiết trận
// ---------------------------------------------------------------------------
export async function getMatchDetail({ pvpId, server = config.server }) {
  assertPvpId(pvpId);
  assertServer(server);

  return withCache(`detail:${server}:${pvpId}`, config.cache.detailTtlMs, async () => {
    const raw = await fetchMatchDetail({ pvpId, server });
    return {
      pvpId,
      players: Array.isArray(raw.data) ? raw.data : [], // full item
      raw, // full envelope
    };
  });
}

export async function getMatchRanking({ pvpId, server = config.server }) {
  const detail = await getMatchDetail({ pvpId, server });
  if (detail.players.length === 0) {
    throw new NotFoundError('MATCH_NOT_FOUND', 'Không tìm thấy trận hoặc pvpId không đúng');
  }

  return {
    pvpId,
    count: detail.players.length,
    ranking: extractRanking(detail.players),
    raw: detail.raw,
  };
}

// ---------------------------------------------------------------------------
// Trận mới nhất + ranking
// ---------------------------------------------------------------------------
export async function getLatestMatchWithRanking({ gameId, mode = 1, server = config.server }) {
  const recent = await getRecentMatches({ gameId, mode, limit: 20, server });

  if (recent.matches.length === 0) {
    return {
      gameId,
      mode,
      match: null,
      players: [],
      ranking: [],
      raw: { list: recent.raw, detail: null },
    };
  }

  const latest = [...recent.matches].sort((a, b) => Number(b.time) - Number(a.time))[0];
  const detail = await getMatchDetail({ pvpId: latest.pvpId, server });
  if (detail.players.length === 0) {
    throw new NotFoundError('MATCH_NOT_FOUND', 'Không lấy được chi tiết trận mới nhất');
  }

  const totalRounds = detail.players.reduce(
    (max, player) => Math.max(max, Number(player.round) || 0),
    0,
  );

  return {
    gameId,
    mode,
    match: {
      pvpId: latest.pvpId,
      playedAt: toIsoString(latest.time),
      mode: Number(latest.mode ?? mode),
      totalPlayers: detail.players.length,
      totalRounds,
    },
    players: detail.players, // full
    ranking: extractRanking(detail.players),
    raw: {
      list: recent.raw,   // full envelope các trang danh sách
      detail: detail.raw, // full envelope chi tiết
    },
  };
}
```

### 6.4. `src/routes/matches.js`

```js
import { Router } from 'express';
import { config } from '../config.js';
import { GameApiError } from '../upstream/gameApi.js';
import {
  getLatestMatchWithRanking,
  getMatchDetail,
  getMatchRanking,
  getRecentMatches,
  extractRanking,
  InputError,
  NotFoundError,
} from '../services/matchHistory.js';

const MODES = new Set([1, 6, 7, 16]);
const SERVER_RE = /^[A-Za-z0-9_-]{1,32}$/;

function parseMode(raw) {
  if (raw === undefined) return 1;
  const mode = Number(raw);
  if (!MODES.has(mode)) throw new InputError('INVALID_MODE', 'mode phải là 1, 6, 7 hoặc 16');
  return mode;
}

function parseLimit(raw) {
  if (raw === undefined) return 10;
  const limit = Number(raw);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new InputError('INVALID_LIMIT', 'limit phải là số nguyên từ 1 đến 100');
  }
  return limit;
}

function parseServer(raw) {
  if (raw === undefined) return config.server;
  if (typeof raw !== 'string' || !SERVER_RE.test(raw)) {
    throw new InputError('INVALID_SERVER', 'server không hợp lệ');
  }
  return raw;
}

export const matchesRouter = Router();

matchesRouter.get('/players/:gameId/matches', async (req, res, next) => {
  try {
    const result = await getRecentMatches({
      gameId: req.params.gameId,
      mode: parseMode(req.query.mode),
      limit: parseLimit(req.query.limit),
      server: parseServer(req.query.server),
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
});

matchesRouter.get('/matches/:pvpId', async (req, res, next) => {
  try {
    const detail = await getMatchDetail({
      pvpId: req.params.pvpId,
      server: parseServer(req.query.server),
    });

    if (detail.players.length === 0) {
      throw new NotFoundError('MATCH_NOT_FOUND', 'Không tìm thấy trận hoặc pvpId không đúng');
    }

    res.json({
      pvpId: detail.pvpId,
      playerCount: detail.players.length,
      players: detail.players,
      ranking: extractRanking(detail.players),
      raw: detail.raw,
    });
  } catch (error) {
    next(error);
  }
});

matchesRouter.get('/matches/:pvpId/ranking', async (req, res, next) => {
  try {
    const result = await getMatchRanking({
      pvpId: req.params.pvpId,
      server: parseServer(req.query.server),
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
});

matchesRouter.get('/players/:gameId/latest-match', async (req, res, next) => {
  try {
    const result = await getLatestMatchWithRanking({
      gameId: req.params.gameId,
      mode: parseMode(req.query.mode),
      server: parseServer(req.query.server),
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
});

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  if (error instanceof InputError) {
    return res.status(400).json({ error: error.code, message: error.message });
  }

  if (error instanceof NotFoundError) {
    return res.status(404).json({ error: error.code, message: error.message });
  }

  if (error instanceof GameApiError) {
    if (error.errno === 10014) {
      return res.status(404).json({
        error: 'PLAYER_NOT_IN_GAME_SERVER',
        message: 'gameId chưa vào game server hoặc sai server',
        upstream: { errno: error.errno, traceId: error.traceId },
      });
    }

    const status = error.code === 'TIMEOUT' ? 504 : 502;
    return res.status(status).json({
      error: error.code,
      message: error.message,
      upstream: {
        status: error.status,
        errno: error.errno,
        traceId: error.traceId,
      },
    });
  }

  return next(error);
}
```

### 6.5. `src/server.js`

```js
import express from 'express';
import { errorHandler, matchesRouter } from './routes/matches.js';

const app = express();

app.get('/healthz', (req, res) => res.json({ ok: true }));
app.use('/api', matchesRouter);
app.use(errorHandler);

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => {
  console.log(`Adapter listening on http://localhost:${port}`);
});
```

---

## 7. Response mẫu của adapter

### 7.1. `GET /api/players/GXVKZH/matches?mode=1&limit=2`

```json
{
  "gameId": "GXVKZH",
  "mode": 1,
  "requested": 2,
  "count": 2,
  "matches": [
    {
      "pvpId": "5a6c9f182f9e86b2856b6159bf2faeb6",
      "rank": 8,
      "winType": 0,
      "id": "GXVKZH",
      "usrName": "Zunmeaux",
      "headPic": "https://open-dl.dragonest.com/static/headicon/headicon_21801.png",
      "chessPlayer": 10305,
      "chessList": [1089200, 1027200, 1024200, 1073100, 1050100, 1024300, 1022200, 1022100],
      "round": 24,
      "winRound": 11,
      "failRound": 13,
      "drawRound": 0,
      "killNum": 0,
      "surviveTime": 1556,
      "hp": 0,
      "chessPlayerLvl": 8,
      "death": "true",
      "time": 1792884104,
      "cup": 36,
      "chess": [1024, 1089, 1073, 1027, 1050, 1022],
      "relation": "108=1&202=1&215=2",
      "money": 257,
      "totalValue": 62,
      "mode": 1
    }
  ],
  "raw": [
    {
      "errno": 200,
      "msg": "",
      "data": ["... full 20 item ..."],
      "traceId": "..."
    }
  ]
}
```

### 7.2. `GET /api/players/GXVKZH/latest-match?mode=1` (rút gọn)

```json
{
  "gameId": "GXVKZH",
  "mode": 1,
  "match": {
    "pvpId": "5a6c9f182f9e86b2856b6159bf2faeb6",
    "playedAt": "2026-10-24T23:21:44.000Z",
    "mode": 1,
    "totalPlayers": 8,
    "totalRounds": 53
  },
  "players": ["... full 8 item ..."],
  "ranking": [
    {
      "rank": 1,
      "gameId": "O9PQSH",
      "name": "Ezz",
      "avatar": "https://open-dl.dragonest.com/static/headicon/headicon_21626.png",
      "isWinner": true,
      "eliminated": false,
      "hp": 4,
      "cup": 36,
      "playedRounds": 53,
      "rounds": { "win": 40, "lose": 12, "draw": 1 },
      "surviveSeconds": 3784,
      "littleLegend": { "id": 10031, "level": 10 },
      "lineup": [
        { "chessId": 1025, "star": 2, "raw": 1025200 }
      ],
      "synergies": [
        { "id": 105, "count": 1 }
      ],
      "totalValue": 218,
      "gold": 551,
      "playedAt": "2026-10-24T23:21:44.000Z",
      "mode": 1
    }
  ],
  "raw": {
    "list": ["... full envelope trang danh sách ..."],
    "detail": { "errno": 200, "msg": "", "data": ["... full 8 item ..."], "traceId": "..." }
  }
}
```

> `ranking` đã sort theo `rank` tăng dần. Nếu chỉ cần bảng xếp hạng, dùng
> `GET /api/matches/:pvpId/ranking`; response vẫn kèm `raw` full.

---

## 8. Kiểm thử

### 8.1. Test upstream trực tiếp

```bash
# Danh sách trận
curl -sS -X POST \
  "http://zzb-server2023.dragonest.com/combat/camp?server=global&mode=1&time=" \
  -H "Content-Type: application/json; charset=utf-8" \
  -d '{"gameId":"GXVKZH"}' | jq '.errno, (.data | length), .data[0].pvpId'

# Chi tiết trận
curl -sS \
  "http://zzb-server2023.dragonest.com/combat/campInfo?pvpId=5a6c9f182f9e86b2856b6159bf2faeb6&server=global" \
  | jq '.errno, (.data | length)'
```

### 8.2. Test adapter

```bash
curl -sS "http://localhost:3000/api/players/GXVKZH/matches?mode=1&limit=5" | jq
curl -sS "http://localhost:3000/api/players/GXVKZH/latest-match?mode=1" | jq '.match, .ranking[0]'
curl -sS "http://localhost:3000/api/matches/5a6c9f182f9e86b2856b6159bf2faeb6/ranking" | jq
```

### 8.3. Test case âm

| Case | Kỳ vọng |
|---|---|
| `gameId` chứa ký tự lạ | `400 INVALID_GAME_ID` |
| `mode=2` | `400 INVALID_MODE` |
| `limit=0` hoặc `limit=101` | `400 INVALID_LIMIT` |
| `gameId` không tồn tại / chưa vào game server | upstream `errno=10014` → `404 PLAYER_NOT_IN_GAME_SERVER` |
| `pvpId` sai định dạng | `400 INVALID_PVP_ID` |
| `pvpId` đúng định dạng nhưng không tồn tại | upstream trả `data: []` → `404 MATCH_NOT_FOUND` |
| upstream timeout | `504 TIMEOUT` |
| upstream 5xx | `502 UPSTREAM_HTTP_ERROR` |

---

## 9. Kỹ thuật vận hành

### 9.1. Cache

- Danh sách trận: TTL ngắn (**30 giây**) để phát hiện trận mới.
- Chi tiết trận: dữ liệu bất biến theo `pvpId`, có thể cache dài (**24 giờ** hoặc lâu hơn).
- Cache in-memory trong code chỉ phù hợp 1 instance. Production nhiều instance nên dùng Redis
  với key dạng `gameapi:detail:{server}:{pvpId}`.
- Không cache lỗi; code mẫu đã xoá cache entry khi promise reject.

### 9.2. Retry / timeout

- Timeout mặc định 10 giây.
- Retry 1 lần cho timeout/network/429/5xx. Không retry lỗi nghiệp vụ (`errno != 200`).
- `POST /combat/camp` là **read-only** trên thực tế (chỉ nhận `gameId` trong body), nên retry an toàn.

### 9.3. HTTPS + mutual TLS (nếu không dùng HTTP)

App dùng client certificate. Để gọi HTTPS từ Node:

1. Chuyển `client.bks`/`ca.bks` (mật khẩu `longyuan`) sang PEM. Có thể dùng
   `keytool` + BouncyCastle hoặc `pyjks`.
2. Cấu hình axios:

```js
import axios from 'axios';
import https from 'node:https';
import fs from 'node:fs';

const httpsAgent = new https.Agent({
  key: fs.readFileSync('./certs/client.key'),
  cert: fs.readFileSync('./certs/client.crt'),
  ca: fs.readFileSync('./certs/ca.crt'),
  keepAlive: true,
});

export const gameHttp = axios.create({
  baseURL: 'https://zzb-server2023.dragonest.com',
  timeout: 10_000,
  httpsAgent,
});
```

> Không nên dùng `rejectUnauthorized: false`. Nếu chỉ cần nội bộ và chấp nhận HTTP,
> hãy giới hạn adapter trong mạng tin cậy.

### 9.4. Bảo mật

- **Không cho client truyền host/URL** — chỉ nhận `gameId`, `pvpId`, `mode`, `server` đã validate.
  Điều này tránh SSRF qua adapter.
- `server` giới hạn regex, không auto-probe nhiều server (tránh tạo traffic quét).
- Rate limit API nội bộ để bảo vệ upstream (ví dụ 10 request/phút/IP).
- Log `traceId` của upstream để đối chiếu khi lỗi; không log toàn bộ payload nếu không cần.
- Đây là API không chính thức: có thể thay đổi field, thêm auth hoặc chặn IP. Adapter giữ `raw`
  nên khi upstream đổi field, dữ liệu gốc vẫn còn.
- Dữ liệu trận đấu là dữ liệu công khai nhưng vẫn gắn với người chơi; cân nhắc chính sách lưu trữ
  và hiển thị.

### 9.5. Lưu ý về `server`

- App mặc định dùng `"global"` nếu tài khoản chưa liên kết game ([ja/f.java:54](../work/jadx_out/sources/ja/f.java#L54)).
- Với tài khoản đã liên kết, `server` lấy từ `showCombat.server` của tài khoản.
- Nếu danh sách trận rỗng hoặc upstream trả `errno=10014`, rất có thể sai `server` hoặc
  `gameId` chưa vào game server. Adapter cho phép override `?server=` (đã validate).

---

## 10. Phụ lục

### 10.1. Bảng field upstream đầy đủ

| Field | Kiểu | Ghi chú |
|---|---|---|
| `pvpId` | string | 32 hex |
| `id` | string | gameId (4–16 ký tự, có thể chứa `_`) |
| `usrName` | string | có thể null ở một số API khác; ở camp/campInfo thường có |
| `headPic` | string | URL |
| `rank` | int | 1..N |
| `winType` | int | 1/0 |
| `death` | string | `"true"`/`"false"` |
| `hp` | int | |
| `cup` | int | |
| `chessPlayer` | int | |
| `chessPlayerLvl` | int | |
| `chessList` | int[] | mã hoá `chessId*1000 + star*100` (2 chữ số cuối quan sát = `00`) |
| `chess` | int[] | ID quân cờ |
| `relation` | string | `id=count&...` |
| `round` | int | số round đã chơi |
| `winRound` | int | |
| `failRound` | int | |
| `drawRound` | int | |
| `killNum` | int | |
| `surviveTime` | int | giây |
| `money` | int | |
| `totalValue` | int | |
| `time` | int | Unix giây |
| `mode` | int | 1/6/7/16 |

### 10.2. Endpoint tham khảo thêm

`POST /rank/gamerRank?mode=1&size=...`

- Body: `{"gameId":""}`
- Trả top người chơi toàn server (không thuộc luồng lịch sử trận).
- Thực tế server trả **100 item** bất kể `size` (đã thử 3/10/30).
- Dùng nếu sau này cần BXH toàn server; không cần cho luồng gameId → trận → ranking.

### 10.3. Nguồn tham chiếu trong APK

| Nội dung | Đường dẫn |
|---|---|
| Header HTTP | `work/jadx_out/sources/x9/c.java:238` |
| `/combat/camp` | `work/jadx_out/sources/x9/j.java:61`, `x9/k.java:1126` |
| `/combat/campInfo` | `work/jadx_out/sources/x9/j.java:81`, `x9/k.java:1199` |
| `/rank/gamerRank` | `work/jadx_out/sources/x9/j.java:107`, `x9/k.java:1257` |
| Model chi tiết trận | `work/jadx_out/sources/com/ilong/autochesstools/model/record/RecordDetailData.java` |
| Model BXH | `work/jadx_out/sources/com/ilong/autochesstools/model/tools/LevelRankModel.java` |
| Giải mã đội hình | `work/jadx_out/sources/com/ilong/autochesstools/act/record/BattleStatisticsActivity.java:516` |
| Map bond | `work/jadx_out/sources/ja/d1.java:281` |

---

## 11. Kế hoạch tích hợp vào app banpick

Phần này mô tả các thay đổi phía app banpick để gọi thẳng game server. Nội dung phản ánh **code đã
triển khai**; các mục 1–10 chỉ còn là tài liệu tham khảo về upstream và adapter.

### 11.1. GameId cho tài khoản (người dùng + admin)

Mục tiêu: liên kết tài khoản banpick với tài khoản game để `rank-sync` biết lấy lịch sử trận của ai.

| Hạng mục | Thay đổi |
|---|---|
| `User` model | thêm `gameId?: string` — unique sparse, trim + chuẩn hoá uppercase, regex `^[A-Za-z0-9_]{4,16}$` |
| `POST /api/auth/register` | nhận thêm `gameId?` trong body |
| `PATCH /api/auth/profile` | nhận thêm `gameId`; chuỗi rỗng `""` = xoá liên kết |
| `PATCH /api/admin/users/:id` | nhận `score?` và/hoặc `gameId?` (chuỗi rỗng = xoá); ít nhất một field |
| `GET /api/admin/users` | trả `gameId`; tìm kiếm thêm theo `gameId` |
| UI đăng ký | `AuthPanel`: ô "Game ID (không bắt buộc)" + note "Dùng để đồng bộ điểm xếp hạng từ game." |
| UI hồ sơ | `AccountView`: ô Game ID, nút xoá liên kết, trạng thái đã liên kết |
| UI admin | `AdminUsersTab`: cột Game ID + sửa nhanh (dùng chung PATCH với score) |
| `Player` snapshot | thêm `gameId?` vào `Player` (shared type + schema phòng), gán khi join từ User; dùng để FE biết GameId từng người và map ranking |

Quy ước:

- **Không bắt buộc** khi tạo tài khoản. Tài khoản chưa có GameId vẫn hoạt động bình thường, chỉ
  không đồng bộ được xếp hạng.
- GameId là duy nhất trên toàn hệ thống (unique sparse); trùng trả `409 GAME_ID_TAKEN`.
- GameId hiển thị cho chủ tài khoản, admin và người trong cùng phòng (phục vụ map khi sync);
  **không** đưa lên leaderboard công khai.
- Không backfill dữ liệu cũ; admin cập nhật tay khi cần. Phòng đã lưu trước thay đổi này không có
  `gameId` snapshot nên admin cần nhập tay nếu muốn sync.
- `AuthUserView`/`buildUserView` thêm `gameId?` để `/me`, login và admin list trả về đầy đủ.

### 11.2. Gọi trực tiếp game server

App banpick gọi thẳng 2 endpoint upstream (mục 6), **không gửi header xác thực**, không qua adapter:

```js
// Bước 1: danh sách trận gần nhất — phần tử đầu tiên là trận mới nhất
const campUrl = new URL('/combat/camp', config.gameApiBaseUrl);
campUrl.searchParams.set('server', config.gameApiServer); // global
campUrl.searchParams.set('mode', '7');
campUrl.searchParams.set('time', '');

const campRes = await fetch(campUrl, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ gameId }),
});
const camp = await campRes.json(); // { errno, msg, data: [...] }
const pvpId = camp.data[0].pvpId;

// Bước 2: chi tiết trận + thứ hạng
const detailUrl = new URL('/combat/campInfo', config.gameApiBaseUrl);
detailUrl.searchParams.set('pvpId', pvpId);
detailUrl.searchParams.set('server', config.gameApiServer);

const detail = await (await fetch(detailUrl)).json();
```

- Header duy nhất gửi lên là `Content-Type: application/json` cho POST; **không** gửi
  `Authorization`, `session`, cookie hay token của người dùng.
- App banpick chỉ cấu hình `GAME_API_BASE_URL`, `GAME_API_SERVER`, `GAME_API_TIMEOUT_MS`; **không
  cho client truyền URL** để tránh SSRF.
- Timeout áp cho cả 2 lần gọi (mặc định 10 giây).
- Upstream là API nội bộ của game, có thể thay đổi hoặc chặn IP ngoài. Nếu cần lớp đệm (cache,
  retry, header bổ sung), dựng lại adapter theo mục 1–10 rồi đổi `GAME_API_BASE_URL` sang adapter.

| Upstream | Header cần |
|---|---|
| `POST /combat/camp?server=global&mode=7&time=` | `Content-Type: application/json` |
| `GET /combat/campInfo?pvpId=...&server=global` | không |

### 11.3. API `rank-sync`

Mục đích: Host bấm "Đồng bộ từ game" cho **từng đợt** ở màn hình Summary (1 phòng có 3 đợt game
= 3 lần sync), lấy thứ hạng thật của trận mới nhất để điền vào danh sách kéo thả. API **chỉ đọc**,
không tự lưu hay tự xếp hạng thay người dùng.

- Route: `POST /api/rank-sync`
- Auth: **không yêu cầu header** — API chỉ đọc, không ghi DB. Nếu triển khai public, có thể bật
  kiểm tra Host/Admin (cookie phiên hoặc `x-admin-token`); khi đó thêm lỗi `403 FORBIDDEN`.
- Body:

```json
{
  "gameId": "GXVKZH",
  "mode": 7
}
```

| Field | Bắt buộc | Ghi chú |
|---|---|---|
| `gameId` | có | GameId của **một** người chơi trong phòng (FE lấy từ snapshot, thường là người đầu tiên). Chỉ cần 1 GameId vì `/combat/camp` + `/combat/campInfo` trả chi tiết cả trận, gồm thứ hạng của tất cả người chơi. Server không cần biết phòng |
| `mode` | không | mặc định **7** (Ba người/custom); cho phép 1/6/7/16 |

Response:

```json
{
  "success": true,
  "mode": 7,
  "gameId": "GXVKZH",
  "match": {
    "pvpId": "5686a767756fcec4a873446a09e6e4b5",
    "playedAt": "2026-10-24T23:21:44.000Z",
    "mode": 7,
    "totalPlayers": 8,
    "totalRounds": 53
  },
  "ranking": [
    {
      "rank": 1,
      "gameId": "O9PQSH",
      "name": "Ezz",
      "isWinner": true,
      "playedRounds": 53,
      "rounds": { "win": 40, "lose": 12, "draw": 1 },
      "cup": 36
    },
    {
      "rank": 2,
      "gameId": "GXVKZH",
      "name": "Zunmeaux",
      "isWinner": false,
      "playedRounds": 53,
      "rounds": { "win": 38, "lose": 14, "draw": 1 },
      "cup": 36
    }
  ]
}
```

- Response **không kèm `raw`**: server chỉ giữ envelope upstream trong bộ nhớ để log/debug khi lỗi;
  FE chỉ nhận `match` + `ranking` đã chuẩn hoá.
- Mọi lỗi trả cùng dạng `{ "error": "<thông báo tiếng Việt>", "code": "<MÃ_LỖI>" }`; FE hiển thị
  `error` trực tiếp.
- Server **không map** thứ hạng sang người chơi của phòng; FE nhận `ranking` rồi tự map:
  - sort `ranking` theo `rank` tăng dần;
  - với mỗi entry, tìm player trong phòng có `gameId` trùng (không phân biệt hoa/thường);
  - player không khớp giữ nguyên thứ tự hiện tại và xếp cuối; hiển thị cảnh báo số người khớp.
- Không ghi DB; gọi lặp cho cùng kết quả (idempotent). Host xem lại, kéo tay nếu cần rồi bấm
  "Lưu nháp"/"Khóa" như hiện tại.

Luồng server:

```text
POST /api/rank-sync
  ├─ validate gameId + mode (mặc định 7)
  ├─ POST {GAME_API_BASE_URL}/combat/camp?server=global&mode=7&time=
  │    body {"gameId":"..."}  (chỉ Content-Type, không auth)
  │    ├─ errno=10014 → 404 PLAYER_NOT_IN_GAME_SERVER
  │    ├─ errno≠200 → 502 GAME_API_ERROR
  │    └─ data rỗng → 404 NO_RECENT_MATCH
  ├─ lấy pvpId của data[0] (trận đầu tiên = mới nhất)
  ├─ GET {GAME_API_BASE_URL}/combat/campInfo?pvpId=...&server=global   (không header)
  │    ├─ errno≠200 → 502 GAME_API_ERROR
  │    └─ data rỗng → 404 MATCH_NOT_FOUND
  ├─ chuẩn hoá người chơi → ranking, sort rank tăng dần
  └─ trả match + ranking cho FE (không raw)

FE (Summary / Admin):
  ├─ ranking.sort(rank asc)
  ├─ map player.gameId ↔ ranking[].gameId
  ├─ setOrder(...); setDirty(true)
  └─ Host kiểm tra/kéo tay rồi Lưu nháp / Khóa
```

Lưu ý:

- **Mỗi đợt bấm sync một lần**, ngay sau khi chơi xong đợt đó. `/combat/camp` luôn trả trận mới
  nhất tại thời điểm bấm; nếu bấm trễ (sau khi đã chơi đợt kế tiếp) sẽ lấy nhầm trận. Bản sau có
  thể thêm `pvpId` để chọn trận cụ thể.
- Sync chỉ **gợi ý** thứ hạng; Host vẫn điều chỉnh thủ công song song trước/sau khi sync.
- Trong lúc đang sync, UI khóa kéo thả, nút lưu và nút khóa (mục 11.4).
- Không cache: mỗi lần bấm gọi thẳng upstream. Ngay sau khi chơi xong, trận mới có thể chưa xuất
  hiện trong `/combat/camp`; chờ vài chục giây rồi bấm lại.
- Timeout app → game server mặc định 10 giây cho cả 2 lần gọi; lỗi upstream trả `502`, timeout trả
  `504`.
- Dùng rate limiter `/api` hiện có để tránh gọi upstream quá dày.

Bảng lỗi:

| HTTP | code | Khi nào |
|---|---|---|
| 400 | `INVALID_GAME_ID` | `gameId` thiếu hoặc sai định dạng |
| 400 | `INVALID_MODE` | mode không thuộc 1/6/7/16 |
| 403 | `FORBIDDEN` | (tuỳ chọn) chỉ khi bật kiểm tra Host/Admin |
| 404 | `NO_RECENT_MATCH` | `/combat/camp` trả `data: []` |
| 404 | `PLAYER_NOT_IN_GAME_SERVER` | upstream `errno=10014` |
| 404 | `MATCH_NOT_FOUND` | `/combat/campInfo` trả `data: []` |
| 502 | `GAME_API_ERROR` | upstream HTTP lỗi, `errno≠200`, JSON không hợp lệ, trận thiếu `pvpId`, hoặc không kết nối được |
| 503 | `GAME_API_NOT_CONFIGURED` | `GAME_API_BASE_URL` hoặc `GAME_API_SERVER` không hợp lệ |
| 504 | `GAME_API_TIMEOUT` | quá timeout (mặc định 10 giây cho cả 2 lần gọi) |

### 11.4. UI Summary và Admin

| Màn hình | File | Hành vi |
|---|---|---|
| Summary (Host) | `RankingPanel.tsx` | thêm nút "Đồng bộ từ game" cạnh "Lưu nháp", chỉ hiện khi `isHost && !isLocked`; lấy GameId của người đầu tiên trong `order` (nếu người đó chưa liên kết thì lấy người kế tiếp có GameId và hiển thị rõ đang dùng GameId của ai); gọi `POST /api/rank-sync` với `{ gameId, mode: 7 }`; áp ranking vào **đợt đang chọn** |
| Admin (trận đã lưu) | `AdminRankingEditorModal.tsx` | nút tương tự trong aside; mặc định dùng `gameId` snapshot của người đầu tiên; trận cũ chưa có snapshot thì có ô nhập GameId tay (không lưu DB) để sync, người chơi được khớp thêm theo tên hiển thị; Admin vẫn bấm "Lưu & khóa" như cũ |
| Tài khoản | `AccountView.tsx` | ô Game ID + lưu/xoá; nhắc "Dùng để đồng bộ điểm xếp hạng" |
| Admin users | `AdminUsersTab.tsx` | cột Game ID; sửa score + Game ID qua cùng PATCH |

Hành vi khi sync (áp dụng cho cả Summary và Admin):

1. Host/Admin bấm "Đồng bộ từ game". Nếu đang có chỉnh tay chưa lưu (`dirty`), hỏi xác nhận vì
   sync sẽ thay thế thứ tự hiện tại.
2. `syncing = true`. Trong lúc chờ: khóa kéo thả, nút mũi tên, chuyển đợt, "Lưu nháp"/"Lưu & khóa"
   (và "Mở khóa" nếu có). Nút sync hiển thị spinner. Chặn chuyển đợt để response không áp nhầm đợt.
3. Response về, FE xử lý thuần trên state:
   - sort `ranking` theo `rank` tăng dần;
   - map `ranking[].gameId` ↔ `player.gameId` (trim + uppercase);
   - người khớp xếp theo rank; người không khớp giữ nguyên thứ tự tương đối hiện tại và nằm cuối;
   - `setOrder(next); setDirty(true)` — **không** tự lưu/khóa;
   - toast "Đã đồng bộ X/Y người chơi"; nếu `X < Y` hiện cảnh báo kèm tên những người chưa khớp
     (chưa liên kết GameId hoặc không có trong trận mới nhất).
   - Nếu `X = 0`: giữ nguyên `order`, chỉ cảnh báo, không set `dirty`.
4. Lỗi (400/404/502/503/504): giữ nguyên `order` và `dirty`, hiện lỗi inline như các thao tác khác,
   `syncing = false`.
5. Sync chỉ áp cho đợt đang chọn. Một phòng 3 đợt = **3 lần bấm độc lập**; các đợt khác không đổi.

Nguyên tắc: **không auto-sync**. Đồng bộ là hành động rõ ràng của Host/Admin để tránh ghi đè thứ
hạng đang kéo tay. Sync chỉ điền gợi ý ban đầu; điều chỉnh thủ công vẫn được phép trước và sau khi
sync, miễn là không đang trong lúc chờ response.

### 11.5. Env & file thay đổi

App banpick `.env`:

```env
GAME_API_BASE_URL=http://zzb-server2023.dragonest.com
GAME_API_SERVER=global
GAME_API_TIMEOUT_MS=10000
```

Cả 3 biến đều có giá trị mặc định như trên nên có thể bỏ trống. Nếu `GAME_API_BASE_URL` không phải
URL http/https hợp lệ hoặc `GAME_API_SERVER` chứa ký tự lạ, `POST /api/rank-sync` trả
`503 GAME_API_NOT_CONFIGURED`; phần còn lại của app vẫn chạy bình thường. Server deploy cần có
outbound access tới host game.

| Lớp | File | Việc |
|---|---|---|
| Server | `models/User.model.ts` | thêm `gameId` + index unique sparse |
| Server | `repositories/UserRepository.ts` | map/create/update/search `gameId`; bắt `E11000` → 409 |
| Server | `services/authService.ts`, `routes/authRoutes.ts` | register/profile nhận `gameId`, validate, trả trong `AuthUserView` |
| Server | `services/adminService.ts`, `routes/adminRoutes.ts` | PATCH user nhận `gameId` (chuỗi rỗng = xoá); list trả và tìm theo `gameId` |
| Shared | `packages/shared/src/types.ts` | `Player.gameId?: string` |
| Server | `models/schemas/Player.schema.ts` | thêm `gameId` |
| Server | `services/roomService.ts` (`createRoom`, `joinRoom`), `routes/roomRoutes.ts`, `socket/socketHandler.ts` | snapshot `gameId` của Host/người chơi khi tạo/join; làm mới khi người chơi vào lại |
| Server | `services/room/players.ts` (`syncPlayerSnapshot`) | đồng bộ `gameId` cho bản sao trong captains/teams/matchSummary khi hồ sơ đổi |
| Server | `services/rankSyncService.ts` (mới) | validate `gameId`/`mode`, gọi trực tiếp `/combat/camp` → `/combat/campInfo`, chuẩn hoá `ranking`, trả `{ match, ranking }` (không `raw`); **không** resolve phòng, không tính order |
| Server | `routes/rankSyncRoutes.ts` (mới), `index.ts` | mount `POST /api/rank-sync` |
| Server | `config.ts` | `gameApiBaseUrl`, `gameApiServer`, `gameApiTimeoutMs` |
| Server | `utils/gameId.ts` | `normalizeGameId` dùng chung cho auth/admin/rank-sync |
| Web | `AuthPanel.tsx`, `AccountView.tsx`, `AdminUsersTab.tsx` | nhập/sửa GameId |
| Web | `RankingPanel.tsx`, `AdminRankingEditorModal.tsx` | nút đồng bộ + state `syncing` + map ranking theo `gameId` |

### 11.6. Kiểm thử

| Case | Kỳ vọng |
|---|---|
| Đăng ký không GameId | 201, tài khoản dùng bình thường |
| Đăng ký/cập nhật GameId hợp lệ | trim + uppercase đúng; lưu và trả lại trong `/me` |
| Đăng ký GameId trùng | 409 `GAME_ID_TAKEN` |
| Cập nhật/xoá GameId ở hồ sơ | lưu đúng; xoá bằng chuỗi rỗng |
| Admin sửa GameId | PATCH trả user mới; list refresh hiển thị GameId |
| Player snapshot | người chơi join sau khi liên kết có `gameId` trong room state; vào lại sau khi cập nhật thì snapshot được làm mới |
| env game server sai | 503 `GAME_API_NOT_CONFIGURED`; UI báo lỗi, order giữ nguyên |
| request camp | POST `/combat/camp?server=global&mode=7&time=`, body `{"gameId":"..."}`, chỉ có `Content-Type` (không `Authorization`/cookie) |
| mode mặc định / mode truyền vào | gọi camp với `mode=7` / đúng mode gửi lên |
| gameId sai định dạng / mode sai | 400 `INVALID_GAME_ID` / `INVALID_MODE` |
| camp trả `data: []` | 404 `NO_RECENT_MATCH`; order giữ nguyên |
| camp trả `errno=10014` | 404 `PLAYER_NOT_IN_GAME_SERVER` |
| campInfo trả `data: []` | 404 `MATCH_NOT_FOUND` |
| camp có nhiều trận | dùng `data[0].pvpId` (trận mới nhất) cho campInfo |
| campInfo chưa sort | ranking sort `rank` tăng dần; map đúng `id`/`usrName`/`winType`/`round`/`winRound`/`failRound`/`drawRound`/`cup` |
| response | chỉ gồm `gameId, mode, match, ranking`; không `raw` hay payload gốc |
| upstream timeout/lỗi | 504 `GAME_API_TIMEOUT` / 502 `GAME_API_ERROR`; UI báo lỗi và không đổi order |
| map đủ người | order = rank tăng dần; `dirty = true`; không tự lưu/khóa |
| map thiếu người | người khớp xếp theo rank; người không khớp giữ thứ tự tương đối và nằm cuối; cảnh báo X/Y |
| map 0 người | order giữ nguyên, chỉ cảnh báo, không set `dirty` |
| Admin trận cũ nhập Game ID tay | lấy được ranking; người chơi khớp theo tên nếu chưa có snapshot; Game ID nhập tay không lưu DB |
| đang sync | kéo thả, mũi tên, chuyển đợt, lưu, khóa đều bị disable |
| 3 đợt | 3 lần sync độc lập; mỗi lần chỉ đổi order của đợt đang chọn |
| gọi lặp | không ghi DB; kết quả idempotent |

Test tự động: stub `fetch` của app cho cả 2 call (`/combat/camp` và `/combat/campInfo`), không gọi
upstream thật; tách hàm thuần `(ranking, participants, currentOrder) → nextOrder` để test mapping
không cần E2E; test server cho validation, thứ tự 2 call, không gửi header xác thực, response chỉ
gồm `match` + `ranking` (không `raw`), và map lỗi upstream sang 404/502/503/504.

---

**Miễn trừ:** API upstream là API nội bộ/không chính thức của game. Tài liệu này phục vụ mục đích
tích hợp kỹ thuật; cần tự đánh giá điều khoản sử dụng, giới hạn tần suất và rủi ro thay đổi API.
