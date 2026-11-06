# Kế hoạch: Host tạm thời + hoàn thiện token cho luồng Admin

Nhánh: `feat/temp-host-and-admin-rewards`
Ngày: 2026-11-06
Trạng thái: **đã chốt quyết định** (xem mục 0) — sẵn sàng code.

---

## 0. Quyết định đã chốt (2026-11-06)

| # | Vấn đề | Quyết định |
|---|---|---|
| A | Token nào chạy khi admin lưu xếp hạng | **Win/bet + tham gia** — `updateHistoricalRanking` gọi cả `grantFinalizedRewards` và `grantParticipation`, an toàn nhờ dedupe key |
| A | Trận offline `OFF*` | Giữ nguyên: không tính token (theo `isRewardEligibleRoom`) |
| A | Cấp bù lịch sử | Script dry-run trước, `--apply` chỉ chạy khi số liệu được duyệt |
| B | Nút ẩn | **P1 — tự cấp**: mọi người chơi trong phòng bấm được, bấm là chính mình thành host tạm thời, không cần admin |
| B | Phạm vi quyền | **Toàn bộ như host** (16 event socket + ~14 method service) |
| B | Vòng đời / lưu trữ | **RAM only + TTL 60 phút**, không ghi Mongo |

Guardrails đi kèm P1 + toàn quyền (vì đây là tổ hợp rủi ro cao nhất):

- Chỉ **một** temp host tại một thời điểm; đang có người giữ còn hạn thì người sau nhận lỗi rõ ràng.
- Mọi claim/thu hồi ghi log `[temp-host] ai · lúc nào · phòng nào` để truy soát.
- Broadcast cho cả phòng khi có temp host mới/hết hạn, kèm icon nhỏ cạnh tên → không âm thầm chiếm quyền.
- Host thật và admin luôn thu hồi được; claim không bao giờ thay đổi `room.hostId` gốc.

---

## Trạng thái triển khai

**Cả hai phần đã xong và merge `master`** (2026-11-06). Commit: `cc10260` (A), `275989b` (B),
`32365f9` + `2617f17` (hai lỗi tìm ra khi dựng phòng test thật, ghi ở B11).

### B11. Hai lỗi bắt được khi chạy phòng test thật

- **Nút ẩn nằm sai nhánh render**: nó ở trong nhánh `revealedRounds.length > 0`, mà muốn có đợt Tộc/Hệ
  được công bố thì phải có quyền host → người chơi bị kẹt đúng ca cần dùng nút. Đã dời khối
  claim/thu hồi ra ngoài nhị phân đó (`32365f9`).
- **Khán giả bấm sẽ ăn lỗi "Người chơi không ở trong phòng"**: vào phòng lúc `FINISHED` thì
  `buildSpectator` trả id không nằm trong `allPlayers`, nên `resolveActingPlayer` chặn mọi thao tác.
  Đã ẩn nút với khán giả (`2617f17`) thay vì để họ nhận lỗi khó hiểu.

Cách dựng phòng test thật (lặp lại được): `node tmp/seed-temp-host-room.cjs` — 6 tài khoản QA giữ socket
sống, cấu hình Top 4 + `turnTimeout` để draft **tự chạy bằng auto-pick**, host bot im lặng sau
`START_DRAFT` nên màn Summary rơi đúng cảnh "host không thao tác". Script chờ người thật vào lúc phòng
còn `WAITING` (vào sau FINISHED sẽ thành khán giả), cache cookie QA ở `tmp/qa-cookies.json` vì server chỉ
cho 20 lần đăng nhập/15 phút mỗi IP.

### B10. Kết quả thực thi phần B (2026-11-06)

`npm test` = 236/236 pass. Web build sạch. Kiểm end-to-end qua socket thật: **11/11 đạt**
(`node tmp/verify-temp-host.cjs`, cần server chạy ở 4000).

