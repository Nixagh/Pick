# Kế hoạch: Round statistics — thống kê chi tiết ván theo pvpId

Ngày: 2026-12-31 · Base: `master` = `bd2ed55` (v2.0.0) · Nhánh kế hoạch: `docs/round-stats-plan`

Nguồn đặc tả: tài liệu `round-stats-server-app-guide.md` của dự án PocketDragonest (đã chạy thật trên trận mẫu `b34e36ff201538225d10685ce354da83`) và mã tham chiếu bên đó (`work/tools/round-stats.js`, `round-stats-page.js`, `zauth.js`, `zzq-catalog.js`, `gamedata/data/*`). Không lưu đường dẫn tuyệt đối của máy vào script; dữ liệu nguồn cần dùng được chép sẵn vào repo.

> Trạng thái: **kế hoạch**, chưa code. Các quyết định đã chốt ở mục 0 và mục 8; việc còn chờ chốt nhỏ ở cuối mục 8.

## 0. Mục tiêu và quyết định đã chốt

- **Mục tiêu**: người dùng nhập `pvpId` (hoặc mở từ lịch sử trận đã có `pvpId`) để xem **Round statistics** đầy đủ: 2 mode (theo từng người / so sánh 8 người trong 1 round), lưới đội hình, tooltip quân, tộc/hệ, trang bị, sát thương, kinh tế.
- **Quyền xem**: công khai, không cần đăng nhập. Server chỉ cần session game ở bước tải `/combat/round` lần đầu.
- **Ngôn ngữ dữ liệu**: **chỉ tiếng Anh** (tên quân/trang bị/tộc-hệ lấy từ catalog EN); **bỏ qua tiếng Việt và tiếng Trung**, không làm nút đổi ngôn ngữ tên. Nhãn UI vẫn tiếng Việt như phần còn lại của app.
- **pvpId theo từng đợt**: mỗi lần đồng bộ rank trả một `pvpId` cho **đợt đang xếp hạng**; một trận thường có **3 pvpId** (đợt 1/2/3). Vì vậy `pvpId` lưu **theo từng round** (kèm `RankedMatch`), không phải 1 chuỗi cho cả trận.
- **Từ lịch sử trận**: khi đồng bộ rank (`syncRankFromGame` đã trả `match.pvpId`) thì lưu `pvpId` **gửi kèm payload lưu/khóa ranking hiện có** (không thêm kênh riêng). Trong phòng chỉ lưu tự động từ sync (host không biết id để nhập tay nên không có ô nhập); admin nhập/sửa `pvpId` từng đợt trong `AdminRankingEditorModal` (gửi kèm `PUT /api/admin/history/:id/ranking/:round`; để trống ô = xóa `pvpId` của đợt đó). Nút "Round statistics" chỉ hiện **trong chi tiết trận** (không có chip trên thẻ lịch sử), theo từng đợt có `pvpId`.
- **Cache**: lần đầu tải `/combat/round` cần session → tải xong **lưu payload vào DB**; lần sau đọc DB, không gọi upstream lại (dữ liệu trận bất biến). Chỉ giữ **1 bản gần nhất** cho mỗi `pvpId` (không lưu snapshot timestamped nhiều bản). Có `?refresh=1` cho admin khi cần ép tải lại.
- **Session**: server **tự login** game từ `GAME_API_USERNAME` / `GAME_API_PASSWORD` trong `.env` (cùng cơ chế `zauth.js`: `POST /auth/login`, `channel:"ly"`), login lazy ngay trước khi gọi round, cache RAM ngắn, retry 1 lần khi `errno 10003`. Không log credential.
- **Asset**: mirror ảnh **kèm repo** trong `apps/server/assets/round-stats/` (deploy `--with-assets` / `deploy:provision` như assets hiện có).
- **Dữ liệu tên/icon cho UI**: trả `dict` riêng theo `pvpId` (chỉ các id xuất hiện trong trận) để frontend tự join và render; `unitId` vẫn được server tách sẵn `{chessId, star, token}`.
- **Điều hướng**: thêm mục **"Round stats"** trên thanh nav chính (cạnh Lịch sử, Xếp hạng…); đồng thời mở được từ lịch sử trận qua nút theo từng đợt.

## 1. Luồng dữ liệu

