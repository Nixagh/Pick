# Kế hoạch: danh sách "chưa vào phòng" · spin skibidi & hunter · thoại model nhân vật · ẩn điểm từng đợt

- Ngày: 2026-11-12
- Nhánh: `feat/spin-events-lobby-dialogue`
- Trạng thái: **ĐÃ TRIỂN KHAI XONG (2026-11-12)** — 4 mục, build/test/lint xanh, đã kiểm chứng trên trình duyệt. Xem mục 7 và 8.
- Gồm 4 mục: (1) lobby, (2) hai màn spin mới, (3) câu thoại, (4) ẩn điểm từng đợt ở Summary.

---

## 0. Hiện trạng (đã kiểm chứng bằng code)

| Ý | Hiện trạng | Bằng chứng |
| --- | --- | --- |
| Vùng "ai chưa vào phòng" trong lobby | **Chưa có**. Lobby chỉ liệt kê người đang trong phòng (`room.allPlayers`) | `apps/web/src/components/lobby/LobbyPlayersPanel.tsx:55,174-334` |
| Endpoint trả toàn bộ tài khoản cho client thường | **Chưa có bản phù hợp**. `/api/leaderboard/cheatsheet` public và trả cả ma trận trận; `/api/admin/users` đòi admin token dùng chung | `apps/server/src/routes/leaderboardRoutes.ts:69-86`; `apps/server/src/routes/adminRoutes.ts:46,52-65`; `apps/web/src/lib/adminApi.ts:26-31` |
| Hàm lấy mọi tài khoản phía server | **Đã có** `findAccounts()` nhưng **không projection** → kéo cả `passwordHash`, `gachaPity`, `avatarUrl` (data URL ≤200KB/người) | `apps/server/src/repositories/UserRepository.ts:104-109`; `apps/server/src/services/room/players.ts:3,7-16` |
| Spin V2: số sự kiện | 5 event (`ufo`, `lightning`, `sunbeam`, `police`, `tornado`) + 3 theme palette (`DAY/NIGHT/GLOOMY`) | `packages/shared/src/types.ts:167-168`; `apps/web/src/components/spin/ParkScene.tsx:38-138` |
| Thêm event mới cần đụng bao nhiêu nơi | 13 điểm, trong đó 4 registry `Record<PickEventType, …>` bắt buộc đủ key (TS sẽ báo lỗi — an toàn) | `SpinEventView.tsx:18-24,26-67`; `EventEffects.tsx:353-364`; `apps/web/src/lib/sfx.ts:3-32,139-321` |
| Timeline spin | Bảng hằng số dùng chung, **không phân biệt event**; server chỉ cần tổng để auto-complete | `packages/shared/src/spinTimeline.ts:2-32`; `apps/server/src/socket/socketHandler.ts:274-277` |
| `COMPLETE_SPIN_V2_ANIMATION` | Handler server **đã có nhưng web không emit** → chốt theo timer | `socketHandler.ts:354-376` (0 kết quả grep phía `apps/web`) |
| Hiệu ứng giả định "nguồn ở trên cao chiếu xuống" | Đúng cho 5 event hiện tại; **skibidi (cuốn xuống) và hunter (ngắm ngang) đi ngược giả định này** | `EventEffects.tsx:15-43,45-88,238-301` |
| Chuyển động nhân vật | rAF tự do trong hình chữ nhật `BOUNDS` hẹp (y 54→78%), `separateAgents` 6 pass O(n²) — **không có chế độ quay vòng tròn** | `apps/web/src/hooks/useParkWander.ts:21,87-121,235-293` |
| Thoại/TTS | **Chưa có hạ tầng**: 29 sfx toàn bộ là Web Audio tổng hợp, không asset voice; TTS chỉ nằm trong docs | `apps/web/src/lib/sfx.ts:3-32`; `docs/New spin method.md:43,536-554` |
| Tương tác người xem với model | Không có (mọi lớp `pointer-events-none`, `select-none`) → "bị nhấp nhả" hiện là **feint do server sinh** | `SpinEventView.tsx:330,418-477`; `apps/server/src/services/spinEngineService.ts:29-51` |
| `prefers-reduced-motion` cho khu park | **Hoàn toàn trống** (3 chỗ reduced-motion khác không phủ `index.css:484-1140`) | `apps/web/src/index.css:268-284,1180-1186,1223-1228` |
| "Tổng điểm từng đợt" hiện sớm | Khối aside **"Điểm hạng theo đội"** trong RankingPanel luôn hiện, và sau bấm *Đồng bộ từ game* thì `dirty=true` → render `previewTeamResults` ngay | `apps/web/src/components/RankingPanel.tsx:160-162,597-632,628` |
| Điều kiện "đủ 3 đợt" | Server chỉ set `finalizedAt` khi cả 3 đợt `LOCKED`; web đã có sẵn cờ `seriesFinalized` | `apps/server/src/services/room/ranking.ts:148-223`; `RankingPanel.tsx:164-165` |