| File | Thay đổi |
|---|---|
| [packages/shared/src/types.ts](../packages/shared/src/types.ts) | `tempHostPlayerId?`, `tempHostGrantedAt?` ngay cạnh `hostId` |
| [packages/shared/src/events.ts](../packages/shared/src/events.ts) | `CLAIM_TEMP_HOST`, `REVOKE_TEMP_HOST` |
| `apps/server/src/services/room/access.ts` (mới) | `TEMP_HOST_TTL_MS` (60 phút), `activeTempHostPlayerId`, `canActAsHost`, `claimTempHost`, `releaseTempHost` |
| [apps/server/src/services/roomService.ts](../apps/server/src/services/roomService.ts) | `requireHost` + inline `isHost` dùng helper; thêm `claimTempHost` / `releaseTempHost` / `expireTempHost` |
| [apps/server/src/socket/socketHandler.ts](../apps/server/src/socket/socketHandler.ts) | `requireHost` dùng helper (mở luôn 16 event host); 2 handler mới + `tempHostTimers` tự dọn khi hết TTL |
| [apps/server/src/routes/adminRoutes.ts](../apps/server/src/routes/adminRoutes.ts) | `POST /rooms/:code/temp-host/revoke` cho admin |
| [apps/web/src/App.tsx](../apps/web/src/App.tsx) | role HOST suy thêm từ `tempHostPlayerId` |
| [apps/web/src/components/RankingPanel.tsx](../apps/web/src/components/RankingPanel.tsx) | nút ẩn "Host tạm thời" (opacity-25, hover mới rõ) + chip "Bạn đang là host tạm thời · Nhả quyền" + icon `UserCog` cạnh tên người giữ quyền |
| `apps/server/test/tempHost.test.cjs` (mới, 9 case) | claim/đổi hostId gốc/one-at-a-time/TTL/revoke/expire/admin revoke/người thứ ba bị chặn |

Sai lệch so với kế hoạch, có chủ đích:

- **RESET_ROOM không cần code dọn rights**: reset tạo phòng mới với code mới nên `tempHostPlayerId` mất tự nhiên.
- **Không thêm icon ở LobbyPlayersPanel**: quyền tạm thời chỉ claim được từ Summary, đánh dấu ở Lobby là thừa.
- **Server không chặn phase khi claim** (event chạy được cả lúc draft), chỉ UI giới hạn ở Summary — hữu ích khi host rớt
  giữa đợt quay Tộc/Hệ hoặc minigame.Siết lại sau này chỉ cần thêm điều kiện `room.status` trong `claimTempHost`.

Chưa kiểm trong trình duyệt: màn Summary thật (cần một trận đấu xong 3 đợt với ≥4 tài khoản), nên phần **hiển thị** nút ẩn
và icon mới chỉ chắc chắn qua build + suy ra từ `currentRole`. Kiểm được: lobby + role + socket + guard + broadcast.

---


### A7. Kết quả thực thi phần A (2026-11-06)

Đã xong, `npm test` = 227/227 pass.

| File | Thay đổi |
|---|---|
| [apps/server/src/services/adminService.ts](../apps/server/src/services/adminService.ts) | thêm `private settleRewards(room, ranking)` (spread `ranking` mới lên bản copy của room đã load, rồi `await grantParticipation` + `grantFinalizedRewards`, lỗi chỉ log), gọi ngay sau `updateRanking` trong `updateHistoricalRanking` |
| `apps/server/test/adminHistoryRewards.test.cjs` (mới, 4 case) | cấp đủ tham gia/thắng/bet · sửa lại nhiều lần không cấp trùng · trận OFF vẫn không cấp · series hòa chỉ thưởng tham gia |
| `apps/server/scripts/settle-missing-rewards.cjs` (mới) | dry-run mặc định, `--limit=`, `--code=`, `--apply`; phần `--apply` gọi thẳng `cosmeticRewardService` để dùng lại đúng luật dedupe |
| `package.json` | thêm `npm run rewards:check` |

Test dùng stub repo mô phỏng Mongo (mỗi lần load trả bản copy, chỉ `updateRanking` ghi ranking mới) — đây chính là
bằng chứng cho điểm dễ sai ở A2: nếu `settleRewards` dùng nguyên object room cũ thì `finalizedAt` vẫn là bản trước
đợt 3 và sẽ không có token thắng.