```
pvpId ──► DB roundstatsmatches? ── có ──► API trả thẳng (không gọi upstream)
                │ chưa có
                ▼
  (1) GET /combat/campInfo?pvpId=&server=global   (HTTP :80, public, không session)
        → 8 người + time (bắt buộc dùng cho bước 2)
  (2) GET /combat/round?pvpId=&server=global&time=<time>   (cần header session)
        → { data: { url } }  link CDN signed (TTL ~11 ngày, byte-identical)
  (3) GET <data.url>  (https, không auth) → JSON PlayerRound 8 × List[round] (~358 KB)
  (4) chuẩn hoá (normalizer) + join catalog EN tên/icon → lưu DB (gzip) → API
```

Nguyên tắc cứng theo guide §1: **giữ raw gốc** ở mỗi lớp (lưu nén DB, không trả cho client), chuẩn hoá ở lớp riêng; HTTP 200 chưa là thành công — luôn kiểm `errno`.

## 2. Phía server (apps/server)

### 2.1. Cấu hình — `apps/server/src/config.ts`

- Thêm `gameApiUsername` (`GAME_API_USERNAME`), `gameApiPassword` (`GAME_API_PASSWORD`) — đọc từ `.env`, không in ra log.
- Dùng lại `gameApiBaseUrl` (mặc định `http://zzb-server2023.dragonest.com` — đường http:80, bỏ hẳn mTLS), `gameApiServer` (mặc định `global`), `gameApiTimeoutMs`.
- Header chung cho call game theo guide §2.2: `version: 2.2.12`, `platform: android`, `isAbroad: 1`, `language: en` (riêng `/api/config` phải `en_US`), `Accept: application/json`, `session` chỉ khi gọi `/combat/round`.

### 2.2. Client game API — `apps/server/src/services/roundStats/gameApiClient.ts`

- `ensureSession()`: lazy `POST /auth/login` (body `channel:"ly"` + `extraInfo:{username,password,loginType:0}` + `LoginDetailRequest{apkVersion:"2.2.12", packageId:"com.dragonest.pocket.google", ...}`) → `data.session`; cache RAM có mốc hết hạn ngắn (≤ 4 phút theo guide); một single-flight để nhiều request đồng thời không login chồng.
- `fetchCampInfo(pvpId)`: GET, kiểm `errno` (200 OK; 10014 → 404 "sai acc/không thuộc server"; còn lại → 502).
- `fetchRoundUrl(pvpId, timeSeconds)`: **assert `time > 0`** trước khi gọi (tránh bẫy URL ngày sai 19700101 → 404); nếu `errno 10003` → login lại 1 lần rồi retry đúng 1 lần, vẫn lỗi → `HttpError 503`.
- `fetchRoundJson(url)`: GET CDN https, không auth; timeout theo `gameApiTimeoutMs`.
- Chỉ nhận `pvpId` sau khi validate `^[A-Za-z0-9_-]{8,64}$`. Không log password/session.

### 2.3. Chuẩn hoá — `apps/server/src/services/roundStats/normalizer.ts` (hàm thuần, test được)

Nhận `campInfo` + JSON CDN → schema chuẩn ở §4 của guide (tên field đầy đủ, dễ đọc). Các quy tắc bắt buộc:

