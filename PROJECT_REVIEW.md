# Đánh Giá Toàn Diện Dự Án — AutoChess Ban/Pick Arena

> **Ngày đánh giá gốc:** 2026-10-23
> **Cập nhật gần nhất:** 2026-10-24
> **Phạm vi:** toàn bộ mã nguồn `apps/server`, `apps/web`, `packages/shared`, cấu hình build/deploy và tài liệu sản phẩm.
> **Phương pháp:** đọc mã read-only, đối chiếu chéo client ↔ server ↔ shared, kiểm tra build. Không chạy khai thác thực tế (pentest) trên môi trường chia sẻ; các lỗi bảo mật dưới đây được xác minh bằng luồng code, không phải bằng tấn công thử.
> **Quy mô:** ~17.400 dòng TS/TSX; 3 workspace; 48 test server (`node:test`) + ESLint + GitHub Actions CI; chưa có test web hay E2E.
> **Trạng thái 2026-10-24:** toàn bộ P0, P1, P2, P3 đã được sửa; đợt tái cấu trúc P0→P4 (mục 2.7) đã commit trên nhánh `fix/p0-security-and-stability` (HEAD `96ef766`), chưa push/merge. DB mới được xem như hệ thống mới nên luồng liên kết hồ sơ cũ, đồng bộ Excel/SharePoint và `PlayerProfile` đã bỏ hẳn; leaderboard chỉ tính tài khoản, 1 phòng = 1 trận, kèm nhập tay W/L/D + điểm 5 trận cho admin (mục 2.6). Chi tiết lỗi ở mục 2.4. Phần mô tả lỗi bên dưới giữ nguyên hiện trạng lúc rà soát để làm hồ sơ.

---

## 0. TL;DR — Trạng thái hiện tại

**Đã xử lý**

- Toàn bộ 5 lỗi P0: socket auth + host/captain guard, admin auth + CORS allowlist, danh tính theo tài khoản + token, chặn SSRF/đọc file local, reset tại chỗ.
- P1: state machine/timer/disconnect, reconnect, validation zod, persistence/index, giới hạn sức chứa, Fisher-Yates dùng `crypto.randomInt`, test hồi quy + CI.
- P2: countdown theo server time, ack/timeout khi pick, config/participant/profile/clan/history/admin UI, bet ack, auto-pick, pagination + escape regex, danmaku, modal a11y, helmet/rate limit/body limit, health check Mongo, Excel parser exact-match + validate điểm, đồng bộ timeline Spin V2 và bỏ event V2 không dùng.
- P3: mã phòng chống trùng, bulk-add giữ tên nhiều từ + atomic, xác suất 0, bỏ config chết, dọn chat runner, nối admin spin config, tối ưu tier badge/spin tick, đồng bộ dependency + docs.
- Dọn theo DB mới + tái cấu trúc P0→P4 (mục 2.7): bỏ luồng liên kết hồ sơ cũ, bỏ hẳn đồng bộ Excel/SharePoint, bỏ `PlayerProfile` (hồ sơ = tài khoản), tách `roomService`/`leaderboardService`/`AdminView`/`LobbyView` thành module đơn trách nhiệm, thêm ESLint vào CI.
- Phase 1, Phase 2 (ranking kéo thả, tự chốt W/L, leaderboard 5 trận) và Phase 2B (tài khoản nội bộ, đăng nhập JWT) đã xong.
- Phase 2D (2026-10-24): leaderboard chỉ tính tài khoản đã đăng ký; **1 phòng = 1 trận** (tổng 3 đợt khóa); admin nhập tay W/L/D + điểm 5 trận để seed dữ liệu, điểm thủ công tự lùi dần khi có trận thật; thêm tab **Cheat Sheet** dạng lưới với cột tên/Điểm TB cố định và bộ lọc ngày.

**Còn mở / ưu tiên tiếp theo**

1. **P2-15 (phần còn lại):** rate limit mới ở mức HTTP toàn cục, chưa có limit riêng cho auth/join/bet hay socket; log rotation mới là hướng dẫn thủ công trong `DEPLOY_GUIDE.md`.
2. **Bảo mật/vận hành:** `socketId` vẫn nằm trong `RoomState` broadcast; chưa có audit log admin; chưa có Redis adapter (single-instance, restart mất phòng); health chưa kiểm tra Redis (Redis hiện không dùng); `ecosystem.config.js` vẫn trỏ `./.env` ở root trong khi `npm start` đọc `apps/server/.env`.
3. **Chất lượng:** đã có ESLint trong CI (còn 19 cảnh báo `exhaustive-deps`); chưa có test web/E2E; `RESET_ROOM` phía server không còn UI nào gọi (xem mục C).

**Đánh giá nhanh:** đủ an toàn để chạy nội bộ/có kiểm soát và cho cộng đồng dùng khi cấu hình đủ `ADMIN_TOKEN`, `JWT_SECRET`, CORS; chưa nên dùng cho giải thưởng lớn khi thiếu audit log, rate limit theo hành vi và cơ chế provably fair.

---

## 1. Ảnh Chụp Dự Án

### 1.1 Sản phẩm

AutoChess Ban/Pick Arena là công cụ chia đội / draft realtime cho cộng đồng AutoChess & streamer Việt Nam:

```
Tạo phòng (6 ký tự)
  → Lobby: join bằng link, thêm thủ công, sửa điểm/tên/avatar, Sure Pick, chọn người tham gia
  → Spin: TRADITIONAL hoặc NEW_V2 (park scene + 5 sự kiện + feints)
  → Captain: Host chọn / Random / Random cùng tier
  → Snake Draft: pattern [1,2,1,1,1], turn timeout + auto-pick
  → Summary: cân bằng điểm, clan/hệ reroll, chat, team betting + Host chốt kèo
  → History: lưu Mongo, xem lại đội, clan, kèo, sửa kết quả thắng/thua
```

Ngoài ra có Admin: quản lý tài khoản/điểm, xóa/sửa lịch sử, quản lý clan, cấu hình Spin V2, nhập W/L/D + điểm thủ công cho xếp hạng.

### 1.2 Kiến trúc hiện tại

| Lớp | Công nghệ | Ghi chú |
|---|---|---|
| Shared | TypeScript CommonJS | Types, socket event contract, draft engine, spin timeline |
| Server | Express 4 + Socket.IO 4 + Mongoose 9 | 1 process, room state trong RAM, Mongo chỉ lưu phòng FINISHED |
| Web | React 18 + Vite 6 + Tailwind + Zustand | Auth bằng JWT trong cookie httpOnly; token phiên phòng trong localStorage; room code trên URL |
| Realtime | Socket.IO | Broadcast toàn bộ `RoomState` mỗi lần cập nhật (còn kèm `socketId` — xem 3.1) |
| Lưu trữ | Mongo | `Room` (finished, kèm `matchSummary.ranking`), `User` (tài khoản + `manualRanking`), `Clan` |
| Kiểm thử | `node:test` + ESLint + GitHub Actions | 48 test server (room lifecycle, cấu hình, quay số, timer, bulk add, spin config, leaderboard/manual ranking, cheat sheet); ESLint 0 lỗi / 19 cảnh báo `exhaustive-deps`; chưa có test web/E2E |

**Điểm mạnh đáng giữ:**

- Tách `packages/shared` đúng hướng: type + event + draft engine dùng chung, tránh lệch contract client/server.
- Draft engine server-authoritative: lượt pick, timeout, auto-pick, ghi lịch sử draft đều xử lý ở server.
- Betting đã có kiểm tra phía server (trạng thái, participant, lock) và chốt kèo một chiều.
- Avatar data URL được validate chặt (loại ảnh + giới hạn 200 KB).
- History lưu Mongo có phân trang; clan và kèo đã được đưa vào lịch sử.
- Build 3 workspace chạy sạch, Vite alias shared ổn định, có graceful shutdown SIGTERM.
- Nhiều chi tiết UX tốt: copy link, QR-style room code, optimistic UI, hiệu ứng spin công phu.

### 1.3 Điểm số chủ quan

| Hạng mục | Điểm | Nhận xét ngắn |
|---|---:|---|
| Kiến trúc / phân lớp | 8/10 | Monorepo gọn, shared contract tốt; state vẫn in-memory |
| Gameplay / tính năng | 8/10 | Spin V2, clan, bet, history khá đầy đủ |
| UI / trải nghiệm | 7/10 | Đẹp, nhiều animation; vài luồng reconnect/leave còn lỗi |
| Bảo mật | 8/10 | Đã có admin token, socket identity, CORS allowlist, SSRF guard; còn lộ `socketId`, chưa audit log/rate limit hành vi |
| Ổn định realtime | 8/10 | State machine + timer/disconnect đã chắc; vẫn single-instance, restart mất phòng |
| Kiểm thử | 7/10 | 48 test server + CI; chưa có lint, test web/E2E |
| Vận hành / deploy | 6/10 | Health check Mongo, helmet, env contract rõ; chưa log rotation/Redis/multi-instance |

**Tổng quan: 8/10** — sản phẩm đã đủ ổn định để dùng nội bộ và cho cộng đồng có kiểm soát; các rủi ro còn lại chủ yếu ở vận hành đa instance, audit và minh bạch kết quả quay.

---

## 2. Bug & Rủi Ro

### 2.1 Bảng tổng hợp