Dry-run trên cluster trong `apps/server/.env` (chỉ đọc, không ghi): 4 trận thiếu tổng 15 giao dịch ≈ +190 token
(`7VDEBD` thiếu 1 bet, `QABET01` thiếu 12, `CQE3JK` và `FNEXDL` mỗi trận thiếu 1 tham gia).
Cần chạy lại trên PROD thật trước khi `--apply`; `--apply` là thao tác ghi nên chờ user duyệt số liệu.

---



## Phần A — Token thắng/bet không chạy khi admin lưu xếp hạng

### A1. Hiện trạng

`cosmeticRewardService.grantFinalizedRewards` (token thắng series + token bet) chỉ có **một** call site:

- [apps/server/src/services/roomService.ts:577-581](../apps/server/src/services/roomService.ts) trong `persistRanking()`, chạy khi room còn nằm trong RAM.

`adminService.updateHistoricalRanking()` (đường `PUT /api/admin/history/:id/ranking/:round`) tự tính `finalizedAt`
([apps/server/src/services/adminService.ts:296](../apps/server/src/services/adminService.ts)) rồi lưu Mongo
([:307](../apps/server/src/services/adminService.ts)) và tính MMR + huy hiệu
([:311-316](../apps/server/src/services/adminService.ts)) — nhưng **không gọi settlement**.

Hệ quả:

| Đường vào | MMR | Huy hiệu | Token tham gia | Token thắng/bet |
|---|---|---|---|---|
| Host chốt đợt (socket, room còn RAM) | ✅ | ✅ | ✅ | ✅ |
| Admin `PUT /rooms/:code/ranking/:round` (room còn RAM) | ✅ | ✅ | ✅ | ✅ |
| Admin sửa history trận đã thoát RAM (`/history/...`) | ✅ | ✅ | ❌ | ❌ **mất vĩnh viễn** |
| Trận offline `createOfflineMatch` | ✅ | ✅ | ❌ (do thiết kế) | ❌ (do thiết kế) |

Room chỉ còn trong RAM ~6 giờ ([apps/server/src/routes/adminRoutes.ts:171](../apps/server/src/routes/adminRoutes.ts) trả 404
"Phòng không còn trong bộ nhớ"), nên mọi trận admin sửa sau 6 giờ đều rơi vào dòng 3.

### A2. Thiết kế

1. Thêm helper private trong `AdminService`:

   ```
   private settleRewards(room: RoomState, ranking: SeriesRanking): void
   ```

   Gán `room.matchSummary.ranking = ranking` vào bản room đã load, rồi fire-and-forget
   `grantFinalizedRewards(room)` + `grantParticipation(room)`, bắt lỗi ghi `console.error` giống các chỗ khác.

   **Lưu ý kỹ thuật**: `roomRepository.updateRanking()` trả về **boolean**, không trả room
   ([apps/server/src/repositories/RoomRepository.ts:144-159](../apps/server/src/repositories/RoomRepository.ts)).
   Vì vậy phải dùng object `room` đã load ở [:99](../apps/server/src/services/adminService.ts)
   (từ `findFinishedRoomById` → `mapToRoomState`, có đủ `code`, `bets`, `allPlayers`, `matchSummary` — đã xác minh tại
   [RoomRepository.ts:171-190](../apps/server/src/repositories/RoomRepository.ts)) và ghi đè `ranking` vừa tính lên nó.
   Không làm vậy thì `ranking.finalizedAt` vẫn là bản cũ và settlement sẽ trả `{0,0}`.

2. Gọi helper ở cuối `updateHistoricalRanking` (ngay sau `saved`, trước `return ranking`).

3. `createOfflineMatch`: giữ nguyên hành vi (token loại room `OFF*` theo
   [apps/server/src/services/cosmetics/rewardService.ts:9-12](../apps/server/src/services/cosmetics/rewardService.ts)) trừ khi chốt khác.

### A3. Vì sao không sợ cấp trùng