- **`unitId = chessId*1000 + star*100 + token`** → tách sẵn `{unitId, chessId, star, token}` cho từng mục trong `board`/`damage`/`buy/sell/upgrade`; không để frontend tự chia.
- **proto3 bỏ field 0**: `x = entry.X ?? 0`, `y = entry.Y ?? 0`; số dãy bàn = `max(y)+1` (không hard-code 3 dãy — 19% quân ở y=0 sẽ mất). `Equip` vắng = không mang đồ.
- **Trang bị**: giữ `equipIds[]` tối đa 6 slot; `equipPicked` từ `SelectEquips`, `equipOffered` từ `RoundEquipSelections`.
- **Sát thương**: `dealt/suffered/physical/magic`; `magic` có sẵn thì `magicDerived:false`, thiếu thì suy `Tổng − Vật lý` và đánh dấu `magicDerived:true`; dòng sparse → default 0 + cờ "không có số"; **không có heal**; `Time` là ms → DPS = `dealt / (Time/60000)`; hằng số `DMG_SCALE = 1_000_000`.
- **Kết quả round**: `WinType == WINTYPE_WIN/DRAW` → `W/D/L`, fallback so `OldHp > Hp`.
- **Tộc/hệ**: `ProfessionEffectList.Type`: `341NN → race:2NN`, `342NN → career:1NN`; round board lấy synergy của **chính chủ bàn** (bàn đối thủ dùng round row của đối thủ cùng round).
- **Kinh tế**: `MoneySourceList` (key 1 thưởng thắng, 5 thu nhập cố định, 4 lãi luỹ kế) / `MoneyPayList` (key 1 refresh shop, 2 mua EXP) → giữ nguyên cặp `{key,value}` + tổng `goldIn/goldOut`.
- `player.agg`: rounds, W/D/L, dealt, taken, buys, sells, ups, rolls, goldIn, goldOut, pickEquips, maxWinCon/maxLoseCon, unitIds.
- `headKey` → trỏ asset storage của app, **không lưu URL signed**.
- `dict`: gom các `chessId/equipId/synergyId/headKey` xuất hiện trong trận → tên (EN) + iconKey + độ hiếm (map `quality` chuỗi → index 1..5, `QIDX` như guide §5.4 — không làm `(quality||1)-1`).

### 2.4. Lưu trữ — `apps/server/src/models/RoundStatsMatch.model.ts` (collection mới `roundstatsmatches`)

```
{
  pvpId: string (unique), server: string, mode?: number, matchTime: number, maxRound: number,
  fetchedAt: number, catalogVersion?: string,
  normalizedGz: Buffer,   // JSON đã chuẩn hoá, zlib gzip (~567 KB → ~60–90 KB)
  rawGz: Buffer,          // gộp campInfo + CDN raw đã tải, gzip; chỉ để đối chiếu/debug
  rawSize: number,        // byte gốc để theo dõi
}
```
- 1 trận ≈ 0.4 MB raw + ~0.6 MB normalized JSON → nén còn vài chục KB; dưới giới hạn doc Mongo nhiều lần.
- Idempotent: upsert theo `pvpId`, **chỉ giữ 1 bản gần nhất**; `?refresh=1` mới ghi đè (không lưu snapshot timestamped nhiều bản — đã chốt 8.4).
- Cache RAM LRU nhỏ (vài trận đang mở) cho `GET /rounds/:n` liên tục không giải nén lại.

### 2.5. Service — `apps/server/src/services/roundStats/roundStatsService.ts`

- `ensureMatch(pvpId, { force })`: đã có DB và không force → trả luôn; chưa có → pipeline §1, chuẩn hoá, lưu, trả. Có **single-flight lock theo pvpId** để 2 request đồng thời không tải 2 lần (1 trận = đúng 3 request upstream).
- `getSummary(pvpId)`: meta + 8 player + agg (không kèm round detail).
- `getRound(pvpId, n)`: round `n` của **cả 8 người** (mode so sánh).
- `getPlayerTimeline(pvpId, gameId)`: toàn bộ round của 1 người (mode solo).
- `getDict(pvpId)`: tên EN/icon/độ hiếm cho đúng các id trong trận (chỉ EN).
- Lỗi: map sang `HttpError` rõ ràng cho UI (`GAME_API_NOT_CONFIGURED`, `GAME_SESSION_FAILED`, `MATCH_NOT_FOUND`, `ROUND_SOURCE_UNAVAILABLE`, `INVALID_PVP_ID`).

### 2.6. API — `apps/server/src/routes/roundStatsRoutes.ts` (mount `/api/round-stats`)

| Endpoint | Trả về |
|---|---|
| `POST /api/round-stats` `{ pvpId, refresh? }` | kích hoạt `ensureMatch`; trả summary (200) |
| `GET /api/round-stats/:pvpId` | summary (nếu chưa cache → tự `ensureMatch`, cùng logic `?refresh=1` cho admin) |
| `GET /api/round-stats/:pvpId/rounds/:n` | round `n` của cả 8 người |
| `GET /api/round-stats/:pvpId/players/:gameId` | timeline đủ round của 1 người |
| `GET /api/round-stats/:pvpId/dict` | dict tên EN/icon/độ hiếm cho các id xuất hiện trong trận |