---

## 1. Lobby: vùng "những người chưa vào phòng"

### 1.1 Nguồn dữ liệu — khuyến nghị endpoint mới, mỏng

`GET /api/accounts/roster?room=<CODE>` trong `apps/server/src/routes/accountRoutes.ts`, `requireAuth`:

```ts
// response
{ total: number, truncated: boolean, entries: Array<{ id, displayName, avatarUrl, cosmetics }> }
```

- Tái dùng 3 mảnh có sẵn: `getLeaderboardSource()` (cache 6h, `services/leaderboard/sourceCache.ts:16-76`) → `buildAccountLookup(users)` (`services/leaderboard/accounts.ts:23-59`, đã lọc doc có `username`) → trừ `Set(player.userId)` của `room.allPlayers`.
- **Không** dùng `/api/leaderboard/cheatsheet`: payload là ma trận trận × toàn bộ tài khoản, `limit` không cắt `players` (`services/leaderboard/cheatSheet.ts:95-119`), và nó public.
- **Không** dùng `/api/admin/users`: lộ admin token dùng chung, trả cả `role`/`gachaTokens`/`manualRanking`.
- Thêm `UserRepository.findIdentities()` với `.select('username displayName avatarUrl equippedCosmetics')` — **bắt buộc**, vì `avatarUrl` là data URL tới 200KB/người; không projection thì response có thể hàng chục MB.
- Chặn `limit` cứng 300 + cờ `truncated`; `total` đếm bằng `countDocuments` để hiện "còn N người nữa".
- Quyền: `requireAuth` (lobby vốn đã bắt buộc cookie — `socketHandler.ts:164-169`). Cân nhắc giới hạn chỉ host/temp-host của phòng đó (`services/room/access.ts`) — **quyết định D1**.

### 1.2 UI

- Component mới `apps/web/src/components/lobby/LobbyIdlePlayersPanel.tsx` (named export, không barrel, theo quy ước `components/lobby/`).
- Copy nguyên pattern chip + tooltip CSS-only của `BetPanel.tsx:206-240`: `PlayerAvatar` `h-7 w-7` **`zoomable={false}`** (tránh sinh `<button>` trong `<span title>`), `<span role="tooltip">` hiện `PlayerName` khi `group-hover`/`group-focus-within`, `tabIndex={0}` để bàn phím tới được, cắt 12 chip + `+N`.
- Khóa so khớp: `player.userId` → fallback `normalizePlayerName(displayName)` (như `accounts.ts:20`), vì Player cũ có thể thiếu `userId` (`types.ts:51`).
- Làm mới: key `queryCache` `roster:<roomCode>` TTL ≤60s; **chỉ** refetch khi `room.allPlayers.length` đổi hoặc bấm nút Làm mới — không refetch mỗi `ROOM_STATE_UPDATE` (broadcast dồn dập).
- Vị trí — **đã chốt (D2): NGAY TRÊN danh sách người chơi** trong `LobbyPlayersPanel`, tức giữa box thông báo (`:102-104`) và khối điều khiển/lưới (`:106-172`/`:174-334`). Lý do chọn trên thay vì dưới: host mở lobby là muốn biết "ai còn thiếu" trước khi bấm chọn người tham gia, và khối này ngắn (1 hàng chip) nên không đẩy lưới xuống xa.
  - Khi danh sách trống (mọi người đều đã vào) → ẩn hẳn khối, không hiện khung rỗng.
  - Khi `truncated` → dòng "còn N người nữa" + nút "Xem hết" mở modal nhỏ dạng danh sách (tái dùng `PlayerIdentity`).
  - Phương án dự phòng nếu về sau khối này dài: dồn vào section "Nâng cao" của `LobbyConfigPanel.tsx:700-955`.