Mỗi giao dịch token mang `dedupeKey = ${kind}:${roomCode}:${userId}`
([rewardService.ts:26](../apps/server/src/services/cosmetics/rewardService.ts)), chặn bởi unique index nên
`recordTransaction` trả `false` và `addTokens` bị bỏ qua. Nghĩa là:

- Trận Host đã chốt rồi, admin sửa lại → **không** double-grant.
- Trận chưa từng được cấp → **có** được cấp bù đúng một lần.
- Mở khóa rồi khóa lại đợt 3 → không trả twice (key theo `roomCode`, không theo `finalizedAt`).

### A4. Rủi ro semantics về bet

`grantFinalizedRewards` bỏ mọi bet có `bet.timestamp > ranking.finalizedAt`
([rewardService.ts:107](../apps/server/src/services/cosmetics/rewardService.ts)). Trên đường admin, `finalizedAt` lấy
theo `lockedAt` cũ hoặc `matchSummary.finishedAt` ([adminService.ts:110-116](../apps/server/src/services/adminService.ts))
tức vẫn là thời điểm trận đấu, không phải thời điểm admin bấm nút → bet hợp lệ đặt trước đó vẫn được tính. Giữ nguyên, không sửa.

### A5. Script rà soát / cấp bù (dry-run trước)

`apps/server/scripts/settle-missing-rewards.mjs`:

- Mặc định **dry-run**: quét room `FINISHED` có `matchSummary.ranking.finalizedAt`, với mỗi room đếm số
  `REWARD_WIN` của thành viên đội thắng và `REWARD_BET_WIN` của bet đúng đội thắng, in bảng "thiếu bao nhiêu giao dịch".
- `--apply` mới thực sự gọi settlement. Idempotent nhờ dedupe, chạy lại nhiều lần vô hại.
- Không tự ý ghi đè dữ liệu admin đã sửa.

### A6. Test

- `apps/server/test/adminHistoryRewards.test.cjs` (mới): admin lưu đủ 3 đợt trên room chỉ có trong Mongo →
  có `REWARD_WIN` cho đội thắng và `REWARD_BET_WIN` cho bet thắng; chạy lần 2 không tăng số dư.
- Mở rộng `apps/server/test/offlineMatch.test.cjs` (đã phủ admin-actor ranking) để chặn hồi quy OFF.
- Already có `apps/server/test/cosmeticsRewards.test.cjs:73-74` chứng minh dedupe; tái sử dụng harness đó.

---

## Phần B — Host tạm thời (temp host)

### B1. Vấn đề cần giải quyết

Host thật rớt kết nối ở màn Summary → không ai bấm được "Lưu/Khóa đợt" vì mọi hành động đều chặn bởi guard host.
Cơ chế bàn giao host hiện có **chỉ chạy khi host bị gỡ khỏi danh sách** (`detachPlayer` splice rồi mới
`room.hostId = nextHost.id` — [apps/server/src/services/room/players.ts:58-66](../apps/server/src/services/room/players.ts)).
Host rớt mạng mà vẫn còn trong `allPlayers` thì **không** có migration — đúng khoảng trống cần lấp.

### B2. Dữ liệu

Thêm vào `RoomState` ngay cạnh `hostId`
([packages/shared/src/types.ts:367-368](../packages/shared/src/types.ts)):

```
tempHostPlayerId?: string | null;
tempHostGrantedAt?: number;
tempHostGrantedBy?: string;   // 'SELF' | playerId admin | 'ADMIN'
```

Room state luôn được phát toàn bộ qua `ROOM_STATE_UPDATE`, nên field mới tự lan tỏa, không cần thêm event cho state.
Chỉ cần một event mới cho thao tác cấp (xem B3).

### B3. Layer quyền — chỗ nào phải sửa

Guard host đang tồn tại ở **hai tầng** và bị lặp lại nhiều nơi:

1. Tầng socket, tập trung: `requireHost` —
   [apps/server/src/socket/socketHandler.ts:61-67](../apps/server/src/socket/socketHandler.ts).
   Đây là chỗ duy nhất chặn `SAVE_RANKING` / `LOCK_RANKING` / `UNLOCK_RANKING` / `REMOVE_PLAYER` / `RESET_ROOM` /
   `UPDATE_CONFIG` / `START_DRAFT` … (16 event).