- Validate `pvpId` (`^[A-Za-z0-9_-]{8,64}$`), `n` trong `1..maxRound`, `gameId` thuộc trận.
- Rate limit riêng (khuôn `createRateLimiter` đang có): ví dụ 20 lượt/phút/IP cho POST (fetch mới) và 120/phút/IP cho GET đọc; không trả raw upstream.
- Không cần `requireAuth`; `?refresh=1` chỉ nhận khi có admin token.

### 2.7. Lưu `pvpId` theo từng đợt cho trận nội bộ

- **Nơi lưu**: `pvpId?: string` gắn vào `RankedMatch` của **round tương ứng** trong `matchSummary.ranking.matches[]` (đợt 1/2/3) — thêm field optional vào type `RankedMatch` (shared), ranking là Mixed trong schema nên không cần migration; `RoomRepository.mapToRoomState`/`mapToMongoDoc` giữ nguyên `matchSummary` (field đi theo).
- **Trong phòng (gửi kèm lưu ranking — chỉ tự động từ sync, không có ô nhập tay)**:
  - `RankingPanel.tsx`: sau `syncRankFromGame` thành công, nhớ `pvpId` theo `selectedRound` (local state `roundPvpIds`); khi bấm **Lưu** (`SAVE_RANKING`) hoặc **Khóa** (`LOCK_RANKING`), payload gửi thêm `pvpId` của round đang chọn (nếu có). Không thêm ô nhập `pvpId` ở đây vì host không biết id (chốt 8.9).
  - `socketHandler.ts` `SAVE_RANKING` / `LOCK_RANKING` → `roomService.saveRankedMatch` / `lockRankedMatch` nhận thêm tham số optional `pvpId`, validate chuỗi (`^[A-Za-z0-9_-]{8,64}$`; rỗng/không gửi = giữ nguyên giá trị cũ), ghi vào `match.lockedAt`-entry của round đó.
- **Admin sửa trận cũ (gửi kèm route có sẵn)**:
  - `AdminRankingEditorModal.tsx`: sau sync nhớ `pvpId` cho `selectedRound`; khi lưu `PUT /api/admin/history/:id/ranking/:round` gửi thêm `pvpId`. Thêm ô nhập `pvpId` (tùy chọn) cạnh ô Game ID sync trong modal để admin dán/sửa tay cho từng đợt; **để trống ô rồi lưu = xóa `pvpId`** của đợt đó (chốt 8.8).
  - `adminRoutes.ts` `PUT /history/:id/ranking/:round` nhận `pvpId?` → `adminService.updateHistoricalRanking(..., { pvpId })` ghi vào match của round đó (chuỗi rỗng → `undefined`/bỏ field).
- **Đọc ra lịch sử**:
  - `GET /api/rooms/history`: trong khối `ranking` của mỗi trận trả thêm `pvpIds: (string|null)[]` (theo 3 đợt, từ `matches[i].pvpId`).
  - `GET /api/rooms/history/:roomId`: trả nguyên `matchSummary.ranking.matches[].pvpId` (đã có sẵn khi trả room).
- **UI lịch sử**: chỉ đặt trong **chi tiết trận** (chốt 8.10) — `RoomDetailModal` hiện nút **"Round statistics"** cho từng đợt có `pvpId` (đợt 1/2/3) → mở `/rounds/<pvpId>`; trận chưa có đợt nào thì ẩn nút (admin sửa qua `AdminRankingEditorModal`). `HistoryView` không thêm chip `pvpId` trên thẻ trận. Không cần route admin riêng cho `pvpId`.

### 2.8. Catalog tên EN + asset ảnh (app tự quản lý, kèm repo)

- Script build: `apps/server/scripts/build-round-stats-catalog.cjs` (port từ `zzq-catalog.js`), đọc nguồn mặc định trong repo `apps/server/scripts/round-stats-source/` (`champions.json`, `equipment.json`, `synergy.json`, `relics.json` — bản chép từ `zzq-*.json`, đổi tên gọn) và vẫn nhận `--source <dir>` khi cần cập nhật từ bộ tải mới:
  - `POST /api/config?server=global` với **`language: en_US`** (không phải `en` — guide §5.1) → `typeDataResponse.url` → tải ChessData JSON (relation, chess, equip, career, race, creeps, relic).
  - Chỉ lấy **tên EN** + iconKey + quality + cost/thuộc tính cần cho tooltip; **không** port bảng localization Việt/Trung (`vng-data/text/Vietnamese.txt` bỏ qua theo chốt).
  - Ghi `apps/server/assets/round-stats/catalog.json` gọn (id → { name, iconKey, quality, cost, race/career ids … }) + `catalogVersion` để biết khi nào cần sync lại.