- Thêm dòng đếm: "Chưa vào phòng: N" + ghi chú nhỏ "Chỉ hiện tên và ảnh, không hiện điểm".

Chi phí ước tính: 0.5 ngày server + 0.5 ngày UI.

---

## 2. Spin V2: thêm sự kiện `skibidi` (bồn cầu) và `hunter` (ngắm bắn)

### 2.1 Quyết định kiến trúc trước khi vẽ

1. **Hai màn mới là `PickEventType`, không phải `SpinTheme`** — theme chỉ là palette 31 token (`ParkScene.tsx:38-138`), còn khác biệt ở đây là *cách bắt người*. Thêm `PickEventType = … | 'skibidi' | 'hunter'` (`types.ts:167`).
2. **Tách scene theo event**: `SCENE_BY_EVENT: Partial<Record<PickEventType, 'park' | 'bathroom'>>`. `skibidi` dùng `SkibidiScene.tsx` mới (bồn cầu + gạch men + vũng nước); `hunter` **dùng lại ParkScene** + overlay scope toàn màn hình.
3. **Registry hoá 3 chỗ switch hard-code** để thêm event = thêm 1 entry: `EventEffects.tsx:353-364` → `EFFECT_REGISTRY: Record<PickEventType, FC<EffectProps>>`; `SpinEventView.tsx:18-24 CAPTURE_SFX` và `:26-67 EVENT_META` giữ nguyên `Record` (TS buộc đủ key).
4. **Timeline theo event**: `SPIN_V2_TIMELINE` giữ default, thêm `EVENT_TIMELINE_OVERRIDES: Partial<Record<PickEventType, Partial<Timeline>>>` (skibidi cần `capture` dài hơn vì có động xoay + cuốn; hunter `lock` ngắn, `capture` vừa). `getSpinV2DurationMs(feintCount, winnerCount, event)` — **server và client cùng đọc** (`socketHandler.ts:274-277` và `SpinEventView.tsx:16`).
5. **Nối `COMPLETE_SPIN_V2_ANIMATION` cho client emit thật** (handler `socketHandler.ts:354-376` đã có, thiếu emit): khi event mới dài hơn, host bấm Xong sẽ không bị timer đá ngang. Giữ nguyên guard `status === 'SPINNING'` để idempotent.

### 2.2 Việc phải sửa theo chuỗi (13 điểm)

| # | File | Nội dung |
| --- | --- | --- |
| 1 | `packages/shared/src/types.ts:167,102-108` | enum event + `eventProbabilities` thêm 2 key (khai **optional** để config cũ không chết) |
| 2 | `packages/shared/src/spinTimeline.ts` | overrides per-event + hàm tính tổng theo event |
| 3 | `apps/server/src/services/spinEngineService.ts:6-12` | default probabilities — **phải chia lại để tổng đúng 1.0** (`spinConfigService.ts:158-160` chặn lệch >0.01). Đề xuất: ufo .50, lightning .10, sunbeam .08, police .08, tornado .07, skibidi .12, hunter .05 |
| 4 | `apps/server/src/models/SpinConfig.model.ts:6-12,25-34` | 2 field mới; doc Mongo cũ thiếu key → `readProbability` fallback đã có (`spinConfigService.ts:92-109`) nên **không cần migration** |
| 5 | `apps/server/src/services/spinConfigService.ts:13-19,26,28-40,145-161` | EVENT_KEYS + DEFAULT + validate |
| 6 | `apps/server/src/dtos/room.ts:28-34` | schema `.strict()` → thêm key, mỗi key `.optional()` |
| 7 | `apps/server/src/models/Room.model.ts:86-92` | enum + default |
| 8 | `apps/server/src/services/room/spin.ts:82-97` | (tuỳ chọn) `dialogueSeed` cho thoại mục 3 |
| 9 | `apps/server/src/socket/socketHandler.ts:272-308` | truyền event vào `getSpinV2DurationMs`; emit `COMPLETE_SPIN_V2_ANIMATION` path |
| 10 | `apps/web/src/components/spin/SkibidiScene.tsx` + `HunterScopeOverlay.tsx` (mới) | backdrop bồn cầu; overlay scope + flash đạn |
| 11 | `apps/web/src/components/spin/EventEffects.tsx` | `SkibidiToiletEffect` (xoáy nước + hút xuống, nguồn ở **dưới chân**), `HunterScopeEffect` (vignette + crosshair neo `point` + tia) |
| 12 | `apps/web/src/hooks/useParkWander.ts:21,87-121` | thêm mode `orbit` (quay vòng quanh bồn cầu) + parameter `BOUNDS` per-scene; **cap 8 model quay vòng**, phần còn lại đứng ngoài vòng |
| 13 | `apps/web/src/components/SpinEventView.tsx:18-24,26-67,99,264-265,267-327,336,421` + `index.css:591-609,1075-1140` + `lib/sfx.ts:3-32,139-321` + `AdminSpinTab.tsx:12-18,22-28` + `LobbyConfigPanel.tsx:99-118` | nhãn, caption, class `capture-skibidi/.capture-hunter`, keyframes, sfx `capture.skibidi` (xối nước: noise sweep 3000→200Hz + sub-thud) / `capture.hunter` (nổ: highpass transient + tail 55Hz), xác suất admin, mô tả lobby |