| ID | Mức | Khu vực | Vấn đề |
|---|---|---|---|
| P0-1 | Nghiêm trọng | Socket auth | Mọi socket điều khiển được mọi phòng; pick thay captain |
| P0-2 | Nghiêm trọng | REST/Admin | API admin & thao tác phá hủy không xác thực, CORS `*`, `/admin` công khai |
| P0-3 | Nghiêm trọng | Identity | Chiếm danh tính Host/Captain bằng `displayName`/`userId` |
| P0-4 | Nghiêm trọng | Excel sync | SSRF gửi token Graph tới URL tùy ý + đọc file local |
| P0-5 | Nghiêm trọng | Reset | Reset tạo mã phòng mới, broadcast kênh cũ, client kẹt |
| P1-1 | Cao | Lifecycle | Thiếu guard chuyển trạng thái; timer trùng; spin/draft chạy lại |
| P1-2 | Cao | Crash | Payload null, promise không catch, 2 người + `RANDOM_SAME_TIER`, player biến mất |
| P1-3 | Cao | Disconnect/Leave | 1 người rớt → broadcast `ROOM_REMOVED`; host ghost; phòng FINISHED không dọn |
| P1-4 | Cao | Draft | Disconnect làm bẩn pool; auto-pick crash/kẹt |
| P1-5 | Cao | Persistence | Kết quả admin bị ghi đè; schema drift; history index/TTL; avatar phình |
| P1-6 | Cao | Reconnect | Không khôi phục đúng `myPlayerId`; lỗi join bị bỏ qua; alert storm |
| P1-7 | Cao | Fairness | Shuffle thiên lệch; tier semantics lệch; thiếu audit |
| P1-8 | Cao | Validation | Config tùy ý, DTO zod không dùng, không giới hạn sức chứa |
| P1-9 | Cao | Vận hành | Single-instance, restart mất phòng/timer; tài liệu nói khác |
| P2-1 | TB | Countdown/Pick | Đếm ngược theo đồng hồ client; pick treo khi mất ack |
| P2-2 | TB | Lobby | Tên đội round-trip từng ký tự, không xóa trắng được |
| P2-3 | TB | Lobby | Danh sách participant bị stale, gửi ID cũ lên server |
| P2-4 | TB | Profile | Promise treo khi mất socket; editor biến mất khi reconnect |
| P2-5 | TB | Clan reroll | Vòng chưa mở bị đổi sau mỗi lần lưu; reveal optimistic không rollback |
| P2-6 | TB | History | Lỗi 500 hiển thị như "chưa có trận"; race khi mở 2 phòng |
| P2-7 | TB | Admin UI | Search thiếu dep; xóa trang cuối để trang trống; sửa kết quả không confirm |
| P2-8 | TB | Betting | Không phản hồi khi đặt kèo; spectator thấy nút nhưng server từ chối |
| P2-9 | TB | Draft events | Auto-pick gán sai captain; TURN_STARTED "ma" sau khi kết thúc |
| P2-10 | TB | Excel parser | So khớp tên mờ (`90`), `NaN` score có thể làm 500 giữa vòng lặp |
| P2-11 | TB | API | Pagination không validate; search chèn regex thô (ReDoS/500) |
| P2-12 | TB | Spin V2 | Timeline shared lệch CSS (1500 vs 1800 ms); event V2 không được web dùng |
| P2-13 | TB | Danmaku | Listener + timeout chạy cả khi tắt; không clear timeout |
| P2-14 | TB | A11y | Card/modal thiếu keyboard, Escape, focus trap, `role=dialog` |
| P2-15 | TB | Vận hành | Health không check Mongo; thiếu helmet/rate limit; body 20 MB |
| P3-1 | Thấp | Misc | Trùng mã phòng; bulk-add cắt tên nhiều từ; success phát qua `ERROR_NOTIFICATION` |
| P3-2 | Thấp | Misc | `eventProbabilities = 0` bị fallback 0.07; `allowManualCaptain` chỉ là UI |
| P3-3 | Thấp | Dead code | `ChatRunner`, `ChatConfigModal`, `LEAVE_ROOM_CONFIRM`, spin admin config không nối |
| P3-4 | Thấp | Perf | `PlayerTierBadge` O(n² log n); `SpinView` re-render mỗi 400 ms |
| P3-5 | Thấp | Deps/Docs | Root Express 5 vs server Express 4; web thiếu `uuid`; `xlsx` lỗi thời; port/threshold lệch |

### 2.1.1 Trạng thái xử lý (2026-10-24)

| Nhóm | Trạng thái | Ghi chú |
|---|---|---|
| P0-1 → P0-5 | Đã sửa | Socket auth + host/captain guard, admin auth/CORS, identity token, SSRF/local file, reset tại chỗ |
| P1-1 → P1-9 | Đã sửa | State machine, timer, disconnect/host transfer, persistence, reconnect, fairness, validation, vận hành |
| P2-1 → P2-9, P2-11, P2-13, P2-14 | Đã sửa | Commit `4b1408e` |
| P2-10 | Đã sửa | `excelParser` exact-match sau chuẩn hóa NFC, loại tên trùng, validate score hữu hạn; admin/room sync dùng chung hàm; 5 test mới |
| P2-12 | Đã sửa | CSS capture về 1,5 s khớp `SPIN_V2_TIMELINE`; xóa `SPIN_V2_STARTED/RESULT` khỏi contract, web vẫn chạy animation từ `spinState.spinResult` |
| P2-15 | **Một phần** | Health Mongo + helmet + rate limit + body limit đã có; chưa có log rotation tự động |
| P3-1 → P3-5 | Đã sửa | Commit `413271d` |

---

### 2.2 P0 — Nghiêm Trọng

#### P0-1. Socket không xác thực người gửi: ai cũng điều khiển được phòng

**Vị trí:** `apps/server/src/socket/socketHandler.ts:100,115,130,148,163,282,297,320,339,403,445`; `MAKE_PICK` tại `:358-364`.

**Vấn đề:** Các handler lấy `room.hostId` (lấy từ chính phòng) rồi truyền vào service như "người gọi":

```ts
const { room: updatedRoom } = await roomService.addManualPlayer(roomCode, room.hostId, ...);
```

Service chỉ kiểm tra `room.hostId !== hostPlayerId`; vì handler truyền đúng `room.hostId`, check luôn đúng. Hệ quả: bất kỳ socket nào biết mã phòng — mã phòng được liệt kê công khai tại `GET /api/rooms` — đều có thể:

- `START_SPIN`, `START_DRAFT`, `ASSIGN_CAPTAINS`, `REMOVE_PLAYER`, `RESET_ROOM`
- `SELECT_CAPTAINS`, `SWAP_CAPTAIN_TEAMS`, `UPDATE_LOBBY_SELECTION`
- `ADD_MANUAL_PLAYER(S)`, `UPDATE_CONFIG` (một số handler dùng `entry || room.hostId`, vẫn bypass được khi socket chưa join)
- `FINISH_CLAN_REROLL`, `COMPLETE_SPIN_V2_ANIMATION`

`MAKE_PICK` còn nghiêm trọng hơn: server lấy `currentTurnCaptainId` từ room rồi coi đó là người pick (`:363-364`). Bất kỳ spectator/đối thủ nào cũng có thể pick thay captain đang tới lượt.

**Cách sửa:**

1. Thêm helper `requireHost(socket, roomCode)` và `requirePlayer(socket, roomCode)`:
   - Lấy `entry = roomStore.getSocketEntry(socket.id)`.
   - Bắt buộc `entry.roomCode === room.code` và player tồn tại trong `room.allPlayers`.
   - Với hành động host: `player.id === room.hostId`.
2. Xóa toàn bộ fallback `|| room.hostId`.
3. `MAKE_PICK`: so `entry.playerId === room.draftState.currentTurnCaptainId` trước khi gọi service.
4. Bọc tất cả handler qua middleware `withRoomAuth(event, role)` để tránh lặp lại sai sót.
5. Viết integration test: socket lạ không join không thể start/pick/reset.

#### P0-2. API Admin và các API phá hủy không có xác thực

**Vị trí:** `apps/server/src/index.ts:18-25`; `apps/server/src/routes/adminRoutes.ts:8-129`; `apps/server/src/routes/roomRoutes.ts:13-32,116-141,166-226`; `apps/server/src/routes/clanRoutes.ts`; UI `apps/web/src/views/AdminView.tsx:36-40`.

**Vấn đề:**

- CORS `origin: "*"`, không auth middleware, không rate limit.
- Bất kỳ ai cũng xóa user (`DELETE /api/admin/users/:id`), sửa điểm, xóa lịch sử trận, sửa kết quả thắng/thua, tạo/xóa clan.
- `POST /api/rooms/profile` cho phép ghi đè tên/điểm/avatar của bất kỳ `userId` nào do client gửi.
- `GET /api/admin/users/:id` tự tạo user nếu chưa có (side effect ở GET).
- Trang `/admin` công khai; dù ẩn UI thì API vẫn gọi được trực tiếp.

**Cách sửa:** auth middleware (JWT/session hoặc API key riêng cho admin), phân quyền route, giới hạn CORS theo domain, rate limit, audit log cho thao tác xóa/sửa. Chặn `/admin` ở server nếu user không có role. Không dựa vào ẩn UI.

#### P0-3. Chiếm danh tính Host/Captain bằng tên hiển thị hoặc userId

**Vị trí:** `apps/server/src/services/roomService.ts:103-112`; `apps/web/src/App.tsx:131-136`.

**Vấn đề:** Khi join, server tìm player cũ theo:

```ts
(userId && (p.id === userId || p.userId === userId)) ||
p.displayName.toLowerCase() === displayName.toLowerCase()
```

`userId` do client tự gửi, còn `displayName` và `player.id` được broadcast công khai trong mọi `ROOM_STATE_UPDATE`. Người lạ chỉ cần join với tên Host/Captain là nhận được player object cũ, kèm role `HOST`/`CAPTAIN` ở `socketHandler.ts:59-64`, rồi kết hợp với P0-1 để điều khiển phòng. Tên mặc định trùng ("Người chơi") càng làm lỗi xảy ra ngẫu nhiên.

**Cách sửa:** server phát hành session/reconnect token ký (JWT ngắn hạn hoặc opaque token gắn playerId + roomCode); chỉ cho phép reconnect khi token hợp lệ. Bỏ hoàn toàn fallback theo tên. Tên hiển thị nên unique trong phòng khi join.

#### P0-4. SSRF + đọc file tùy ý qua đồng bộ Excel

**Vị trí:** `apps/server/src/utils/sharepointFetcher.ts:49-90,127-135`; `apps/server/src/routes/adminRoutes.ts:76-88`; `apps/server/src/routes/roomRoutes.ts:166-226`.

**Vấn đề:**