- Script mirror ảnh: `apps/server/scripts/mirror-round-stats-assets.cjs` (port manifest `zzq-image-manifest` → tải 1 lần vào `apps/server/assets/round-stats/img/{chess,equip,synergy,headicon}/…`), tên theo basename gốc; không hotlink CDN game. Kết quả 404 upstream (22 `IconHero_*`, 3 `headicon_*`) ghi `status: upstream404` vào manifest để cache lỗi, UI fallback chữ cái đầu/placeholder.
- **Đưa kèm repo** (đã chốt 8.1): commit `catalog.json` + manifest + ảnh vào `apps/server/assets/round-stats/`; deploy lần đầu/những lần assets đổi bằng `npm run deploy:provision` (`--with-assets`).
- Phục vụ: `/media/round-stats` (mount tĩnh giống `/media/badges`, `Cross-Origin-Resource-Policy: cross-origin`, cache dài, cache-busting theo `catalogVersion` trong query `?v=`).
- UI lấy tên/icon qua `dict` API (chỉ EN); fallback khi thiếu ảnh/không có trong catalog (vd `chessId 1999`, `career:199`).

## 3. Phía web (apps/web)

### 3.1. Trang và điều hướng

- Route mới `/rounds` (ô nhập `pvpId`) và `/rounds/:pvpId` (mở thẳng trận); `SiteTab` thêm `'ROUNDS'`; **thêm mục "Round stats" trên thanh nav chính** (`SiteHeader.tsx` `NAV_ITEMS`, icon phù hợp — bỏ ghi chú "tối đa 5 mục" trong comment, kiểm lại bề rộng thanh nav ở màn hẹp để không tràn dòng).
- `views/RoundStatsView.tsx` giữ state: `pvpId`, `mode: 'player' | 'compare'`, `selectedPlayerGameId`, `selectedRound`, `toggles` (dmg, econ, board, equip, syn, time — mặc định dmg/econ/board/equip/syn on, time off). Không có nút chuyển ngôn ngữ tên.
- Lưu `pvpId` gần đây vào localStorage (một hàng chip "Trận gần đây" tiện mở lại).

### 3.2. Thành phần chính — `apps/web/src/components/rounds/`

- `BoardGrid.tsx`: lưới 8 cột × (`max(y)+1`) dãy theo dữ liệu thật (không hard-code 3 dãy), mỗi ô quân = icon + **★ lặp theo `star`** (không ghi số sao), viền màu theo độ hiếm; ô trống vẫn giữ chỗ.
- `UnitTooltip.tsx`: **tự vẽ element**, absolute `pointer-events-none`, không dùng `title=""`, không làm dịch chuyển nội dung: tên quân + sao + giá vàng + độ hiếm + tộc/hệ của **chính quân đó** + **6 slot trang bị** (pip màu theo độ hiếm + tên đủ món; slot trống vẫn hiện). Gắn cho **mọi ô quân** trên cả 2 bàn.
- `SynergyChips.tsx`: dòng tộc & hệ đang kích hoạt của chủ bàn (race/career + curLevel/maxLevel); ở panel solo, bàn đối thủ lấy synergy từ round row của chính đối thủ ở cùng round.
- `PlayerRoundTimeline.tsx` (mode theo người): KPI đầu người (W-D-L, dealt/taken, DPS, kinh tế, top unit) + bảng timeline mọi round (result, đối thủ, HP before→after, rank, level, gold, dealt/taken/DPS, số quân, synergy); bấm dòng = đổi round đang mở.
- `PlayerRoundDetail.tsx`: panel chi tiết của round đang chọn — **khối đội hình luôn hiển thị, đặt trên cùng** (Self + đối thủ), rồi sát thương (bảng + bar), kinh tế (gold in/out theo key), trang bị (đã chọn / đề xuất), tộc-hệ, thời gian (nếu bật toggle).
- `RoundCompareGrid.tsx` (mode so sánh): hàng chọn round (nút ◀ ▶ + dropdown) → **lưới 8 card bàn đội hình** (mỗi người 1 bàn) → bảng so sánh 8 người bên dưới. Người đã bị loại vẫn có card riêng, ghi "Đã bị loại — round cuối: N".
- `DpsCumulativeChart.tsx`: biểu đồ luỹ tiến sát thương theo round (SVG/div thuần, không thêm thư viện).
- `lib/roundStatsApi.ts`: gọi `/api/round-stats...`, cache dict theo `catalogVersion` (`useCachedQuery`), helper format tiền/số.
- Hiển thị asset: helper ghép URL `/media/round-stats/...` (giống `resolveAvatarUrl`), fallback chữ cái đầu + nền độ hiếm khi ảnh 404.