Kịch bản diễn hoạt:

- **skibidi**: `intro` mọi người dạo quanh bồn cầu → `panic` chạy vòng → `freeze` bồn cầu mở nắp → mỗi winner: `lock` (crosshair nước) → `capture` = **xoáy + cuốn tất cả model xuống**, riêng người bị chọn bị **phóng ngược lên** rồi rơi xuống (theo đúng mô tả "bị chọn thì phóng lên lại") → `done`. **Đã chốt (D3)**: mọi model đều bị nước cuốn xuống, riêng người trúng bị phóng ngược lên rồi rơi xuống.
- **hunter**: `intro/panic/freeze` giữ nguyên park; `lock` = ống nhắm sweep + zoom vào mục tiêu; `capture` = flash + giật model văng, kèm shell casing rơi; `done`.

### 2.3 Rủi ro bắt buộc xử lý kèm

1. **`prefers-reduced-motion` cho khu park đang trống hoàn toàn** — thêm block media query cho `.park-*` + 2 keyframe mới, và dùng `usePrefersReducedMotion()` (`lib/gachaFx.ts:51-65`) để chuyển sang "kết quả tức thì".
2. **Tab ẩn làm lệch CSS/JS**: `useParkWander` không có watchdog/visibilitychange (`:235-293`), phase vẫn chạy bằng `setTimeout` bị throttle. Thêm watchdog kiểu `GachaReel.tsx:183-187` hoặc chốt phase theo wall-clock.
3. **Số model**: `separateAgents` 6 pass O(n²) với `minDx=104px/minDy=112px` trong `BOUNDS` chỉ ~24% chiều cao → `n > 18` đã chồng dật. Orbit **phải cap** (đề xuất 8), phần còn lại đứng ngoài.
4. **Cân bằng xác suất**: thêm 2 event mà không chia lại thì tổng ≠ 1 → admin lưu config sẽ lỗi (`spinConfigService.ts:158-160`), và `hydrate` doc cũ sẽ rơi về default.
5. **Config cũ trong phòng đang mở**: `RoomConfigPatchSchema` `.strict()` → nếu để key mới `required`, host dùng bundle cũ sẽ bị từ chối `UPDATE_CONFIG`.

Chi phí ước tính: nền tảng (registry + timeline per-event + plumbing config) 1 ngày; `hunter` 1–1.5 ngày; `skibidi` 2.5–3 ngày (scene + orbit + keyframes + sfx). **Tổng ~5 ngày.**

---

## 3. Câu thoại cho model nhân vật

### 3.1 Nguyên tắc

- **Server sinh `dialogueSeed`, client chỉ map seed → câu** (thêm `dialogueSeed?: number` vào `SpinResult`, `room/spin.ts:82-97`). Lý do: kết quả nằm trong `spinState.spinResult` ngay từ `ROOM_STATE_UPDATE`; nếu client tự chọn câu theo `Math.random()` thì (i) mỗi người xem một kiểu, (ii) câu "tiết lộ người chọn khác" sẽ **lộ kết quả qua DOM/network trước phase `done`**.
- Thoại là **phụ đề, không chặn luồng**: bubble `pointer-events-none`, không đổi timeline, độ dài hiển thị nằm trong `winnerCapture`/`winnerRevealCapture`.