2. Tầng service, gọi rải rác: `RoomService.requireHost`
   ([apps/server/src/services/roomService.ts:77-79](../apps/server/src/services/roomService.ts)) dùng ở ~14 method,
   cộng một check `isHost` inline ở [:261-268](../apps/server/src/services/roomService.ts) (cập nhật hồ sơ/Sure Pick).

Hướng làm: thêm **một helper dùng chung** để hai tầng cùng gọi, tránh phân kỳ:

```
// packages/shared hoặc apps/server/src/services/room/access.ts
export const canActAsHost = (room, playerId) =>
  playerId === room.hostId || (!!room.tempHostPlayerId && playerId === room.tempHostPlayerId);
```

Sửa `requireHost` socketHandler:61, `RoomService.requireHost`:77 và inline check:261 để dùng helper.
Note: `saveRankedMatch/lockRankedMatch/unlockRankedMatch` ([:544-570](../apps/server/src/services/roomService.ts))
không tự check host — chúng tin caller — nên chỉ cần sửa tầng socket là đủ cho xếp hạng.

### B4. Event cấp / thu hồi

Theo P1 (tự cấp), payload **không** nhận `playerId` từ client — server luôn dùng identity đã resolve:

```
CLAIM_TEMP_HOST   ()                 -> { success, error, tempHostPlayerId? }
REVOKE_TEMP_HOST  ()                 -> { success, error }   // chỉ host thật / đang hết hạn
```

- Danh tính người thao tác **luôn** lấy từ `resolveActingPlayer(socket, roomCode)`
  ([socketHandler.ts:49-59](../apps/server/src/socket/socketHandler.ts)), không tin payload client — theo đúng pattern hiện có.
- `CLAIM_TEMP_HOST`: từ chối nếu đã có temp host còn hạn (thông báo "Đang có host tạm thời: <tên>"), từ chối nếu
  chính người bấm là `room.hostId` ("Bạn đã là Host"), và luôn set `tempHostPlayerId = player.id` của người bấm.
  **Không** sửa `room.hostId` gốc.
- `REVOKE_TEMP_HOST`: host thật thu hồi được bất cứ lúc nào; temp host cũng tự nhả được khi bấm lại nút.
- Admin thu hồi qua HTTP cho tình huống host thật biệt tăm: thêm
  `POST /api/admin/rooms/:code/temp-host/revoke` đi theo đúng khuôn `PUT /rooms/:code/ranking/:round`
  ([apps/server/src/routes/adminRoutes.ts:159-185](../apps/server/src/routes/adminRoutes.ts), gồm cả 404 khi room
  đã thoát RAM).
- Sau mỗi claim/revoke: `saveRoom` + `saveRoomWhenFinished` (room Summary vốn FINISHED) + re-emit
  `ROOM_STATE_UPDATE` để icon hiện/mất ngay, kèm toast broadcast cho cả phòng.

### B5. Nút ẩn ở Summary — **Đã chốt: P1 (tự cấp)**

Trong 3 phương án đã khảo sát:

- **P1 — tự cấp (đã chọn)**: một nút ẩn trên Summary, mọi người chơi trong phòng bấm được; ai bấm thì **chính họ**
  làm host tạm thời. Không phụ thuộc admin, xử lý ngay tình huống "host bay màu giữa trận".
- **P2 — cấp theo dòng người chơi** (chỉ admin/host thấy): bị loại vì phải định nghĩa "admin" trên socket, mà
  `authService.resolveToken` hiện không trả role.
- **P3 — chỉ hiện khi host thật offline**: bị loại vì cần thêm `roomStore.isPlayerOnline` và vẫn phải giữ P2 cho admin.

Vì P1 không cần phân biệt admin trên socket, phần B **không đụng** tầng auth.