- Chỉ cần URL chứa `/:x:/r/`; sau đó server gửi `Authorization: Bearer <Graph token>` tới chính URL do client cung cấp. URL `https://attacker.tld/:x:/r/x` sẽ nhận được token.
- `excelUrl` bắt đầu bằng `file://`, `/`, hoặc `C:\` được đọc trực tiếp bằng `readFileSync` — đọc được file bất kỳ server đọc được.
- Cả hai route sync đều không auth.

**Cách sửa:** allowlist host `*.sharepoint.com`, resolve qua Microsoft Graph API thay vì fetch URL tùy ý; cấm local path ở production; chặn redirect, private IP, giới hạn kích thước/thời gian; yêu cầu auth admin; không log token.

#### P0-5. Reset phòng tạo phòng mới nhưng broadcast vào kênh cũ

**Vị trí:** `apps/server/src/services/roomService.ts:799-808`; `apps/server/src/socket/socketHandler.ts:398-405`.

**Vấn đề:** `resetRoom` xóa phòng cũ rồi gọi `createRoom`, sinh **mã phòng mới** và `hostPlayerId` mới. Handler lại broadcast `updatedRoom` vào `io.to(roomCode cũ)`. Kết quả:

- Client vẫn ở URL/kênh cũ, nhận state có mã khác.
- Host cũ mất quyền vì `hostId` mới.
- Socket chưa join kênh mới; timer cũ chưa clear; state cũ (teams, draft, bet, match summary) không được dọn sạch.

**Cách sửa:** reset **tại chỗ**, giữ nguyên `code` và `hostId`; clear `teams`, `captains`, `draftState`, `matchSummary`, `bets`, `spinState`, chọn lại `status = WAITING`; clear `TimerManager`; broadcast cùng kênh. Nếu muốn tạo phòng mới, phải emit sự kiện riêng và client chủ động chuyển URL.

---

### 2.3 P1 — Cao

#### P1-1. Thiếu guard chuyển trạng thái, timer trùng và spin chạy lại

**Vị trí:** `roomService.ts:397-476` (`startSpin`), `:536-555` (`assignCaptains`), `:619-660` (`startDraft`), `:721-731` (finish); `socketHandler.ts:189-233`.

**Vấn đề:**

- `startSpin` không kiểm tra `room.status`; gọi lại khi đang `DRAFTING`/`FINISHED` sẽ đưa phòng về `SPINNING`, xóa ngữ cảnh trận.
- `assignCaptains` không kiểm tra trạng thái; gọi trong `DRAFTING` sẽ dựng lại teams và trả người đã pick về pool.
- `startDraft` gọi lại tạo draft mới, timer mới chồng timer cũ.
- Timer spin (`setTimeout` 3 s / V2) không có idempotency; `COMPLETE_SPIN_V2_ANIMATION` và timer tự động có thể cùng gọi `completeSpin`.
- Khi draft kết thúc, timer lượt cuối không được clear; handler timeout có thể phát `TURN_STARTED` "ma" sau khi đã FINISHED.

**Cách sửa:** state machine tường minh (`WAITING → SPINNING → CAPTAIN_PICK → DRAFTING → FINISHED`, reset là ngoại lệ); từ chối event sai trạng thái; `TimerManager.clearTurnTimer` khi finish/reset; lưu token/phiên bản cho mỗi lần spin để callback cũ không áp dụng; idempotent completion.

#### P1-2. Các đường làm sập process / treo phòng

**Vị trí:** `socketHandler.ts:43,77,93,110,125,143,158,243,247,277,292,315,334,358,398,413,438,455,470,504,551,571`; `roomService.ts:489,506-508,729,768`; `index.ts:53-81`.

**Vấn đề:**

- Destructure payload ngay trong tham số handler, ngoài `try`. `emit('JOIN_ROOM', null)` hoặc payload thiếu field có thể ném `TypeError` đồng bộ. Các handler async khác có thể tạo unhandled rejection.
- `RANDOM_SAME_TIER` với đúng 2 người: `tier2Count = 1`, `remainingTier2` rỗng → `secondCaptainId = undefined`, tạo 1 team, draft không thể bắt đầu.
- `completeSpin` map `spinResultPlayerIds` sang player bằng `!`; nếu người chơi disconnect/không còn trong `allPlayers`, phần tử `undefined` làm sort/`score` crash.
- `makePick` và `autoPick` gọi `mongoStore.saveRoomWhenFinished(room)` **không await/catch**. Mongo lỗi → unhandled rejection; Node hiện đại có thể dừng process.
- Không có `process.on('unhandledRejection' | 'uncaughtException')` để log và giữ server sống.

**Cách sửa:** validate payload bằng zod trước destructure (DTO đã có nhưng chưa dùng); bọc toàn bộ handler trong try/catch hoặc wrapper; guard `remainingTier2.length >= 1` và yêu cầu tối thiểu 2 người mỗi tier; filter player không tồn tại; `await`/`.catch` mọi write Mongo; thêm global error handler + restart PM2 có kiểm soát.

#### P1-3. Disconnect/Leave làm hỏng phòng và làm reload toàn bộ client

**Vị trí:** `socketHandler.ts:413-435` (`LEAVE_ROOM`), `:570-588` (disconnect); `roomService.ts:810-843`; `apps/web/src/App.tsx:168-172`.

**Vấn đề:**

- `LEAVE_ROOM` chỉ tạo bản copy `allPlayers` để broadcast, **không sửa state thật**; player vẫn nằm trong phòng và xuất hiện lại ở lần broadcast sau. Host rời đi không được chuyển quyền.
- Disconnect: `handlePlayerDisconnect` trả `removed: true` cho **mọi** người chơi không phải manual bị xóa, kể cả khi phòng còn người. Handler lại emit `ROOM_REMOVED` với message "Phòng đã bị xóa..." → `App.tsx` gọi `window.location.reload()` cho tất cả client. Một người rớt mạng làm cả phòng reload.
- Khi host rời, `allPlayers[0]` được phong host mà không kiểm tra connected/manual, và không emit role mới; client của host mới vẫn hiển thị "Người chơi".
- Phòng `FINISHED` không bao giờ bị xóa khỏi RAM (`roomService.ts:815-817`); mỗi trận để lại state + avatar base64.

**Cách sửa:** tách event `MEMBER_LEFT` và `ROOM_DELETED`; chỉ emit `ROOM_REMOVED` khi phòng rỗng; LEAVE phải mutate state thật + chuyển host + emit role; host mới phải connected và không manual; thêm TTL/cleanup cho phòng FINISHED (ví dụ 30-60 phút) và giới hạn bộ nhớ.

#### P1-4. Disconnect giữa draft làm bẩn pool và có thể treo trận

**Vị trí:** `roomService.ts:776-780,810-843`.

**Vấn đề:** player bị xóa khỏi `allPlayers` nhưng vẫn còn trong `availablePlayerIds`, `spinResultPlayerIds`, `teams`. `autoPick` lọc danh sách available từ `allPlayers`; nếu pool ID toàn người đã mất, `chosen` là `undefined`, `chosen.id` ném lỗi; timer đã bị clear trước đó nên trận đứng vĩnh viễn. Nếu người rớt là captain đang tới lượt, draft cũng có thể kẹt.

**Cách sửa:** khi remove/disconnect, scrub ID khỏi mọi collection; nếu captain rời thì bỏ lượt hoặc thay captain; `autoPick` kiểm tra `availablePlayers.length`; khi pool rỗng thật thì finish; thêm timeout bảo vệ trạng thái DRAFTING.

#### P1-5. Persistence & schema drift

**Vị trí:** `RoomRepository.ts:17-22,128-147`; `Room.model.ts:48-57,79`; `MatchSummary.schema.ts:25`; `roomRoutes.ts:129-141`; `Room.model.ts:98-100`.

**Vấn đề:**

- `saveFinishedRoom` dùng `findOneAndUpdate` với cả object `matchSummary`. Sau khi admin sửa kết quả trong Mongo, lần lưu kế tiếp (đặt kèo, chốt kèo, clan reroll) lấy `matchSummary` từ RAM — chưa có `winningTeamId` — nên ghi đè kết quả admin về `null` (schema default).
- Config schema thiếu `spinMode`, `spinTheme`, `eventProbabilities`, `allowManualCaptain`; enum `captainSelectionMethod` thiếu `RANDOM_SAME_TIER`. Khi lưu, các field này có thể bị Mongoose strip/cast mất.
- `lobbyParticipantIds`, `chatMessages`, `spinState`, `bets` lưu không đầy đủ/không có mapping tương ứng.
- Index hiện chỉ có `status`, `hostId`, `matchSummary.finishedAt`; query lịch sử sort theo `status + finishedAt + createdAt` chưa có compound index phù hợp.
- Avatar base64 được nhân bản trong `allPlayers`, `teams`, `captains`, `matchSummary.teams`; mỗi broadcast có thể lên hàng MB, tiến gần giới hạn document 16 MB khi phòng 20 người.
- `socketId` bị broadcast ra toàn phòng và lưu vào Mongo.

**Cách sửa:** dùng `$set` chỉ field thay đổi (đặc biệt `winningTeamId`); hoặc cập nhật cả RAM khi admin sửa; khai báo đủ schema + enum; thêm compound index `{status:1, 'matchSummary.finishedAt':-1, createdAt:-1}`; TTL/retention; strip `socketId`; chuyển avatar sang object storage/URL và chỉ gửi một lần.

#### P1-6. Reconnect và khôi phục phiên không đáng tin

**Vị trí:** `apps/web/src/store/useRoomStore.ts:60,69-71`; `apps/web/src/App.tsx:125-166`.

**Vấn đề:**

- `myPlayerId` được ghi vào localStorage nhưng **không được đọc lại khi khởi tạo store**. Sau reload, `myPlayerId = null`; rejoin dựa vào `userId`/tên, dẫn tới P0-3 hoặc không tìm thấy player.
- Callback rejoin bỏ qua `res.error`, chỉ xử lý `res.state`; lỗi phòng đầy/đã kết thúc/hết hạn bị nuốt.
- Server emit `ERROR_NOTIFICATION` cho mọi lỗi; `App.tsx` hiển thị `alert()` — có thể bắn hàng loạt alert chặn UI khi reconnect.
- Không có timeout cho rejoin; không clear `myPlayerId`/`roomState` cũ khi join phòng khác thất bại.

**Cách sửa:** lưu token phiên (không phải playerId trần); rehydrate store có kiểm tra; xử lý lỗi callback bằng banner không chặn; clear state khi đổi phòng; thêm timeout và retry có giới hạn; thay `alert` bằng toast.

#### P1-7. Fairness của random/tier chưa đảm bảo

**Vị trí:** `roomService.ts:419-420,491-517`; `packages/shared/src/draftEngine.ts:109-119`; `PlayerTierBadge.tsx`; `docs/Feedback.md:13`.

**Vấn đề:**

- `sort(() => 0.5 - Math.random())` không phải Fisher-Yates; phân phối không đều, có thể dùng để dự đoán/thiên vị kết quả.
- `RANDOM_SAME_TIER` chia nửa theo điểm nhưng chỉ lấy 2 captain từ nửa trên; nếu pool 2 người thì lỗi (P1-2). Tài liệu/Feedback nói T2 là nửa thấp hơn, trong khi badge đang gắn nhãn nửa cao là "Tier 2" — dễ gây hiểu sai.
- Không có seed công khai/audit, không phù hợp giải có thưởng.

**Cách sửa:** Fisher-Yates với `crypto.randomInt`; unit test phân phối; thống nhất định nghĩa tier; hiển thị tier rõ ràng; cân nhắc commit–reveal seed cho giải đấu.

#### P1-8. Validation & giới hạn phòng

**Vị trí:** `roomService.ts:43-63,328-363`; `dtos/*`; `socketHandler.ts:110-155`.

**Vấn đề:**

- `createRoom` spread `configOverrides` tùy ý; `updateConfig` merge mọi field không kiểm tra.
- `maxPlayers = 0`, `numCaptains = 0/1`, `draftPattern = []`, `teamColors` sai kiểu có thể tạo phòng không chơi được hoặc crash UI.
- `firstPickCaptainIndex` âm/không phải số → `captains[-1]` undefined.
- `turnTimeout` quá lớn vượt giới hạn `setTimeout` (2^31 ms) → timer bắn gần như ngay.
- Không enforce `maxPlayers`: join/add manual vượt sức chứa tùy ý.
- zod DTO đã viết nhưng không được import — dead code.

**Cách sửa:** schema zod cho mọi payload socket/REST; constrain `maxPlayers 2..20`, `numCaptains 2`, `teamColors.length === 2`, `turnTimeout 0..600`, `draftPattern` toàn số nguyên dương; từ chối join khi đủ; test biên.

**Cập nhật 2026-10-24 (P3):** `dtos/` chỉ còn hai module thật sự dùng (`room.ts` với `RoomConfigPatchSchema`/`UpdateRoomConfigSchema`, `validation.ts`); các schema và response DTO chưa từng được import (`player.ts`, `response.ts`, `CreateRoomSchema`, `JoinRoomSchema`, …) đã xóa — kiểu dữ liệu dùng chung lấy từ `@banpick/shared`.

#### P1-9. Kiến trúc single-instance & mất trạng thái khi restart

**Vị trí:** `roomStore.ts:5`, `timerManager.ts:5`; `ecosystem.config.js`.

**Vấn đề:** toàn bộ phòng/timer nằm trong RAM một process. Restart/deploy/PM2 reload mất mọi phòng đang chạy, draft đang diễn ra; không có Socket.IO adapter nên không thể scale ngang.

**Cách sửa:** hoặc tuyên bố rõ single-instance và thêm graceful drain/backup; hoặc triển khai Redis adapter + snapshot phòng/timer + rehydrate khi start; health-check Mongo; PM2 cluster chỉ khi state đã chuyển ra ngoài.

**Cập nhật 2026-10-24 (P3):** `redisService.ts`, biến `REDIS_URL` và `FULLSTACK_DESIGN.md` (tài liệu mô tả Redis/PostgreSQL) đã bị xóa khỏi repo; hệ thống chốt hướng single-instance in-memory + Mongo chỉ lưu trận FINISHED, phần còn lại của issue là graceful drain/rehydrate.

---

### 2.4 P2 — Trung Bình (tóm tắt & hướng sửa)

| ID | Vị trí | Vấn đề | Hướng sửa |
|---|---|---|---|
| P2-1 | `DraftArenaView.tsx:39-53,98-114` | Đếm ngược trừ `Date.now()` client thay vì `serverTimeMs`; pick set `pickingId` trước khi emit, mất ack thì khóa UI đến hết giờ | Dùng offset server time; reset pending khi disconnect/timeout; retry |
| P2-2 | `LobbyView.tsx:815-835` | `UPDATE_CONFIG` mỗi ký tự; fallback hiển thị làm không xóa trắng được; không maxLength | Local draft + debounce/blur + max 30 ký tự |
| P2-3 | `LobbyView.tsx:46-50,215-219` | `selectedParticipantIds` init một lần; reconnect/xóa người để lại ID cũ; gửi raw list | Sync/prune theo `players` + `lobbyParticipantIds` |
| P2-4 | `RoomProfileManager.tsx:19-60`; `EditableName.tsx` | Mất `myPlayerId` → editor biến mất; promise không resolve khi mất socket; EditableName không sync prop, 50 vs 30 ký tự | Fallback theo userId; reject/timeout; sync prop; thống nhất limit |
| P2-5 | `ClanRerollView.tsx:34-110` | Effect sinh lại round chưa mở sau mỗi lần lưu; `revealedRound` tăng trước ack, lỗi không rollback; bỏ qua `error` của `useClans` | Server-authoritative rounds; rollback + toast; hiển thị lỗi load |
| P2-6 | `HistoryView.tsx:15-50` | Chỉ xử lý `res.ok`; 500 giống "chưa có trận"; không abort/stale response; `detailLoading` không render | Error state, AbortController/requestId, render loading/404 |
| P2-7 | `AdminView.tsx:121-129,230-303` | Search không nằm trong deps; xóa item cuối để trang trống; sửa kết quả lưu ngay không confirm | Debounce + dep; refetch/clamp; confirm |
| P2-8 | `BetPanel.tsx:25-35`; `roomService.ts:114-129`; `socketHandler.ts:504-548` | `handleBet` không ack/lỗi; spectator phòng FINISHED thấy nút nhưng server từ chối vì player tạm không nằm trong `allPlayers` | Ack + toast; disable nút cho spectator; thống nhất identity |
| P2-9 | `socketHandler.ts:16-20,25-32`; `roomService.ts:721-731` | Auto-pick gửi `captainId` sau khi đã chuyển lượt; TURN_STARTED phát sau khi FINISHED | Lấy captain trước khi pick; clear timer + check status |
| P2-10 | `excelParser.ts:61,97-99` | Match theo từ đầu tiên (nhiều người trùng), `Number()` có thể NaN giữa vòng lặp | Normalize Unicode, exact match, validate score |
| P2-11 | `roomRoutes.ts:55-68`; `UserRepository.ts:30-34` | `page`/`limit` âm/khổng lồ; `search` chèn regex thô | Clamp/validate; escape regex hoặc dùng text index |
| P2-12 | `spinTimeline.ts:7-11`; `index.css:324-341`; `events.ts` | Capture shared 1500 ms vs CSS 1800 ms; web không consume `SPIN_V2_STARTED/RESULT` | Một nguồn timing (CSS var từ shared); dùng event hoặc xóa |
| P2-13 | `LiveDanmakuOverlay.tsx:54-83` | Subscribe + timeout cả khi tắt; timeout không clear | Subscribe theo `enabled`; track/clear timer |
| P2-14 | `RoomDetailModal.tsx:28-52`; `HistoryView.tsx:97-100`; `LobbyView.tsx:437-441` | Modal/card thiếu keyboard, Escape, focus trap, `role=dialog` | Dùng `<button>`/dialog component; focus management |
| P2-15 | `index.ts:18-30`; `ecosystem.config.js:16-18` | Health không check Mongo; thiếu helmet/rate limit; body 20 MB; log không rotate | Health dependency-aware; helmet/rate limit; body limit theo route; logrotate |

> **Trạng thái 2026-10-24:** P2-1 → P2-14 đã sửa (P2-10, P2-12 xong sau cùng). P2-15 mới xong health Mongo/helmet/rate limit/body limit, chưa có log rotation tự động. Bảng trên giữ nguyên mô tả lỗi gốc.

---

### 2.5 P3 — Thấp / Vệ Sinh (đã xong 2026-10-24)

Toàn bộ P3 đã được xử lý trong commit `413271d`:

| Mục | Kết quả |
|---|---|
| Trùng mã phòng | `generateRoomCode` lặp đến khi mã chưa tồn tại |
| Bulk add | Parse tên nhiều từ + điểm ở cuối dòng; validate 2 pha nên không thêm dòng nào nếu có lỗi; lỗi kèm số dòng; bỏ success qua `ERROR_NOTIFICATION` |
| Probability 0 | Dùng `?? 0.07` thay `\|\| 0.07` |
| `allowManualCaptain` | Đã xóa khỏi shared/DTO/Mongoose/UI |
| Dead code | Xóa `ChatRunner`, `ChatConfigModal`, `chatConfig`, `LEAVE_ROOM_CONFIRM`, CSS runner |
| Admin spin config | `spinConfigService` validate tổng xác suất = 1; API GET/POST; `createRoom` áp default; UI tab SPIN render và lưu được |
| Perf | `PlayerTierBadge` cache theo reference mảng + `React.memo`; `SpinView` tách `SpinningDots` khỏi cây re-render 400 ms |
| Deps/docs | Bỏ Express 5 ở root, `npm start` qua workspace server, `xlsx` 0.20.3, `@types/express` 4.x, đồng bộ port 5000/ngưỡng balance/env example |

Phần còn lại của nhóm vệ sinh: `ecosystem.config.js` vẫn dùng `.env` ở root (xem 3.2); ESLint đã được thêm ở đợt tái cấu trúc (xem 4.1).

### 2.6 Cập nhật ranking/leaderboard (2026-10-24, đã commit `4ff1a1d`)

Bốn thay đổi theo yêu cầu sản phẩm, đã triển khai end-to-end server + web + test:

| Thay đổi | Cách làm | Vị trí chính |
|---|---|---|
| Leaderboard chỉ hiện tài khoản | `GET /api/leaderboard` nạp `User` + các phòng FINISHED, dựng `AccountLookup`; chỉ trả entry ánh xạ được tới tài khoản, khách/thêm thủ công không có tài khoản bị loại | `services/leaderboard/`, `routes/leaderboardRoutes.ts` |
| 1 phòng = 1 trận | `collectSeriesRecords` gom mỗi phòng FINISHED thành 1 record: ưu tiên `playerResults` đã chốt, nếu thiếu thì yêu cầu đủ 3 đợt LOCKED và cộng placement; điểm trận = tổng 3 đợt, W/L/D lấy từ `winningTeamId` (null = hòa). Phòng thiếu đợt bị bỏ qua | `services/leaderboard/` |
| Nhập tay W/L/D + 5 trận | `User.manualRanking` (W/L/D + tối đa 5 điểm trận); API admin `PUT/DELETE /api/admin/users/:id/manual-ranking`; UI mở từ tab Người dùng của Admin. Điểm thủ công được chèn như record cũ nhất (`lockedAt = 0`) nên tự rời cửa sổ 5 trận khi có trận thật; W/L/D thủ công cộng dồn làm baseline | `models/User.model.ts`, `repositories/UserRepository.ts`, `routes/adminRoutes.ts`, `components/AdminManualRankingModal.tsx` |
| Cheat Sheet dạng lưới | `GET /api/leaderboard/cheatsheet` trả toàn bộ tài khoản + tối đa N trận gần nhất (mặc định 5), mỗi trận gồm placement 3 game; lọc `from`/`to`/`limit` chỉ áp lên cột trận, điểm TB vẫn tính trên toàn bộ lịch sử. UI sticky tên trái + Điểm TB phải, ô không tham gia bị làm mờ | `services/leaderboard/`, `routes/leaderboardRoutes.ts`, `components/CheatSheetPanel.tsx`, `views/LeaderboardView.tsx` |

Ghi chú kỹ thuật:

- API public không trả `username` (thông tin đăng nhập); `userId` chỉ là khóa kỹ thuật để ghép lưới/hồ sơ. Route admin hồ sơ mới đính kèm `userId` để mở modal nhập tay.
- `buildAccountStats` cũng hợp nhất `manualRanking` của tài khoản, nên trang Tài khoản và Leaderboard cho cùng một con số; chi tiết xem `routes/accountRoutes.ts` (`/api/accounts/:id/stats`) và `components/AccountStatsModal.tsx`.
- Điểm thủ công không đổi MMR 0–30 trong lobby; chỉ ảnh hưởng thống kê xếp hạng.
- Cheat Sheet chỉ hiển thị phòng đã khóa đủ 3 đợt, giống cách tính điểm TB; ô trống/mờ là người chơi không tham gia trận đó. Dấu `*` ở Điểm TB nghĩa là có cộng điểm nhập tay.
- 21 test trong `apps/server/test/leaderboard.test.cjs`: gộp 3 đợt thành 1 trận, bỏ phòng thiếu đợt, ưu tiên `playerResults`, lọc tài khoản, tên trùng mơ hồ, khớp theo `userId` (kể cả sau khi đổi tên hiển thị và khi bản ghi thiếu `userId`), manual-only, manual lùi dần và bị thay hẳn sau 5 trận thật, thống kê theo tài khoản, lưới placement, toàn bộ tài khoản, lọc ngày không đổi điểm TB, lấy N trận gần nhất.

### 2.7 Tái cấu trúc theo DB mới — P0→P4 (2026-10-24, HEAD `96ef766`)

DB mới được coi là hệ thống mới nên các cơ chế chuyển đổi/dữ liệu thừa bị bỏ, và các file phình to được tách theo trách nhiệm. Mỗi phase một commit, build + test sau từng phase; hành vi nghiệp vụ giữ nguyên.

| Phase | Commit | Nội dung |
|---|---|---|
| P0 | `180aeb3` | Danh tính trận keyed by `userId`: `RankedMatchEntry.userId`, `resolveAccount` ưu tiên `userId` rồi `playerId`, không phụ thuộc tên hiển thị |
| P1 | `4736c1e` | Bỏ luồng liên kết hồ sơ cũ và đồng bộ Excel/SharePoint: xóa `excelParser`, `sharepointFetcher`, route sync, collection/field chuyển tiếp và UI tương ứng |
| P2 | `abe170c` | Bỏ `PlayerProfile` — hồ sơ chính là tài khoản `User`; leaderboard/stats đọc trực tiếp từ `User` + phòng FINISHED |
| P3 | `ad5cabd` | Gỡ Redis và module chết/dependency không dùng, cập nhật docs lệch |
| P4 | `96ef766` | Tách module lớn + ESLint: `services/leaderboard/` (types·accounts·seriesRecords·stats·histories·leaderboard·cheatSheet), `services/room/` (config·players·spin·ranking) với `roomService` còn lại là facade quyền + lưu trữ; `AdminView` → khung tab + `views/admin/*Tab`; `LobbyView` → container + `components/lobby/*Panel`; dọn import chết, prop `EditableName.playerId`, state `useRoomStore` không dùng; ESLint flat config chạy ở CI |

Hệ quả cần biết:

- `roomService.ts` 1.280 → 768 dòng, `leaderboardService.ts` (1 file) → 8 module, `AdminView.tsx` 954 → 138 dòng + 3 tab, `LobbyView.tsx` 1.032 → 154 dòng + 2 panel; mỗi tab Admin tự giữ state nên chuyển tab sẽ reset trang/tìm kiếm (đổi lấy tính tự chứa).
- `leaveRoom` và `handlePlayerDisconnect` từng là hai bản sao giống hệt nhau, giờ ủy quyền cho một `detach`; hai handler optimistic tên/surePick gộp thành `patchLocalPlayer`.
- Nút "Đặt lại phòng & Bốc thăm lại" đã bị comment từ lâu cùng handler chết bị xóa theo, nên `RESET_ROOM` phía server không còn ai gọi — để ngỏ cho quyết định ở mục C.
- Không format lại toàn repo; Prettier bị loại vì không có bước nào dùng đến.

---

## 3. Bảo Mật & Vận Hành

### 3.1 Checklist hardening tối thiểu trước khi public

- [x] Auth middleware cho `/api/admin/*`, mọi route DELETE/PATCH, `/api/rooms/profile` — `requireAdmin` + `requireAuth`.
- [x] Socket identity: `JOIN_ROOM` bắt buộc tài khoản từ cookie httpOnly; mỗi socket map sang player, host/captain check theo map (không có `io.use` toàn cục).
- [x] CORS allowlist theo `CORS_ORIGIN` (mặc định `http://localhost:5000`; `*` chỉ khi chủ động cấu hình).
- [ ] Rate limit: mới có limiter HTTP toàn cục 600 req/phút; chưa có limit riêng cho auth/join/bet và chưa có rate limit socket.
- [x] SSRF: từng được sửa bằng allowlist `https` + `*.sharepoint.com`; sau đó toàn bộ luồng Excel/SharePoint bị xóa ở P1 nên bề mặt tấn công không còn tồn tại.
- [ ] Zod: room config/create đã validate; nhiều socket payload khác vẫn kiểm tra thủ công. Body limit theo route đã có (1 MB; clans 20 MB).
- [ ] Strip `socketId` khỏi payload broadcast — **chưa làm**, `RoomState` vẫn chứa `socketId` của player.
- [x] `helmet` + CSP, ẩn `x-powered-by`; chưa có request id/structured log.
- [ ] Audit log admin (ai/khi nào/thay đổi gì) — chưa có.
- [ ] Health check: đã kiểm tra Mongo; Redis chưa dùng nên chưa kiểm tra.
- [ ] Quy trình rotate secret: `.env` không bị track, nhưng chưa có quy trình rotate.

### 3.2 Vận hành / deploy

- `npm start` chạy workspace server và đọc `apps/server/.env`; README, `.env.example`, `MONGODB_SETUP` đã đồng bộ port 5000. `ecosystem.config.js` vẫn đặt `env_file: './.env'` ở root — cần thống nhất một vị trí trước khi deploy PM2.
- PM2 chạy 1 instance; restart làm mất phòng đang diễn ra. Chưa có Redis adapter, nên hạn chế deploy giữa giờ thi đấu.
- Chưa có structured logger/metric; log rotation mới là hướng dẫn thủ công (`DEPLOY_GUIDE.md` dùng `pm2-logrotate`).
- Cân nhắc backup Mongo định kỳ; lịch sử trận và dữ liệu ranking là dữ liệu tồn tại lâu dài.

---

## 4. Kiểm Thử & Chất Lượng

### 4.1 Hiện trạng

- 48 test server trong `apps/server/test` (`roomService.test.cjs`, `random.test.cjs`, `leaderboard.test.cjs`), chạy bằng `node:test` trên `dist`, không cần MongoDB.
- CI GitHub Actions ([.github/workflows/ci.yml](.github/workflows/ci.yml)): `npm ci` → lint → build 3 workspace → test, chạy cho push/PR vào `master`.
- Lint: ESLint flat config ([eslint.config.mjs](eslint.config.mjs)) — `typescript-eslint` + `react-hooks`, hiện 0 lỗi / 19 cảnh báo `exhaustive-deps`. Không dùng Prettier: repo chưa format đồng nhất và format toàn bộ sẽ che mất diff nghiệp vụ.
- Chưa có test web, E2E; build web có `tsc -b`, server build bằng `tsc`.
- Các luồng socket end-to-end (auth, reconnect, race) vẫn chủ yếu kiểm thử thủ công.

### 4.2 Đề xuất test tối thiểu

**Đã có:** 48 test / 13 suite trong `apps/server/test` — room lifecycle/capacity/bulk add, cấu hình phòng + zod, giới hạn phòng, spin config mặc định, timer auto-pick, random/shuffle, leaderboard (3 đợt = 1 trận, chỉ tài khoản, trùng tên mơ hồ, khớp `userId`, manual ranking lùi dần) và cheat sheet.
**Còn thiếu:** integration socket thật (mục 1–8 dưới), E2E Playwright, test web.


**Unit (shared):**
- `resolveNextTurn` với pattern `[1,2,1,1,1]`, firstPick 0/1, số captain 2/3, pattern rỗng, pattern dài hơn pool.
- Fisher-Yates sau khi sửa; phân phối tier; `calculateMatchBalance` biên.

**Integration (server socket, dùng socket.io-client):**
1. Socket lạ không thể start spin/draft/reset/pick.
2. Host thật có thể làm; captain đúng lượt mới pick được.
3. Join trùng tên không chiếm được phiên.
4. Disconnect giữa draft: pool sạch, trận kết thúc hoặc tiếp tục được.
5. Reset: cùng mã phòng, cùng host, state sạch, timer clear.
6. 2 người + `RANDOM_SAME_TIER` không crash (nên reject với message rõ).
7. Admin history result không bị lần lưu kèo/clan sau ghi đè.
8. Null payload không làm sập process.

**E2E (Playwright):**
- Tạo phòng → join 2 tab → spin → captain → draft → summary → bet → lock → history.
- Mất mạng tab captain/player → reconnect → tiếp tục đúng lượt.
- Host rời → chuyển quyền; player rời → không reload cả phòng.

**CI:** đã có — GitHub Actions chạy `npm ci`, `npm run build`, test cho push/PR vào `master`.

---

## 5. Đề Xuất Hướng Mới & Tính Năng

### 5.1 Các ý tưởng đã có trong tài liệu nhưng chưa triển khai

| Ý tưởng | Trạng thái | Ghi chú |
|---|---|---|
| Duck Race thay Spin | Chưa có code; hai bản kế hoạch đã xóa khỏi repo (P3) | Có thể tái dùng state spin hiện tại; nên làm sau khi ổn định state machine |
| Text runner / Chat UI | `ChatRunner`, `ChatConfigModal` đã bị xóa (2026-10-24); chat trong Draft vẫn dùng `SEND_CHAT` | Không cần nối lại |
| Audio/speech cho Spin V2 | Tài liệu mô tả, chưa có asset/logic | Cần file âm thanh + quyền autoplay |
| `maxFeints`, admin default spin config | Admin default spin config đã nối (P3); `maxFeints` vẫn chưa có | Chỉ còn `maxFeints` nếu muốn mở cấu hình feint |
| Excel sync wizard (chọn sheet/vùng/mapping) | **Đã bỏ toàn bộ luồng Excel/SharePoint (P1)** — parser, route, UI và `xlsx` không còn trong repo | Nếu cần nhập dữ liệu cũ, làm lại từ đầu trên nền admin ranking hiện có |
| Tier & cân bằng đội | `RANDOM_SAME_TIER` đã xử lý được phòng 2 người (mỗi người 1 tier) sau bản fix P0/P1; vẫn cần chuẩn hóa nhãn tier khi thiếu dữ liệu | Kiểm tra lại khi mở rộng ranking |

### 5.2 Tính năng mới đề xuất

> Trạng thái 2026-10-24: Phase 0/1/2/2B/2C và toàn bộ P2/P3 đã xong (chỉ còn log rotation của P2-15). Trong bảng dưới, #1–#4 đã triển khai; #5 (import Excel lịch sử) đã bỏ theo yêu cầu; #11 mới có hồ sơ/leaderboard cơ bản. Ban phase và series BO3/BO5 đã bỏ khỏi phạm vi.

| # | Nhóm | Tính năng | Giá trị | Effort |
|---|---|---|---|---|
| 1 | Ranking | **Xếp hạng kéo thả 1→N sau mỗi đợt quay tộc/hệ** (Summary; mỗi đợt = 1 trận; host/admin chỉnh) | Biến mỗi đợt quay thành một trận có kết quả thực | M |
| 2 | Ranking | **Tự động chốt thắng/thua khi đủ 3 trận**: tổng điểm hạng theo đội, đội điểm cao hơn thua, cập nhật W/L từng người | Bỏ nhập tay, kết quả nhất quán | M |
| 3 | Leaderboard | **BXH điểm hạng trung bình 5 trận gần nhất** + W/L, lọc theo mùa/khoảng ngày | Đánh giá phong độ, tạo động lực thi đấu | M |
| 4 | Identity | **Tài khoản nội bộ signIn/signOut** (một phương thức duy nhất: tên đăng nhập + mật khẩu) + claim hồ sơ cũ | Danh tính ổn định, chống mạo danh/trùng tên | M |
| 5 | Data | **Import lịch sử Excel** (staging, alias, idempotent, rollback) | Giữ dữ liệu cũ, không mất lịch sử | M/L |
| 6 | Gameplay | **Auction Draft** (captain đấu giá người chơi theo ngân sách) | Định dạng thứ hai cho cộng đồng | L |
| 7 | Fairness | **Provably fair spin** (commit–reveal seed + trang audit/hash) | Tăng niềm tin cho giải có thưởng | M |
| 8 | Fairness | **ELO/Glicko (tùy chọn nâng cao)** bên cạnh BXH điểm hạng trung bình | Xếp hạng dài hạn chính xác hơn | M |
| 9 | Streaming | **OBS/broadcast overlay** (scoreboard, pick ticker, countdown, QR join) | Phục vụ streamer — nhóm người dùng chính | M |
| 10 | Streaming | **Recap card image + OG link** tự sinh từ kết quả/clan/kèo | Dễ chia sẻ lên Facebook/Discord, tăng viral | S |
| 11 | Social | **Hồ sơ người chơi** (lịch sử, win rate, H2H, tier trend, badge captain) | Giữ chân người chơi sau mỗi trận | M |
| 12 | Social | **Season/ladder + reward cosmetic** | Tạo lý do quay lại dài hạn | L |
| 13 | Ops | **Tournament/season manager** (đăng ký, check-in, bracket, seeding) | Mở rộng từ tool chia đội thành nền tảng giải đấu | L |
| 14 | Ops | **Redis-backed rooms + Socket.IO adapter** | Zero-downtime deploy, scale ngang | L |
| 15 | Ops | **Admin audit log & role-based access** | Bắt buộc nếu mở public | M |
| 16 | Gameplay | **Spectator mode + reaction/danmaku cho người xem ngoài phòng** | Tăng tính show khi stream | S/M |
| 17 | Fairness | **Team balancing gợi ý trước draft** (chia tier, dự báo chênh lệch) | Giảm tranh cãi khi chia đội | S |

### 5.3 Lộ trình đề xuất

**Phase 0 — ĐÃ XONG (nhánh `fix/p0-security-and-stability`)**
1. Socket auth + host/captain guard.
2. Admin auth + CORS + SSRF fix.
3. Reset tại chỗ.
4. State transition + clear timer + crash guards.
5. Test integration cho 4 mục trên.

**Phase 1 — ĐÃ XONG: ổn định & UX**
1. Disconnect/leave/host transfer đúng (ca captain disconnect khi `turnTimeout = 0`).
2. Reconnect token + bỏ alert storm.
3. Validation zod + giới hạn phòng (P1-8).
4. Persistence consistency + index + TTL (P1-5).
5. History/Admin error handling.
6. CI + bộ test hồi quy server (hiện 48 test, không cần MongoDB) + Fisher-Yates bằng `crypto.randomInt` (P1-7).

**Phase 2 — ĐÃ XONG: Ranking & Leaderboard**
1. Chốt luật tính điểm (hạng 1 = 1 điểm, điểm thấp tốt hơn; xem 5.5.2).
2. Data model `PlayerProfile` + kết quả xếp hạng trong `Room`/lịch sử + index.
3. API + socket cho xếp hạng kéo thả, khóa từng trận, quyền host/admin.
4. UI Summary: kéo thả 1→N, tiến độ 0/3, tự chốt series, hiển thị W/L.
5. Player registry + alias/claim. **Import Excel lịch sử đã bỏ theo yêu cầu** — không còn trong phạm vi.
6. Trang Leaderboard: điểm hạng trung bình 5 trận gần nhất, W/L, bộ lọc.
7. Test tính điểm/tie/quyền đã có ở mức server; chưa có E2E.

**Phase 2B — ĐÃ XONG: Tài khoản nội bộ**
1. Đăng ký/đăng nhập/đăng xuất bằng **tên đăng nhập + mật khẩu** (một phương thức duy nhất, không OAuth/email).
2. Mật khẩu hash, JWT trong cookie httpOnly (`bp_token`, 2 tháng) — chưa có khóa tạm khi sai nhiều lần.
3. Liên kết hồ sơ đã claim/link legacy, admin reset mật khẩu, trang cá nhân cơ bản.

**Phase 2C — ĐÃ XONG: Ổn định P2 + vệ sinh P3**
1. P2-1 → P2-14 (P2-10 và P2-12 xong sau cùng, chưa commit).
2. Toàn bộ P3 (commit `413271d`).
3. Còn lại: phần log rotation tự động của P2-15 (xem 2.4).

**Phase 2D — ĐÃ XONG (2026-10-24, chưa commit): Xếp hạng theo tài khoản**
1. Leaderboard chỉ trả tài khoản đã đăng ký; khách/thêm thủ công bị loại.
2. Một phòng FINISHED = một trận (tổng 3 đợt LOCKED); W/L/D theo `winningTeamId`, hòa khi null.
3. Admin nhập tay W/L/D + tối đa 5 điểm trận từ tab Người dùng và Hồ sơ; API admin PUT/DELETE.
4. Điểm thủ công là record cũ nhất, tự lùi khỏi cửa sổ 5 trận khi có trận thật; hồ sơ claim và leaderboard dùng cùng logic.
5. Tab Cheat Sheet: lưới toàn bộ tài khoản × N trận gần nhất (Game 1/2/3/Sum), cột tên và Điểm TB sticky hai bên; lọc ngày/số trận/tìm tên nhưng điểm TB luôn tính 5 trận gần nhất từ toàn bộ lịch sử.
6. 17 test mới (`leaderboard.test.cjs`), tổng 48 test server; build shared/server/web sạch; đã kiểm tra UI thật (sticky, lọc ngày, ô không tham gia bị mờ).

**Phase 3 — CHƯA LÀM (dài hạn)**
1. Auction draft.
2. Provably fair spin + audit.
3. OBS overlay + recap card.
4. Tournament manager.
5. Redis adapter / horizontal scaling.
6. Season & reward.

### 5.4 Top 5 nên làm ngay

1. **Hardening còn lại** — strip `socketId` khỏi broadcast, audit log admin, rate limit riêng cho auth/join/bet và socket.
2. **Vận hành** — log rotation tự động (P2-15), thống nhất `ecosystem.config.js` với `apps/server/.env`, health Redis nếu dùng, adapter Socket.IO khi cần scale.
3. **Chất lượng** — thêm lint + test web/E2E để khóa hồi quy UI, bổ sung integration socket thật.
4. **Provably fair spin** — cần nếu mở giải có thưởng: commit–reveal seed + trang audit.
5. **Chọn một hướng Phase 3** — ưu tiên theo giá trị/effort: recap card + OBS overlay (S/M, phục vụ streamer), auction draft (L), tournament manager (L).

### 5.5 Thiết kế chi tiết: Ranking, Leaderboard, Tài khoản & Import Excel

> Ghi chú 2026-10-24: phần ranking/leaderboard/tài khoản đã được triển khai (xem 5.3), sau đó chỉnh theo yêu cầu sản phẩm (xem 2.6): 3 đợt = 1 trận, leaderboard chỉ tính tài khoản, admin seed W/L/D + điểm 5 trận. Hai quyết định tiếp theo đã thay đổi thiết kế dưới đây: **P1 bỏ toàn bộ luồng Excel/SharePoint** (kể cả import lịch sử ở 5.5.7) và **P2 bỏ `PlayerProfile`** — thống kê giờ khóa thẳng theo `User._id` vì mỗi entry xếp hạng đã mang `userId` (P0). Toàn bộ mục 5.5 chỉ còn là thiết kế ban đầu, giữ làm hồ sơ.

#### 5.5.1 Luồng nghiệp vụ

1. Phòng chạy `ClanRerollView` như hiện tại: 3 đợt quay tộc/hệ (`ClanRollResult`). **Mỗi đợt quay được tính là 1 trận (1 `RankedMatch`).**
2. Ngay tại Summary (sau khi đợt quay được reveal), host hoặc admin mở panel **Xếp hạng**, kéo thả toàn bộ người chơi tham gia đợt đó thành thứ tự **1 → N** (N = số người chơi, ví dụ 8).
3. Host bấm **Khóa trận** cho từng đợt. Trận chuyển `DRAFT → LOCKED`; mọi người thấy thứ hạng và điểm đội.
4. Khi cả **3/3 trận đã LOCKED**, server tự **chốt series**: tính tổng điểm hạng của từng đội và từng người, xác định thắng/thua, cập nhật W/L (một lần, idempotent).
5. Leaderboard hiển thị **điểm hạng trung bình của 5 trận gần nhất** mà người đó tham gia, kèm W/L và số trận đã tính.
6. Trước khi có tài khoản, mỗi người chơi được ánh xạ vào một `PlayerProfile` qua tên hiển thị + alias; sau này signIn để "claim" hồ sơ đó.

#### 5.5.2 Quy ước điểm & cách xác định thắng thua

- **Điểm hạng (placement points)** mặc định = thứ hạng: hạng 1 = 1 điểm, hạng N = N điểm. **Điểm càng thấp càng tốt.**
- **Điểm đội trong 1 trận** = tổng điểm hạng của các thành viên đội đó.
- **Đội có tổng điểm cao hơn thua** (đúng yêu cầu). Nếu bằng nhau: mặc định `DRAW`, cấu hình được tie-break: (a) hòa, (b) đội có người hạng 1 thắng, (c) đội có tổng hạng của captain thấp hơn thắng.
- **W/L người chơi** cộng theo kết quả đội ở từng trận: thắng +1, thua +1, hòa +0 (hoặc cột D riêng).
- **Series** hiển thị thêm tổng điểm 3 trận và số trận thắng của mỗi đội; series có thể quyết định bằng số trận thắng hoặc tổng điểm — cần chốt (xem 5.5.9).
- **Leaderboard** = trung bình cộng điểm hạng của tối đa 5 trận `LOCKED` gần nhất, sắp theo `lockedAt`. Người chưa đủ 5 trận hiển thị "tạm thời (x/5)". Điểm thấp xếp trên.
- Trận nhập từ Excel có thể không có thông tin đội; khi đó chỉ tính điểm hạng cá nhân cho leaderboard, không cộng W/L đội (đánh dấu `source: IMPORT`, `teamResult: null`).

#### 5.5.3 UI trên Summary

- Panel `RankingPanel` đặt dưới `ClanRerollView` (SummaryView hiện render ở dòng ~454).
- Ba tab/nút theo đợt: `Đợt 1 · 2 · 3`, mỗi tab hiển thị trạng thái `Chưa xếp hạng / Nháp / Đã khóa`.
- Danh sách kéo thả (dnd-kit) hiển thị avatar, tên, đội, tier; thứ tự 1→N. Hỗ trợ bàn phím (mũi tên lên/xuống) để không phụ thuộc chuột.
- Nút **Lưu nháp** (chỉ host/admin thấy), **Khóa trận**, **Mở khóa** (chỉ admin, có xác nhận).
- Thanh tiến độ `2/3 trận đã khóa`; khi đủ 3, banner tổng kết series + bảng W/L từng người.
- Sau khi khóa, người chơi thường chỉ xem; mọi sửa đổi phải qua admin và được ghi audit.
- Admin có thể sửa qua `AdminView` với `x-admin-token`, không cần ở trong phòng.

#### 5.5.4 Data model đề xuất (Mongo)

```ts
// Một trận = một đợt quay tộc
interface RankedMatch {
  _id: ObjectId;
  seriesId: string;          // = roomCode + thời điểm bắt đầu series, hoặc roomId
  roomCode: string;
  roundIndex: 0 | 1 | 2;
  seasonId?: string;
  playedAt: Date;            // thời điểm trận (dùng cho trận import)
  matchKey?: string;         // khóa chống trùng khi import Excel
  status: 'DRAFT' | 'LOCKED';
  participants: Array<{
    playerId: string;        // ID trong phòng
    profileId: ObjectId;     // PlayerProfile
    displayName: string;     // snapshot
    teamId?: string;
    placement: number;       // 1..N
    points: number;          // mặc định = placement
  }>;
  teamTotals: Array<{ teamId: string; totalPoints: number; rank: number; result: 'WIN' | 'LOSS' | 'DRAW' }>;
  winningTeamId?: string | null;
  source: 'ROOM' | 'IMPORT';
  enteredBy?: string;        // playerId hoặc 'admin'
  lockedBy?: string;
  lockedAt?: Date;
  importBatchId?: ObjectId;
  createdAt: Date;
  updatedAt: Date;
}
// Index: { seriesId: 1, roundIndex: 1 } unique; { 'participants.profileId': 1, lockedAt: -1 }

interface PlayerProfile {
  _id: ObjectId;
  canonicalName: string;     // đã chuẩn hóa
  displayName: string;
  aliases: string[];         // tên cũ / tên trong Excel
  userId?: ObjectId;         // liên kết tài khoản sau này
  claimStatus: 'UNCLAIMED' | 'CLAIMED' | 'MERGED';
  mergedInto?: ObjectId;
  createdAt: Date;
  updatedAt: Date;
}
// Index: { canonicalName: 1 } unique; { aliases: 1 }; { userId: 1 }

interface PlayerStat {
  profileId: ObjectId;
  seasonId?: string;
  matchesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  totalPoints: number;
  last5: Array<{ matchId: ObjectId; points: number; lockedAt: Date }>; // tối đa 5
  updatedAt: Date;
}

interface ImportBatch {
  _id: ObjectId;
  fileName: string;
  uploadedBy: string;
  status: 'STAGED' | 'VALIDATED' | 'COMMITTED' | 'ROLLED_BACK';
  rowCount: number;
  validCount: number;
  errorCount: number;
  errors: Array<{ row: number; message: string }>;
  aliasMapping: Record<string, string>; // tên Excel -> profileId
  committedAt?: Date;
}
```

- **Nguồn sự thật là `RankedMatch`.** `PlayerStat` chỉ là bảng tổng hợp (cache) để đọc nhanh; khi sửa/mở khóa, **tính lại từ toàn bộ trận LOCKED** thay vì cộng/trừ delta — tránh lệch số.
- `last5` có thể bỏ và query aggregate trực tiếp; chỉ giữ nếu cần tối ưu. Ở quy mô cộng đồng nhỏ, aggregate từ `RankedMatch` là đủ và ít lỗi hơn.
- Import idempotent: hash `(seasonId, matchKey/playedAt, roundIndex, canonicalName)`; trùng thì bỏ qua, ghi báo cáo.

#### 5.5.5 Socket event & REST API

| Loại | Tên | Quyền | Mô tả |
|---|---|---|---|
| Socket | `RANKING_SAVE` | host/admin | Lưu nháp thứ hạng 1 trận (payload: `roundIndex`, `placements[]`) |
| Socket | `RANKING_LOCK` | host/admin | Khóa trận; server validate đủ người, không trùng hạng |
| Socket | `RANKING_UNLOCK` | admin | Mở khóa để sửa; kích hoạt tính lại series |
| Socket | `SERIES_FINALIZED` (server → client) | — | Thông báo đã chốt 3/3, kèm tổng điểm + W/L |
| REST | `GET /api/leaderboard?window=5&season=&limit=` | public | BXH điểm hạng trung bình |
| REST | `GET /api/profiles/:id` | public | Hồ sơ + lịch sử trận |
| REST | `POST /api/admin/imports` | admin | Upload Excel → staging |
| REST | `POST /api/admin/imports/:id/validate` | admin | Dry-run, trả lỗi/cảnh báo |
| REST | `POST /api/admin/imports/:id/commit` | admin | Ghi dữ liệu |
| REST | `POST /api/admin/imports/:id/rollback` | admin | Hoàn tác batch |
| REST | `POST /api/admin/profiles/merge` | admin | Gộp 2 hồ sơ trùng tên |

- Validate server-side: phòng `FINISHED`, đủ 3 `clanResults`, `roundIndex ∈ [0,2]`, mỗi participant đúng 1 lần, placement là hoán vị `1..N`, trận chưa LOCKED (trừ admin unlock), người gọi là host hiện tại hoặc admin.
- Mọi thao tác admin ghi `audit log` (ai, khi nào, trước/sau).

#### 5.5.6 Tài khoản: có nên làm signIn/signOut?

**Có, nhưng chỉ một phương thức tự định nghĩa: tên đăng nhập + mật khẩu nội bộ.** Không OAuth, không email magic link, không phụ thuộc dịch vụ ngoài.

- **Đăng ký:** người chơi tự chọn `username` duy nhất (3–24 ký tự, chữ/số/`._-`) và mật khẩu; `displayName` có thể khác username. Không cần email.
- **Đăng nhập:** username + mật khẩu → server cấp JWT **hạn 2 tháng** (cookie `maxAge` 60 ngày, httpOnly). `signOut` xóa cookie phiên; nếu cần thu hồi ngay khi reset mật khẩu thì thêm `tokenVersion` vào user và JWT.
- **Lưu mật khẩu:** hash Argon2id (hoặc bcrypt cost ≥ 12), không trả hash qua API, so sánh timing-safe.
- **Quên mật khẩu:** vì không có email, admin đặt lại mật khẩu tạm (hiển thị một lần) hoặc cấp mã reset; người chơi tự đổi sau khi đăng nhập. Ghi audit.
- **Liên kết dữ liệu:** tài khoản gắn với `PlayerProfile.userId`; trận trước khi có tài khoản được claim bằng cách admin gộp hồ sơ hoặc nhập mã claim. `PlayerProfile` vẫn là khóa thống kê, `User` chỉ là danh tính đăng nhập.
- **Chơi khách:** vẫn cho phép; trận của khách được gán hồ sơ qua tên/alias và có thể claim sau.
- **Bảo mật cơ bản:** rate limit login/register, khóa tạm sau N lần sai, cookie `httpOnly + secure + sameSite=lax`, không log mật khẩu.
- **Model:** mở rộng `User` hiện có thêm `username` (unique), `passwordHash`, `role: 'PLAYER' | 'ADMIN'` (tùy chọn), `lastLoginAt`; giữ `externalId` nhưng không dùng.

| Loại | Endpoint | Quyền | Mô tả |
|---|---|---|---|
| REST | `POST /api/auth/register` | public | Đăng ký username + mật khẩu |
| REST | `POST /api/auth/login` | public | Đăng nhập, set cookie phiên |
| REST | `POST /api/auth/logout` | user | Đăng xuất, xóa phiên |
| REST | `GET /api/auth/me` | user | Phiên hiện tại + profile liên kết |
| REST | `POST /api/auth/change-password` | user | Đổi mật khẩu |
| REST | `POST /api/admin/users/:id/reset-password` | admin | Reset mật khẩu tạm |

- Lộ trình vẫn 2 bước: **registry + claim trước** (Phase 2) để leaderboard và import Excel chạy được, rồi mới bật đăng nhập (Phase 2B). Khi chưa có tài khoản, mọi thứ hoạt động như hiện tại.

#### 5.5.7 Import Excel lịch sử — ĐÃ BỎ (2026-10-24)

> DB mới xem như hệ thống mới, không còn nguồn Excel/SharePoint: `excelParser.ts`, `sharepointFetcher.ts`, các route sync và biến môi trường tương ứng đã xóa ở P1. Phần dưới giữ như hồ sơ thiết kế cũ, không còn trong phạm vi.

**Bước 0 — phân loại dữ liệu hiện có:**
- **Loại A: có dữ liệu từng trận** (ngày, người, đội, thứ hạng/kết quả) → import thành `RankedMatch`, tính được leaderboard 5 trận gần nhất.
- **Loại B: chỉ có tổng hợp** (tổng trận, thắng, thua, điểm) → **không thể tái tạo lịch sử 5 trận**. Khi đó chỉ import vào `PlayerStat` dưới dạng `legacy` để hiển thị "thành tích trước đây", **không trộn** vào điểm trung bình 5 trận; hoặc chọn mốc cutover và bắt đầu leaderboard từ mốc đó.
- Cần người vận hành xác nhận Excel đang ở loại nào (xem 5.5.9).

**Quy trình import:**
1. **Template chuẩn** (CSV/XLSX): `season`, `match_date`, `match_key` (hoặc số đợt), `player_name`, `team`, `placement`, `result` (tùy chọn), `notes`.
2. **Upload → staging**: lưu file + raw rows vào `ImportBatch`, chưa đụng dữ liệu chính.
3. **Chuẩn hóa tên**: trim, Unicode NFC, bỏ khoảng trắng thừa, so khớp `PlayerProfile.aliases`; tên mới → tạo profile `UNCLAIMED` (có cờ).
4. **Dry-run/validate**: báo lỗi trùng tên, thiếu placement, trùng `(match_date, match_key, player)`, placement không phải hoán vị, ngày không hợp lệ, đội không khớp.
5. **Alias mapping UI**: admin gán tên Excel → hồ sơ; lưu mapping để lần sau tự động.
6. **Commit**: ghi `RankedMatch` + tính lại `PlayerStat`; gắn `importBatchId`.
7. **Rollback**: xóa theo `importBatchId` và tính lại; không ảnh hưởng dữ liệu phòng.
8. **Đối soát**: báo cáo số trận/người, so sánh với Excel; chạy song song 1–2 tuần trước khi chuyển hẳn.

**Lưu ý kỹ thuật:**
- Tái dùng `excelParser.ts` và luồng SharePoint đã hardened SSRF; giới hạn dung lượng, timeout, chỉ https + `*.sharepoint.com` (hoặc upload file trực tiếp).
- Không import file có công thức tùy ý; đọc giá trị, không eval.
- Lưu file gốc + hash để audit.
- Import theo lô nhỏ (ví dụ 500 dòng) để dễ rollback.
- Excel là nguồn tạm; sau cutover, app là nguồn chính, Excel chỉ để xuất báo cáo.

#### 5.5.8 Tiêu chí nghiệm thu

- Host xếp hạng đủ N người, khóa 3 trận; server từ chối nếu thiếu/trùng hạng hoặc người ngoài phòng.
- Sau trận thứ 3, W/L và điểm series tự cập nhật đúng, **không cộng trùng** khi bấm lại hoặc khi sửa kết quả.
- Admin mở khóa/sửa thì toàn bộ `PlayerStat` và leaderboard được tính lại khớp.
- Leaderboard hiển thị đúng trung bình 5 trận gần nhất, có nhãn "tạm thời" khi <5 trận; sắp xếp điểm thấp trước.
- Import Excel: dry-run chặn được dữ liệu sai; commit idempotent; rollback sạch.
- Không ảnh hưởng luồng chơi hiện tại khi không bật tính năng (feature flag `ENABLE_RANKING`).

#### 5.5.9 Câu hỏi cần chốt trước khi code

1. **Excel hiện có dạng nào** — loại A (từng trận) hay loại B (tổng hợp)? Có thể gửi 1 file mẫu (ẩn tên nếu cần) để thiết kế template chính xác.
2. **Quy ước điểm**: dùng thứ hạng 1..N (thấp tốt) hay điểm nghịch đảo (cao tốt)? Có cần trọng số cho hạng 1 không?
3. **Số người mỗi trận**: luôn 8, hay 4/6/8/10 tùy phòng? Đội có luôn 2 đội không, hay nhiều đội?
4. **Đội không đều** (ví dụ 4v6): dùng tổng điểm (đội đông bất lợi) hay điểm trung bình?
5. **Tie-break**: hòa hay ưu tiên đội có người hạng 1 / captain hạng thấp hơn?
6. **Đúng 3 đợt quay** là cố định hay cấu hình được? Nếu phòng chỉ quay 2 đợt thì sao?
7. **Admin sửa bằng cách nào**: nhập `ADMIN_TOKEN` trên web admin hiện có, hay cấp tài khoản admin riêng?
8. **Bet/kèo** có liên quan đến kết quả ranking không (ví dụ kèo thắng thua đội dựa trên W/L mới), hay giữ độc lập?
9. **Đăng nhập**: username có được đổi sau khi tạo không? Quên mật khẩu xử lý bằng admin reset đúng không? Có cần role `ADMIN` trên tài khoản hay tiếp tục dùng `ADMIN_TOKEN`?
10. **Leaderboard**: tối thiểu bao nhiêu trận để xếp hạng chính thức (ví dụ 3)? Có chia mùa không, mùa dài bao lâu?
11. **Mốc cutover Excel**: import toàn bộ lịch sử hay chỉ từ một ngày? Dữ liệu tổng hợp cũ hiển thị riêng hay bỏ?
12. **Trùng tên**: hai người cùng tên xử lý thế nào — admin gộp/tách thủ công?

#### 5.5.10 Ước lượng công sức

| Hạng mục | Effort | Ghi chú |
|---|---|---|
| Data model + migration + API ranking | M | 3–5 ngày |
| UI kéo thả + khóa + tiến độ series | M | 3–5 ngày |
| Tính điểm/W-L idempotent + test | S/M | 2–3 ngày |
| Player registry + alias/claim | M | 3–5 ngày |
| Import Excel staging/dry-run/commit/rollback | M/L | 5–8 ngày |
| Leaderboard + hồ sơ cơ bản | M | 3–5 ngày |
| Auth nội bộ username/password + JWT cookie | S/M | 3–5 ngày |
| **Tổng Phase 2 + 2B** | **L** | **4–5 tuần** |

---

## 6. Phụ Lục

### A. Lệnh chạy & kiểm tra

```bash
npm install
npm run build
npm test             # 48 test server, chạy trên dist
npm run lint         # ESLint (0 lỗi, 19 cảnh báo exhaustive-deps)
npm run dev          # server :4000 + web :5000
npm run dev:server
npm run dev:web
```

Biến môi trường tham khảo: `apps/server/.env.example` (`PORT`, `CORS_ORIGIN`, `DATABASE_URL`, `ADMIN_TOKEN`, `JWT_SECRET`, `JWT_EXPIRES_DAYS`, `TRUST_PROXY`, `HTTPS_ENABLED`). `src/config.ts` gọi `dotenv.config()` nên file `.env` được nạp theo thư mục làm việc của tiến trình: `npm start`/`npm run dev:server` chạy trong `apps/server` nên đọc `apps/server/.env`, còn PM2 đặt `cwd` ở thư mục gốc nên đọc `.env` ở gốc. `REDIS_URL` và các biến SharePoint đã bỏ cùng tính năng tương ứng.

### B. Giới hạn của đánh giá

- Đây là review tĩnh; các lỗi P0/P1 được xác minh bằng đọc mã và đối chiếu luồng, chưa khai thác thực tế.
- Chưa chạy load test/animation profiling; các nhận xét hiệu năng dựa trên cấu trúc code và dữ liệu broadcast.
- Chưa review nội dung toàn bộ tài liệu thiết kế (dài ~5.300 dòng); chỉ đối chiếu các điểm ảnh hưởng trực tiếp đến code.
- Điểm số ở mục 1.3 mang tính chủ quan, dùng để so sánh ưu tiên chứ không phải chuẩn đo lường.

### C. Việc nên làm tiếp theo

- Duy trì test hồi quy khi sửa state machine/socket/leaderboard; bổ sung integration socket và E2E theo 4.2.
- Xử lý các mục còn mở ở 3.1 (rate limit hành vi, audit log, strip `socketId`, rotate secret) và log rotation tự động của P2-15.
- Thống nhất env contract giữa `npm start`, PM2 và tài liệu.
- Dọn `RESET_ROOM` (server): UI gọi đã bị xóa từ lâu, event chỉ còn là nợ kỹ thuật — bỏ handler và service nếu không muốn giữ lối "reset tại chỗ".
- Gỡ dần 19 cảnh báo `react-hooks/exhaustive-deps` theo từng file, không bật mức error để không chặn CI.
- Chọn hướng Phase 3 (5.4) trước khi bắt đầu code; không còn import Excel lịch sử trong phạm vi.
- Theo dõi dữ liệu manual ranking sau khi người chơi có trận thật: kiểm tra định kỳ rằng điểm thủ công đã lùi khỏi cửa sổ 5 trận và không cần chỉnh tay.