### 3.2 Ba lớp, chọn theo quyết định D4

| Lớp | Nội dung | Chi phí | Rủi ro |
| --- | --- | --- | --- |
| **L1 text bubble** (khuyến nghị) | Bảng `SPIN_DIALOGUE: Record<PickEventType, { onPicked: string[]; onFeint: string[]; onRevealOther: string[]; onFlush?: string[] }>` trong `packages/shared/src/spinDialogue.ts` (server + web cùng dùng); `ParkNameTag` thêm variant `.park-name-say` (`ParkCharacter.tsx:268-282`, CSS cạnh `index.css:1105`) | ~0.5–1 ngày | Tag gốc `max-w-[94px] truncate` → cần nới width + 2 dòng; trùng chỗ với dấu `!` panic |
| **L2 audio clip** | 3 câu chữ ký/event, cần mở `uploads/voice` + `express.static` (mẫu `config.ts:50-60`) + preloading + **duration clip phải derive timeline** và server cộng vào `getSpinV2DurationMs` | 2–3 ngày | Lệch audio↔phase, autoplay policy chặn khi chưa unlock (`audioEngine.ts:166-185`), bản quyền giọng skibidi |
| **L3 TTS** | `speechSynthesis` theo mẫu `docs/New spin method.md:536-554`, gate sau Settings, mặc định tắt | 0.5 ngày | Giọng `vi-VN` không đảm bảo tồn tại, `getVoices()` rỗng lúc start, mỗi máy một chất giọng, không canh giờ chính xác, echo khi stream |

### 3.3 Thời điểm gắn thoại

- `lock`/`capture` của người bị chọn: "TA ƠI!", "KHÔNG PHẢI TÔI!", "ĐI LÀ ĐI!" (skibidi: "XỐI NƯỚC!!!", hunter: "AIM!", "PHÁP!").
- `feint` (bị nhấp nhả — server sinh, `spinEngineService.ts:29-51`): "Suýt nữa rồi…", "Trượt à?" — gắn cho decoy đang được nhắm.
- `done`: câu "tiết lộ người chọn khác" — **đã chốt (D5)**: trong `lock`/`feint` chỉ là câu trêu/tiên đoán ("Đừng có mà là tôi nha…"), còn câu công bố thật ("Hoá ra {tên} bị chọn!") chỉ hiện sau phase `done`, khi `SPIN_RESULT` đã về.

---

## 4. Summary: ẩn "Điểm hạng theo đội" tới khi đủ 3 đợt (chỉ FE)

- Đổi duy nhất: bọc thẻ `RankingPanel.tsx:598-632` bằng `seriesFinalized` (đã có ở `:165`) — **không bọc cả `<aside>`** vì `:634-704` chứa nút Sync/Lưu/Khóa mà host cần khi đang xếp từng đợt.
- Khi ẩn, hiện 1 dòng hint: "Tổng điểm từng đợt hiện sau khi khóa đủ 3 trận" để không thành khoảng trống.
- Không đụng server/API/socket: `previewTeamResults` vẫn tính, `SAVE_RANKING`/`LOCK_RANKING` giữ nguyên.
- Mở khóa 1 đợt → server xóa `finalizedAt` (`services/room/ranking.ts:266-283`) → khối tự ẩn lại, đúng ý.
- Đồng nhất (tuỳ D6): `AdminRankingEditorModal.tsx:424-456` (gate `lockedCount === 3`) và `RankingHistorySection.tsx:196-215` (gate `finalized` có sẵn ở `:26`). Nếu làm cả ba thì thêm helper `isSeriesSealed(ranking)` vào `apps/web/src/lib`.
- Harness `tools/video/trailer.cjs:275` chỉ chờ nhãn "Chốt kèo", không bấm khối này → không vỡ.

Chi phí: ~30–45 phút.

---

## 5. Thứ tự triển khai đề xuất