Repo hiện **không có** tiền lệ hidden affordance nào (không long-press, không `?debug`, không secret tap), nên đây là
cái đầu tiên. Hình thức đề xuất: một chấm nhỏ mờ ở góc card "Xếp hạng 3 đợt" trên Summary, hover/focus mới hiện nhãn;
chỉ render khi `room.status === 'FINISHED'`. Nếu muốn kín hơn nữa có thể đổi thành triple-click vào tiêu đề Summary —
quyết định nhỏ, làm trong lúc code.

Nâng cấp tự nhiên về sau (không đổi API): chuyển sang P3 để nút gần như vô hình khi mọi thứ bình thường.

### B6. Icon

Icon nhỏ cạnh tên người đang giữ quyền, dùng precedent crown trong
`apps/web/src/components/LobbyPlayersPanel.tsx:251-254`; khác biệt với crown host thật (ví dụ crown nét đứt màu hổ phách +
tooltip "Host tạm thời — cấp lúc HH:MM"). Hiển thị ở danh sách Summary và Lobby.

FE đổi role tại [apps/web/src/App.tsx:188](../apps/web/src/App.tsx):
`if (state.hostId === myId || state.tempHostPlayerId === myId) setCurrentRole('HOST')`.
Toàn bộ UI vốn suy ra từ `currentRole === 'HOST'` (RankingPanel:37, SummaryView:147, ClanPickView:30) nên **không phải sửa
từng component**.

### B7. Vòng đời & persist — **Đã chốt: RAM only + TTL 60 phút**

- `tempHostGrantedAt` + hằng số `TEMP_HOST_TTL_MS = 60 * 60 * 1000`.
- **Hết hiệu lực khi**: TTL quá hạn · host thật hoặc admin thu hồi · `RESET_ROOM` · room bị xóa khỏi RAM
  (room vốn thoát RAM sau ~6h nên TTL 60 phút luôn nằm trong vòng đời room).
- **Kiểm tra lazy** trong `canActAsHost(room, playerId, now)`: nếu quá hạn thì coi như không có temp host
  (đúng — không ai qua mặt được bằng cách giữ quyền hết hạn).
- **Thêm timer** để clear field + re-emit `ROOM_STATE_UPDATE` khi hết hạn, để icon biến mất ngay thay vì chờ
  lần cập nhật state kế tiếp. Đã có tiền lệ timer trong repo: `ensureOfflineCaptainFallback` 15s
  ([apps/server/src/services/roomService.ts:1321-1336](../apps/server/src/services/roomService.ts)) và
  `minigameTimers` ([apps/server/src/socket/socketHandler.ts:30-46](../apps/server/src/socket/socketHandler.ts)).
- **Không ghi Mongo**: không sửa `mapToMongoDoc`/`mapToRoomState`/schema. Coi như volatile tương tự `playerTokens`
  ([apps/server/src/store/roomStore.ts:8](../apps/server/src/store/roomStore.ts)). Restart PM2 → mất temp host,
  người cần bấm lại nút ẩn. Đổi lại: phần B không đụng tầng persistence chút nào.

### B8. Rủi ro còn lại (sau khi chốt P1 + toàn quyền)

Temp host làm được cả `REMOVE_PLAYER`, `RESET_ROOM`, `UPDATE_CONFIG` mà không cần ai phê duyệt. Đã đóng một phần bằng
4 guardrail mục 0 (một người giữ, log, broadcast + icon, host/admin thu hồi). Điểm cần để ý lúc code:

- `RESET_ROOM` từ temp host sẽ xóa cả trận đang có — cân nhắc chặn riêng event này cho temp host nếu sau này thấy rủi ro;
  hiện tại giữ đúng yêu cầu "như host".
- Người bấm phải ở trong phòng (`resolveActingPlayer` đã kiểm tra), nên không có nguy cơ người ngoài claim.

### B9. Test

- `apps/server/test/roomService.test.cjs` (đã có test host migration tại `:68-96` và guard `/Chỉ có Host/` tại `:191`):
  thêm case temp host qua được `LOCK_RANKING`, người thường vẫn bị chặn, thu hồi rồi thì bị chặn, và
  `canActAsHost` không cho playerId lạ.