### 3.3. Yêu cầu UI đặc thù (theo guide §7)

- Nhãn UI tiếng Việt; tên quân/trang bị/tộc-hệ chỉ tiếng Anh (theo catalog).
- Đơn vị sát thương: ghi chú rõ "thang nội bộ ÷1.000.000", không gọi là "dam" tuyệt đối.
- Không có chỉ số hồi máu (dữ liệu không có — không hứa trên UI).
- Không được có `undefined` / `NaN` / `[object Object]` ở bất kỳ màn nào.

### 3.4. Lối vào từ lịch sử

- `RoomDetailModal.tsx`: khu vực ranking hiện nút **Round statistics đợt 1 / đợt 2 / đợt 3** cho đợt có `pvpId` → mở `/rounds/<pvpId>` (tab mới hoặc trong app). Chỉ ở chi tiết trận — không thêm chip/nhãn `pvpId` trên thẻ ở `HistoryView` (chốt 8.10).

## 4. Thay đổi tệp (dự kiến)

**Shared**: `packages/shared/src/roundStats.ts` (kiểu `RoundStatsSummary/RoundPlayer/RoundRow/BoardUnit/DamageRow/SynergyEntry/UnitDictEntry`, hằng `DMG_SCALE`, `EQUIP_SLOTS`); thêm `pvpId?: string` vào `RankedMatch` (types.ts); thêm `'ROUNDS'` vào union tab (nếu khai báo ở web thì không cần shared).

**Server**:
- `config.ts` (+2 env), `services/roundStats/{gameApiClient,normalizer,roundStatsService}.ts`, `models/RoundStatsMatch.model.ts`, `routes/roundStatsRoutes.ts`, `index.ts` (mount route + `/media/round-stats`).
- `services/roomService.ts` (`saveRankedMatch`/`lockRankedMatch` nhận `pvpId?`), `socket/socketHandler.ts` (`SAVE_RANKING`/`LOCK_RANKING` truyền `pvpId`), `services/adminService.ts` (`updateHistoricalRanking` nhận `pvpId?`), `routes/adminRoutes.ts` (`PUT /history/:id/ranking/:round` nhận `pvpId`), `routes/roomRoutes.ts` (lịch sử trả `ranking.pvpIds`).
- Scripts `build-round-stats-catalog.cjs`, `mirror-round-stats-assets.cjs`; assets `apps/server/assets/round-stats/{catalog.json,manifest.json,img/…}`.
- Test `apps/server/test/roundStats.test.cjs` + fixture rút gọn từ trận mẫu.

**Web**: `views/RoundStatsView.tsx`, `components/rounds/*`, `lib/roundStatsApi.ts`, `App.tsx` + `SiteHeader.tsx` (SiteTab `ROUNDS` + nav item), `RankingPanel.tsx`, `AdminRankingEditorModal.tsx`, `RoomDetailModal.tsx`, `lib/authApi.ts`/`queryKeys.ts` nếu cần key mới. (`HistoryView.tsx` không đổi — không thêm chip `pvpId`.)

**Changelog** (đã chốt 8.6): **gộp vào `v2.0.0`** — thêm nhóm `## Chức năng · Round statistics`, `## Giao diện · …` vào `apps/web/public/changelog/2026-12-batch-2-0-0.md`, cập nhật `summary` mục `v2.0.0` trong `index.json`; không bump version (giữ `2.0.0`, vì chưa push) — nếu sau này `2.0.0` đã push thì mới tách `v2.1.0`.

## 5. Kiểm thử