1. **Mục 4** (ẩn điểm đợt) — nhỏ, tách commit riêng, merge được ngay.
2. **Mục 1** (roster lobby) — endpoint + UI, có test `accountRoutes`.
3. **Mục 3 L1** (thoại text) — dùng cho cả 5 event cũ, chưa cần event mới.
4. **Mục 2 nền tảng** (registry + timeline per-event + `COMPLETE_SPIN_V2_ANIMATION` + reduced-motion khu park).
5. **`hunter`** rồi **`skibidi`** (dễ → khó).
6. Test: `roomService.test.cjs:218-270` (event roll), thêm ca `getSpinV2DurationMs` theo event, ca roster endpoint; `npm run build` + `npm test` + `npm run lint`; verify trình duyệt `localhost:4000` (spin thật bằng phòng bot theo harness đã dùng).
7. Docs: cập nhật `docs/New spin method.md` + `docs/SPIN_METHOD_V2_INTEGRATION.md` (event mới, thoại), `docs/weighted-player-selection-plan.md` nếu roster đụng logic chọn.

**Không làm trong đợt này** (trừ khi D4 chọn L2/L3): asset voice, TTS làm kênh chính, sửa API/BE cho mục 4, thêm `SpinTheme` mới.

---

## 6. Rủi ro chung

| Rủi ro | Cách đỡ |
| --- | --- |
| Roster lộ danh bạ người dùng cho mọi tài khoản đã đăng nhập | `requireAuth`, chỉ trả `displayName/avatarUrl/cosmetics`, cap 300, TTL ngắn, cân nhắc chỉ host |
| `avatarUrl` data URL làm response phình | `.select()` projection + cap + `truncated` |
| Thêm event làm tổng xác suất ≠ 1 → admin không lưu được | chia lại default trong cùng commit, test `spinConfigService` |
| Event mới dài hơn nhưng server auto-complete theo tổng cũ | timeline per-event + client emit `COMPLETE_SPIN_V2_ANIMATION` |
| Skibidi/hunter vỡ giả định "nguồn trên cao" của `EventEffects` | effect tự do neo theo `point`, không dùng `Beam` |
| Orbit làm nghẹt `separateAgents` | cap 8 model quay vòng, `BOUNDS` theo scene |
| Thoại spoiler kết quả | seed từ server, câu "tiết lộ" chỉ sau `done` |
| Motion sickness / tab ẩn | thêm `prefers-reduced-motion` cho khu park + watchdog |

---

## 7. Quyết định đã chốt (2026-11-12)

| # | Câu hỏi | Chốt |
| --- | --- | --- |
| D1 | Ai xem được roster | Mặc định: **mọi tài khoản đã đăng nhập** (`requireAuth`), endpoint chỉ trả `displayName/avatarUrl/cosmetics`, cap 300 |
| D2 | Vị trí vùng "chưa vào phòng" | **Ngay trên danh sách người chơi** trong `LobbyPlayersPanel` (giữa box thông báo và lưới), ẩn khi không còn ai thiếu |
| D3 | Kịch bản skibidi | **Cuốn hết rồi phóng người trúng lên lại** |
| D4 | Mức thoại | **Chỉ text bubble (L1)** — không audio clip, không TTS |
| D5 | "Tiết lộ người chọn khác" | Câu **trêu/tiên đoán**, không lộ kết quả; câu công bố thật chỉ xuất hiện sau phase `done` |
| D6 | Phạm vi ẩn điểm đợt | **Chỉ `RankingPanel`** trong Summary; modal admin và modal lịch sử giữ nguyên |
| D7 | Chia lại xác suất 7 event | Mặc định mục 2.2#3 (ufo .50 / skibidi .12 / lightning .10 / sunbeam .08 / police .08 / tornado .07 / hunter .05) — tổng đúng 1.0 |

### 7.1 Thứ tự làm đã chốt

1. Mục 4 — gate `seriesFinalized` ở `RankingPanel.tsx:598-632` (~30 phút, commit riêng).
2. Mục 1 — `GET /api/accounts/roster` + `UserRepository.findIdentities()` (projection) + `LobbyIdlePlayersPanel` đặt trên lưới.
3. Mục 3 — `packages/shared/src/spinDialogue.ts` + `dialogueSeed` trong `SpinResult` + variant `.park-name-say`.
4. Mục 2 nền tảng — registry hoá effect/scene, timeline per-event, emit `COMPLETE_SPIN_V2_ANIMATION`, `prefers-reduced-motion` cho khu park, `orbit` mode có cap.
5. `hunter` → `skibidi`.