- Runner: `npm test` = `node --test "apps/server/test/*.test.cjs"` (root `package.json`, có `pretest` build `shared`).

---
## Checklist file theo từng phần

**Phần A — 3 file**

| File | Việc |
|---|---|
| [apps/server/src/services/adminService.ts](../apps/server/src/services/adminService.ts) | import `cosmeticRewardService`; thêm `private settleRewards(room, ranking)` (gán ranking vào room đã load ở `:99`, gọi `grantParticipation` + `grantFinalizedRewards`, catch log); gọi ở cuối `updateHistoricalRanking` (`:316`) |
| `apps/server/scripts/settle-missing-rewards.mjs` (mới) | dry-run quét room FINISHED có `finalizedAt`, đếm `CosmeticTokenTransaction` theo `roomCode`+`kind` (query model thẳng hoặc thêm `countRewardTransactionsByRoom` vào `CosmeticRepository.ts` — hiện chưa có method nào kiểu này), `--apply` mới ghi |
| `apps/server/test/adminHistoryRewards.test.cjs` (mới) | 3 case: cấp đủ khi admin lưu lần đầu · không double-grant lần hai · trận OFF vẫn không cấp |

**Phần B — 11 file**

| File | Việc |
|---|---|
| [packages/shared/src/types.ts:367](../packages/shared/src/types.ts) | `tempHostPlayerId?`, `tempHostGrantedAt?` |
| [packages/shared/src/events.ts:242](../packages/shared/src/events.ts) | `CLAIM_TEMP_HOST`, `REVOKE_TEMP_HOST` (client→server) |
| `apps/server/src/services/room/access.ts` (mới) | `canActAsHost(room, playerId, now)` + `TEMP_HOST_TTL_MS` |
| [apps/server/src/socket/socketHandler.ts:61-67](../apps/server/src/socket/socketHandler.ts) | `requireHost` dùng helper; 2 handler mới + timer TTL (khuôn `minigameTimers` `:30-46`) |
| [apps/server/src/services/roomService.ts:77-79](../apps/server/src/services/roomService.ts) | `requireHost` + inline `isHost` `:261` dùng helper; clear temp host trong `RESET_ROOM` |
| [apps/server/src/routes/adminRoutes.ts:159](../apps/server/src/routes/adminRoutes.ts) | `POST /rooms/:code/temp-host/revoke` (khuôn 404 khi room thoát RAM) |
| [apps/web/src/App.tsx:188](../apps/web/src/App.tsx) | `state.hostId === myId \|\| state.tempHostPlayerId === myId` → role HOST |
| [apps/web/src/store/useRoomStore.ts:59](../apps/web/src/store/useRoomStore.ts) | lưu `tempHostPlayerId` nếu store không đọc thẳng từ state |
| `apps/web/src/components/SummaryView.tsx` / [RankingPanel.tsx:549](../apps/web/src/components/RankingPanel.tsx) | nút ẩn claim + nhãn thu hồi |
| [apps/web/src/components/LobbyPlayersPanel.tsx:251](../apps/web/src/components/LobbyPlayersPanel.tsx) | icon crown nét đứt cho temp host |
| [apps/server/test/roomService.test.cjs:191](../apps/server/test/roomService.test.cjs) | guard: temp host qua, người lạ bị chặn, hết TTL bị chặn, revoke bị chặn |

Ghi chú: **không** sửa `RoomRepository.ts` / schema Mongo (quyết định RAM only), **không** sửa `persistRanking`
(vẫn là nguồn cấp token chính cho đường Host).

## Thứ tự triển khai dự kiến

1. Phần A (settlement + test) — độc lập, rủi ro thấp, làm trước.
2. Script rà soát dry-run → chạy trên PROD để biết có bao nhiêu trận đang thiếu token.
3. `--apply` cấp bù (chờ duyệt sau khi xem số liệu).
4. Phần B: helper `canActAsHost` + field + socket event + FE icon + test.
5. Kiểm thủ công trên `localhost:4000` với 2 browser (host thật offline, người khác claim, khóa đủ 3 đợt),
   rebuild `dist` trước khi reload theo harness đã ghi trong memory.