- `apps/server/test/roundStats.test.cjs` (fixture rút từ trận mẫu trong `PocketDragonest/gamedata`):
  - **Checklist §9 của guide** cho phần dữ liệu: 8 người, `maxRound = 18`, tổng 104 dòng round; W/D/L người #1 = 9/5/4 khớp `campInfo`; tổng số quân filled = tổng quân thật; **có quân `y = 0`** (chống bug 19% ẩn); có quân 6/6 trang bị; `SellChessList`/`UpgradeStarChessList` đọc đúng cặp; `magicDerived` đúng khi thiếu `MagicalDamage`; `x/y` thiếu → 0; `Equip` vắng → `[]`.
  - Decode: `unitId` tách `{chessId, star, token}`; synergies từ `ProfessionEffectList` khớp `campInfo.relation` (6/6 như guide).
  - Dict: `quality` chuỗi → index 1..5 không NaN; coverage champions/equipment/synergy theo fixture.
  - `pvpId` validation; `ensureMatch` idempotent (cache hit không gọi upstream — mock fetch đếm request); lỗi 10003 retry đúng 1 lần rồi 503; `time <= 0` chặn trước bước round; CDN 404 → lỗi 502 rõ nghĩa.
  - Route: response shape của summary/round/timeline/dict; `n` ngoài khoảng → 400.
  - Lưu `pvpId` theo đợt: `saveRankedMatch`/`lockRankedMatch` nhận `pvpId` ghi vào đúng `matches[i].pvpId`; admin `updateHistoricalRanking` sửa được/xóa được; lịch sử trả `ranking.pvpIds` đúng 3 vị trí; pvpId rác bị từ chối/không ghi.
- **Web**: không có test runner — kiểm tay trên trình duyệt thật theo đúng checklist §9 mục UI: panel round tự mở không cần click; đúng 1 tooltip cho mỗi quân trên cả 2 bàn; 8 card có đủ kể cả người bị loại; lưới 8×4 có quân y=0; tooltip 6/6 trang bị đủ 6 tên + 6 pip; tắt nhóm chỉ số mất phần tương ứng; không chuỗi lỗi (undefined/NaN/[object Object]); hover không dịch content; nav 6 mục không tràn.
- Test dữ liệu thật: 1 lần tải trận `b34e36ff201538225d10685ce354da83` (cần credentials trong `.env`, chạy tay) rồi so với số đối chiếu; lần 2 phải đọc từ DB, không gọi upstream.

## 6. Triển khai theo giai đoạn

| Pha | Nội dung | Ước lượng |
|---|---|---|
| P1 | Shared types + gameApiClient (login/session, campInfo, round, CDN) + normalizer + Mongo model/service + routes + test fixture. Chạy thật trận mẫu, lưu DB, kiểm số đối chiếu. | Lớn nhất |
| P2 | Catalog EN script + mirror assets + route `/media/round-stats`; trang `/rounds/:pvpId` + `lib/roundStatsApi.ts`; hai mode: timeline người + so sánh 8 người, `BoardGrid`, `UnitTooltip`, `SynergyChips`; thêm nav item "Round stats". | Vừa |
| P3 | Liên kết `pvpId` theo từng đợt: `RankedMatch.pvpId`, payload `SAVE_RANKING`/`LOCK_RANKING` + `AdminRankingEditorModal` kèm `pvpId`, history trả `pvpIds`, nút mở theo đợt trong `RoomDetailModal` (không thêm chip trên thẻ lịch sử). | Vừa |
| P4 | Toggle nhóm chỉ số, biểu đồ luỹ tiến, polish checklist §9 (trạng thái rỗng/lỗi/loại), gộp changelog `v2.0.0`. | Vừa |

P1 làm trước vì chứng minh được toàn bộ luồng dữ liệu bằng trận mẫu; P2 dùng fixture output của P1 để dựng UI; P3 độc lập, xong sớm cũng được.

## 7. Vận hành và rủi ro