---

## 8. Kết quả triển khai (2026-11-12)

Commit theo thứ tự trên nhánh `feat/spin-events-lobby-dialogue`: `8acf2cb` (mục 4) →
`38151f7` (mục 1) → `691e582` (mục 3) → `bbf0e68` (mục 2: skibidi + hunter + nền tảng).

| Mục | Đã làm | Ghi chú kiểm chứng (server QA port 4000, phòng thật + partner socket) |
| --- | --- | --- |
| 1 · Ẩn điểm từng đợt | `RankingPanel.tsx:598-638` gate toàn bộ thẻ "Điểm hạng theo đội" theo `seriesFinalized`; khi chưa đủ thì hiện dòng nhắc | Server chỉ set `finalizedAt` khi cả 3 đợt `LOCKED` (`services/room/ranking.ts:188-193`) nên cờ này đúng nghĩa "đủ 3 trận". BE + API giữ nguyên, chỉ đổi FE |
| 2 · Vùng "chưa vào phòng" | `GET /api/accounts/roster?room=` (requireAuth) + `buildIdleRoster` + `LobbyIdlePlayersPanel` đặt **trên** lưới người chơi; cache 60s + nút "Làm mới"; `findAccounts()` thêm projection `-passwordHash -gachaPity` | Phòng `ZXDHU3`: 9 → **5** khi 4 partner vào phòng; bấm "Làm mới" giảm ngay từ 9 (stale) xuống 5 |
| 3 · Thoại model | `packages/shared/src/spinDialogue.ts` (4 moments/event), `SpinResult.dialogueSeed` do server sinh, `.park-name-say` + `ParkNameTag.speech` | Bắt gặp trực tiếp: "Đừng giật nước nha." (tease), "Đạn lạc, còn sống." (feint), "VIÊN ĐÂU TIÊN LÀ CỦA TÔI!" / "NẰM XUỐNG!" (picked), "KIA?!" (skibidi picked) |
| 4 · skibidi + hunter | Registry `SPIN_EVENT_TYPES`/`DEFAULT_SPIN_EVENT_PROBABILITIES`/`normalizeEventProbabilities`; timeline per-event (`spinTimelineFor`, `getSpinV2DurationMs(feints, winners, event)`); `EVENT_EFFECT` registry; `SkibidiScene`; `capture.skibidi`/`capture.hunter`; label admin | **skibidi**: 3 vòng xoáy + splash + 4 giọt nước, 4 model `is-sinking` (delay 110ms…), model trúng chạy `parkSkibidiCapture` 2.2s, stage shake, vortex `is-flushing` 0.55s; người không trúng ở lại dưới cống. **hunter**: `.hunter-scope.is-firing` 11/24 mẫu, muzzle + tracer + dấu đạn `hunter-cross`, lens `box-shadow 0 0 0 516px rgba(2,6,23,.76)` làm tối cả nền, `parkHunterCapture` 1250ms, HUD "XẠ THỦ NGẮM BẮN" |

### 8.1 Hai chỗ làm khác kế hoạch (có lý do)

- **Không emit `COMPLETE_SPIN_V2_ANIMATION` từ web.** Server đã tính thời lượng theo đúng event
  (`getSpinV2DurationMs(..., spinResult.event)`), và luôn chờ lâu hơn client đúng `resultHold` 2.5s
  để người chơi đọc kết quả. Emit ngay lúc client xong animation sẽ cắt mất phần đệm này; handler
  server giữ nguyên như đường dự phòng.
- **Không thêm `orbit` mode cho `useParkWander`.** "Xoay vòng rồi bị cuốn" diễn đạt bằng keyframes
  trên từng model (`parkSink` xoay -700deg + thu về 0.04, `parkSkibidiCapture` cuốn xuống rồi phóng
  lên), không đụng engine di chuyển → 5 sự kiện cũ không có nguy cơ lệch quỹ đạo/va nhau.

### 8.2 Nền tảng mới thêm (để lần sau thêm event rẻ hơn)

Thêm một sự kiện giờ chỉ cần: 1 dòng trong `SPIN_EVENT_TYPES` + xác suất mặc định, 1 pack thoại,
1 entry `EVENT_META`/`EVENT_STORY`/`CAPTURE_SFX`, 1 component hiệu ứng trong `EVENT_EFFECT`,
1 keyframe capture. Mọi bảng đều là `Record<PickEventType, …>` nên **thiếu là build đỏ**, không
chạy được tới lúc lỗi lúc quay.

---

## 9. Bản skibidi đã làm lại sau khi xem ảnh chụp (2026-11-12)

Ảnh chụp màn skibidi cho thấy hai lỗi thật mà DOM không nói: bồn cầu chiếm ~40% chiều
rộng nên model đứng trước bị che, và **cả đám chìm cùng lúc** nên từ giữa animation sân
khấu chỉ còn mỗi cái bồn cầu → vẫn đơn điệu.

| # | Thay đổi | File |
| --- | --- | --- |
| 1 | Model cuốn **về lòng cầu** thay vì xoáy tại chỗ: `--sink-dx/--sink-dy` tính từ `getPosition()` × kích thước sân khấu thật, đích là `SKIBIDI_WATER` (86% quãng đường để không chồng lên một điểm) | `SpinEventView.tsx` (`skibidiVars`), `index.css` (`parkSink`) |
| 2 | Build-up: **thuỷ triều dâng** lúc panic/freeze rồi rút khi xả, xoáy phủ sân khấu, mực nước trong cầu dâng, nắp/vành cầu "hít" một cái ở phase lock | `SkibidiScene.tsx`, `index.css` (`.skibidi-tide`, `.skibidi-swirl-field`, `.skibidi-waterline`, `skibidiInhale`) |
| 3 | Mỗi winner một kiểu: `LAUNCH_VARIANTS` đổi hướng/góc phóng theo chỉ số, vòng xoáy đổi chiều theo người, bọt bắn khác nhau, con dấu **"SKIBIDI DA!"** bật đúng lúc model bay lên; winner từ 2 trở đi dùng `parkSkibidiDeepCapture` (đã ở trong cầu, không nhảy lại vị trí cũ) | `SpinEventView.tsx`, `EventEffects.tsx` (`variant`), `index.css` |
| 4 | Cuốn **theo đợt** (`sinkWaveSize = ceil(số người / số winner)`): cú xả đầu chỉ ~2 người chìm, còn người đứng trên sàn tới các lần sau | `SpinEventView.tsx` (`isSinking`) |
| 5 | Feint riêng của skibidi: nước ngập cổ chân mồi + vòng gợn (`skibidiRippleRing/Water`) và sfx `skibidi.gurgle` thay cho `spin.feint` | `SpinEventView.tsx`, `index.css`, `sfx.ts` |
| 6 | Âm: `skibidi.launch` (motif da-da-da + bọt nước) đặt đúng 60% cú xả | `sfx.ts`, `SpinEventView.tsx` |
| — | Nhỏ lại bồn cầu (40vw → 33vw) và nâng tâm 58% → 56% để model không bị che | `SkibidiScene.tsx`, `index.css` |

Kiểm chứng lại trên phòng QA (5 người, Top N=4, skibidi=100%):

- freeze: 5/5 model còn nhìn thấy, `.skibidi-tide` cao 222px, `.skibidi-swirl-field` opacity 0.85,
  waterline 38.6px, rig rộng 326px.
- lock: `skibidiInhale` chạy, `.skibidi-aim` hiện đúng vị trí mục tiêu (left 22.2%).
- capture 1: `sinking = 2` (trước khi sửa là 4), `--sink-dx` khác nhau cho từng người
  (-33.1 / 56.4 / -122.5px), `--sink-spin` đổi chiều, cống xoáy `::after` chạy `skibidiDrainHint`,
  model trúng dùng `parkSkibidiCapture` 2200ms với `--launch-dx 96px / --launch-dy -268px`.
- capture 2+: `parkSkibidiDeepCapture` 1450ms, dấu "SKIBIDI DA!" delay 1.36s (bản đầu) / 0.95s (bản sau).
- feint: caption "SUÝT BỊ XẢ! · NHẤP NHẢ 1/1", ripple `skibidiRippleWater` + `skibidiRippleRing`.

Ảnh chụp cho thấy model nằm ngay trong lòng cầu với vòng xoáy quanh — đúng chất skibidi.