- **Tài khoản game dùng để login**: chỉ 1 tài khoản `GAME_API_USERNAME/PASSWORD` trong `.env`; login đúng lúc cần, nhịp thấp; **không** crawl lịch sử bằng vòng lặp; nếu bị chặn/khoá tạm → báo lỗi rõ và vẫn đọc được các trận đã cache. Không lách CAPTCHA/chống tự động (rủi ro ban, và campInfo vốn public). Chỉ đọc dữ liệu của trận user yêu cầu, không quét hàng loạt.
- **Rate limit nội bộ**: 1 trận = 3 request upstream duy nhất lần đầu; POST có limiter chặt; mỗi `pvpId` single-flight.
- **Dữ liệu bất biến**: sau khi tải thì đọc DB; chỉ `?refresh=1` mới gọi lại; link CDN TTL ~11 ngày không quan trọng vì lưu body.
- **Upstream đổi schema**: giữ `rawGz` để đối chiếu; normalizer viết phòng thủ (thiếu field → default + cờ, không văng).
- **Dung lượng DB**: mỗi trận ~100–150 KB gồm raw + normalized gzip → 100 trận ~10–15 MB. Chỉ 1 bản gần nhất theo pvpId.
- **Deploy**: env tùy chọn (thiếu env vẫn đọc trận đã cache, chỉ trận mới báo `GAME_API_NOT_CONFIGURED`); collection tự tạo; assets trong `apps/server/assets/round-stats` → deploy lần đầu bằng `npm run deploy:provision` (hoặc `--with-assets`), chú ý `.deploy-manifest.json`.
- **Nav 6 mục**: `SiteHeader` hiện ghi chú "tối đa 5 mục"; thêm "Round stats" theo chốt 8.7 → cần cập nhật ghi chú và kiểm bề rộng thanh nav (desktop/mobile) để không tràn/cuộn ngang xấu.
- **Nguồn dữ liệu game là API không chính thức** (guide §8): chỉ tra cứu, không ghi ngược, không spam.

## 8. Quyết định đã chốt và điểm còn lại

### Đã chốt (2026-12-31)
- **8.1** Asset ảnh: **đưa kèm repo** trong `apps/server/assets/round-stats/` (catalog + manifest + ảnh mirror), deploy bằng `deploy:provision` lần đầu.
- **8.2** Tên/icon trả **dict riêng theo pvpId** (chỉ id xuất hiện trong trận) để frontend tự join; `unitId` vẫn tách sẵn ở server.
- **8.3** **Không** làm VI/ZH: dữ liệu chỉ **EN** (bỏ bảng localization Việt/Trung), không có nút đổi ngôn ngữ tên.
- **8.4** Chỉ **1 bản gần nhất** trong `roundstatsmatches` theo `pvpId`; `?refresh=1` ghi đè; không snapshot timestamped nhiều bản.
- **8.5** Lưu `pvpId` **gửi kèm payload lưu/khóa ranking hiện có** (`SAVE_RANKING`/`LOCK_RANKING` + `PUT /api/admin/history/:id/ranking/:round`), lưu trên `RankedMatch` của **từng đợt** (trận thường có 3 pvpId); không thêm socket/route riêng.
- **8.6** Changelog **gộp vào `v2.0.0`** (giữ version `2.0.0`, thêm nhóm vào `2026-12-batch-2-0-0.md`).
- **8.7** **Thêm "Round stats" lên thanh nav chính** (6 mục; cập nhật ghi chú giới hạn 5 mục của `SiteHeader` và kiểm layout).
- **8.8** Trong `AdminRankingEditorModal`: **để trống ô `pvpId` rồi lưu = xóa `pvpId`** của đợt đó (không cần nút xóa riêng).
- **8.9** **Không** thêm ô nhập `pvpId` trong phòng (`RankingPanel` chỉ lưu tự động từ kết quả sync rank; host không biết id để nhập tay).
- **8.10** Nút Round statistics **chỉ trong chi tiết trận** (`RoomDetailModal`), không thêm chip/nhãn `pvpId` trên thẻ lịch sử.
- Ngoài ra: quyền xem **công khai**; session **tự login từ `.env`**; lần đầu tải cần session rồi lưu DB để lần sau khỏi gọi upstream.

### Còn lại
Không còn điểm mở nào — sẵn sàng bắt đầu P1 khi bạn duyệt.

## 9. Ngoài phạm vi

- Stream realtime (`observe`, TCP/protobuf) — guide nói mới ở mức tài liệu.
- Tên tiếng Việt / tiếng Trung cho quân, trang bị, tộc-hệ (đã chốt bỏ).
- Không ghi ngược/không can thiệp tài khoản game; không crawl hàng loạt lịch sử.
- Không đổi luồng tạo phòng / xếp hạng / chốt trận hiện có ngoài việc lưu thêm `pvpId` theo đợt.
