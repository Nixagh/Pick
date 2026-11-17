# Kế hoạch: chỉnh dãy trọng số chọn Top theo từng trận + toggle "chắc chắn vào" / "chắc chắn nghỉ"

- Ngày: 2026-11-17
- Nhánh: `feat/selection-weight-config`
- Trạng thái: **ĐÃ TRIỂN KHAI + KIỂM CHỨNG** (kết quả ở mục 11)
- Phạm vi: **cân bằng lượt chơi** (chọn ai vào Top N ở Lobby). Không đụng tới % cửa sự kiện Spin V2, không đụng timeline/animation.
- Tiền thân: `docs/weighted-player-selection-plan.md` (2026-10-26) đã triển khai phần cửa sổ N trận + trọng số lũy tiến + policy REST. Plan này chỉ mở rộng phần cấu hình.

> Ghi chú phạm vi: yêu cầu ban đầu ("cấu hình tỉ lệ roll từng trận") dễ đọc thành tỉ lệ ra sự kiện Spin. Đã hỏi lại và chốt: **con số cần chỉnh là trọng số của người chơi** — dãy 65, 42, 27, 18, 15 hiện đang sinh tự động từ `0.65^k`, không phải xác suất cửa sự kiện.

---

## 0. Hiện trạng (đã kiểm chứng bằng code)

| Ý | Hiện trạng | Bằng chứng |
| --- | --- | --- |
| Dãy trọng số đang **hardcode** | `decay = 0.65`, `minWeight = 0.15`, `weight(k) = max(0.15, round(0.65^k, 4))` → k=0..5 cho 100, 65, 42.25, 27.46, 17.85, 15 % | `packages/shared/src/draftEngine.ts:7-8,18-24` |
| `k` là gì | Số trận **FINISHED gần nhất toàn hệ thống** (cửa sổ chung N trận) mà người đó có mặt trong `spinResultPlayerIds` — không phải N trận của riêng người đó | `apps/server/src/services/room/playerSelection.ts:59-92`; `apps/server/src/repositories/RoomRepository.ts:50-62` |
| N và policy do admin đặt | `selectionHistoryWindow` (1..20, default 5) + `selectionFullWindowPolicy` (`ALLOW`/`REST`) trong `SpinConfig`, snapshot vào `RoomConfig` lúc tạo phòng | `apps/server/src/services/spinConfigService.ts:20-21,147-153`; `apps/server/src/services/room/config.ts:40-50` |
| Host **không** sửa được N/policy | `RoomConfigPatchSchema.strict()` chỉ khai báo `playerSelectionMode`, không có window/policy → patch bị từ chối; đã có test chốt | `apps/server/src/dtos/room.ts:8-40`; `apps/server/test/weightedPlayerSelection.test.cjs:55-62` |
| "Chắc chắn nghỉ" **ĐÃ CÓ** | Policy `REST`: `k >= N` → `eligible = false`, bị loại khỏi pool trước cả sure-pick; nếu số người hợp lệ < `numCaptains` thì từ chối quay, phòng giữ `WAITING` | `packages/shared/src/draftEngine.ts:26-30`; `apps/server/src/services/room/playerSelection.ts:81,163-174` |
| "Chắc chắn vào" hiện chỉ có **sure-pick thủ công** | Host bấm từng người; sure-pick được đưa vào Top trước, nếu vượt slot thì xáo đều trong nhóm sure-pick | `apps/server/src/services/room/spin.ts:49-79`; `apps/web/src/components/lobby/LobbyPlayersPanel.tsx:297-317` |
| Sampler có sàn trọng số | `Math.max(0.01, weight)` → nhập 0% **không** có nghĩa là bị loại | `apps/server/src/services/room/spin.ts:39` |
| Đọc lịch sử là **có điều kiện** | `needsHistory = policy === 'REST' || candidates > targetLimit`; mode `UNIFORM` không đọc lịch sử bao giờ | `apps/server/src/services/room/playerSelection.ts:141-150` |
| Danh tính mơ hồ bị coi như `k = 0` | Trùng tên không có `userId` → `reliableKeys` rỗng → `recentCount = 0` (không phạt) | `apps/server/src/services/room/playerSelection.ts:76-80,89` |
| Đường truyền preview **đã có sẵn** | Socket `GET_PLAYER_SELECTION_PREVIEW` → `roomService` → `getPlayerSelectionPreview`; UI hiện chip `k/N · x0.65` và badge "nghỉ" | `apps/server/src/socket/socketHandler.ts:769-778`; `apps/server/src/services/roomService.ts:635-638`; `apps/web/src/components/lobby/LobbyPlayersPanel.tsx:266-289` |
| Tóm tắt luật admin trong lobby | Dòng "Admin: N trận gần nhất · Đủ N/N: bắt buộc nghỉ / vẫn cho chơi" + ghi chú cấp số nhân | `apps/web/src/components/lobby/LobbyConfigPanel.tsx:753-775` |
| Profile chưa có cờ bảo đảm | `PlayerSelectionProfile` chỉ có `recentCount/windowSize/weight/eligible/restRequired/ambiguousIdentity` | `packages/shared/src/types.ts:24-40` |

Kết luận: **không cần hạ tầng mới**. Cả ba việc đều là mở rộng cấu hình + một nhánh ưu tiên trong lúc chọn Top, đi đúng đường dữ liệu sẵn có.

---

## 1. Ba việc sẽ làm

1. **Dãy trọng số chỉnh được**: admin nhập trực tiếp N con số (65, 42, 27, 18, 15…) thay cho công thức `0.65^k` cứng.
2. **Toggle "chắc chắn vào"**: người có `k = 0` (không vào Top trận nào trong N trận gần nhất) được ưu tiên cứng vào Top ở trận kế tiếp.
3. **"Chắc chắn nghỉ"**: giữ nguyên ngữ nghĩa `REST` đang chạy, chỉ đổi UI từ select sang toggle cho đối xứng với mục 2.

Mặc định của cả ba phải **tái tạo đúng hành vi hiện tại** (dãy sinh từ 0.65/0.15, guarantee tắt, policy `ALLOW`) để deploy không làm đổi luật chơi của bất kỳ phòng nào.

---

## 2. Dãy trọng số chỉnh được

### 2.1 Hình dạng dữ liệu

```ts
// SpinConfig (admin, Mongo) — đơn vị PHẦN TRĂM, tối đa 2 chữ số thập phân
selectionWeights: number[];   // độ dài đúng N; phần tử thứ i ↔ k = i + 1

// RoomConfig (snapshot theo phòng)
playerSelectionWeights?: number[];
```

- `k = 0` **cố định 100%** (người chưa vào Top trận nào trong cửa sổ luôn có trọng số gốc). Dãy chỉ mô tả mức phạt từ `k = 1` trở đi — đúng dãy 65, 42, 27, 18, 15 mà user nêu.
- `k > N` không xảy ra: `k` đếm trong cửa sổ N trận nên `k <= N`. Vẫn giữ quy tắc phòng thủ: thiếu phần tử thì lấy phần tử cuối.
- Đây là **trọng số**, không phải phân bố xác suất: tổng các ô **không cần bằng 100**. UI phải ghi rõ câu này, nếu không admin sẽ chỉnh như chỉnh % cửa sự kiện.

### 2.2 Hàm tính trọng số

Giữ chữ ký cũ làm đường lùi, thêm tham số dãy:

```ts
// packages/shared/src/draftEngine.ts
export const buildDefaultSelectionWeights = (windowSize: number): number[] =>
  Array.from({ length: clampPlayerSelectionWindow(windowSize) }, (_, i) =>
    Math.round(Math.max(PLAYER_SELECTION_MIN_WEIGHT, PLAYER_SELECTION_DECAY ** (i + 1)) * 100));

export const resolvePlayerSelectionWeight = (recentCount: number, weights?: readonly number[]): number => {
  // không có dãy → công thức cũ (giữ nguyên hành vi mọi caller hiện tại)
  // có dãy → weights[recentCount - 1] / 100, làm tròn 4 chữ số như cũ
};
```

`PLAYER_SELECTION_DECAY` / `PLAYER_SELECTION_MIN_WEIGHT` **giữ lại** làm nguồn sinh mặc định, không xoá.

### 2.3 Đổi N thì dãy xử lý sao (quy tắc phải chốt — D3)

Đề xuất: **co giãn tại chỗ, không bắt nhập lại**.

| Tình huống | Quy tắc đề xuất |
| --- | --- |
| Tăng N (5 → 8) | Thêm 3 ô, mỗi ô mới lấy giá trị **ô cuối cùng** (sàn hiện tại) |
| Giảm N (8 → 3) | Cắt bỏ ô thừa; giữ nguyên 3 ô đầu |
| N không đổi | Giữ nguyên dãy admin đã sửa |
| Dãy rỗng/thiếu (phòng cũ, admin chưa sửa) | Dùng **trọn dãy mặc định** theo N, không kéo dài ô đầu |

Lý do: admin thường chỉ muốn "phạt mạnh hơn ở các nấc sau"; sinh lại toàn bộ theo công thức sẽ âm thầm xoá công sức chỉnh tay. Đánh đổi: dãy có thể không còn đơn điệu giảm — chấp nhận, vì đó là chủ ý admin.

### 2.4 Khoảng giá trị ô nhập (D1 — đã chốt khi triển khai)

**1..100, bước 0.01** (2 chữ số thập phân). Bản nháp đề xuất số nguyên, nhưng làm tròn nguyên sẽ lệch công thức cũ (`0.65^2 = 42.25%`); giữ 2 chữ số để dãy mặc định `[65, 42.25, 27.46, 17.85, 15]` tái tạo **chính xác từng bit** hành vi legacy. Không cho 0 vì sampler đang kẹp sàn `0.01` (`spin.ts:39`) — ô 0% sẽ nói dối admin rằng người đó bị loại, trong khi vẫn có cơ hội nhỏ. Nếu thật sự muốn loại cứng thì đã có `REST`.

### 2.5 UI admin

Trong `AdminSpinTab.tsx`, khối "Cân bằng lượt chơi toàn hệ thống" (`:170-206`) thêm:

- Hàng N ô số, nhãn `k=1` … `k=N`, grid 5 cột (N tối đa 20 → 4 hàng), mỗi ô suffix `%`.
- Dòng chú thích: "Trọng số nhân vào cơ hội vào Top. Người chưa vào Top trận nào luôn 100%. Tổng không cần bằng 100."
- Nút phụ **"Sinh lại theo cấp số nhân 0.65"** (D5 — có làm hay không): gọi `buildDefaultSelectionWeights(N)` ghi đè dãy, có xác nhận vì mất giá trị đã sửa.
- Validate client trước khi POST: đủ N ô, mỗi ô nguyên 1..100; server vẫn validate lại (không tin client).

---

## 3. Toggle "chắc chắn vào" khi `k = 0`

### 3.1 Ngữ nghĩa

```ts
// SpinConfig (admin)
selectionZeroWindowGuarantee: boolean;   // default false
// RoomConfig (snapshot)
playerSelectionZeroGuarantee?: boolean;
```

Khi bật **và** mode là `RECENT_WINDOW`: candidate có `recentCount === 0` và `eligible === true` được đưa vào Top **trước**, không phải qua bốc thăm trọng số.

Đây là **ưu tiên cứng**, không phải "weight rất lớn": weight lớn vẫn có thể trượt khi nhiều slot bị người khác chiếm, còn guarantee thì không trượt chừng nào còn slot.

### 3.2 Thứ tự ưu tiên (D4)

```
1. Loại người restRequired (policy REST)          — không gì ghi đè được
2. Nhóm ưu tiên = {k = 0 nếu guarantee bật} ∪ {isSurePick}
   - đủ slot → nhận hết
   - vượt slot → xáo ĐỀU trong nhóm rồi lấy đủ slot   (đúng hành vi sure-pick hiện tại, spin.ts:70-72)
3. Còn slot → sampleWeightedWithoutReplacement trên phần còn lại với dãy trọng số mới
```

Đề xuất gộp guarantee và sure-pick vào **cùng một nhóm ưu tiên** thay vì xếp guarantee trước sure-pick: cả hai đều là "chắc chắn vào", phân biệt thứ bậc giữa chúng tạo ra luật khó giải thích và làm host mất quyền chủ động khi phòng đông người mới.

### 3.3 Ba cái bẫy phải xử lý

1. **`needsHistory` phải bật khi guarantee bật.** Hiện tại lịch sử chỉ được đọc khi `policy === 'REST'` hoặc candidate đông hơn slot (`playerSelection.ts:148-150`). Nếu không thêm điều kiện guarantee, phòng ít người + policy `ALLOW` sẽ không có profile → guarantee âm thầm không chạy.
2. **Danh tính mơ hồ không được guarantee.** `ambiguousIdentity === true` đang cho `recentCount = 0` (`playerSelection.ts:76-80`). Nếu guarantee ăn theo `k = 0` thì hai người trùng tên sẽ *luôn* được chắc chắn vào — sai. Quy tắc: `guaranteed = zeroGuarantee && recentCount === 0 && !ambiguousIdentity && eligible`.
3. **Guarantee có thể chiếm sạch slot.** Nếu số người `k = 0` ≥ `maxPlayers`, người chơi dày không vào Top nổi cho tới khi trận cũ rời cửa sổ. Đây là hệ quả đúng của "chắc chắn", nhưng phải cảnh báo admin ngay trong UI (dòng "Đang bật: N người chưa chơi trận nào sẽ được ưu tiên cứng") và ghi log `[SELECTION] guaranteed=…`.

### 3.4 Không đổi những gì

- Vẫn giữ kiểm tra `eligibleCount < numCaptains` → từ chối quay, phòng giữ `WAITING` (`playerSelection.ts:167-174`).
- `targetSize = min(maxPlayers, eligibleCount)`; guarantee không được vượt `maxPlayers`.
- Captain tier / `AUTO_TIER` / snake draft / Spin V2 chỉ tiêu thụ kết quả Top N — không đụng.
- Trận admin nhập offline không qua `startSpin` nên không áp guarantee; vẫn được ghi lịch sử như hiện tại.
- Mode `UNIFORM`: guarantee **bỏ qua hoàn toàn** (không đọc lịch sử), UI phải nói rõ.

### 3.5 Hiển thị cho người chơi

- `PlayerSelectionProfile` thêm `guaranteed: boolean` (`types.ts:24-32`), preview trả về sẵn qua socket cũ — không cần event mới.
- Chip trong `LobbyPlayersPanel.tsx:266-289`: khi `guaranteed` → badge xanh lá `"0/N · chắc chắn vào"` thay cho `x1.00`; giữ badge đỏ "nghỉ" và badge vàng "Trùng tên".
- Nút sure-pick của người đã guarantee: vẫn bấm được (để huỷ ưu tiên? không — guarantee là chính sách admin, host không tắt được). Đề xuất: **vô hiệu nút sure-pick** cho người đã guarantee kèm title "Đã chắc chắn vào theo cân bằng lượt chơi", tránh host tưởng mình vừa thêm một lượt ưu tiên thứ hai.
- `LobbyConfigPanel.tsx:753-775`: thêm "0/N: chắc chắn vào" vào dòng tóm tắt luật admin, và đếm số người đang guarantee cạnh `restCount` sẵn có (`:292`).

---

## 4. "Chắc chắn nghỉ" — giữ nguyên, chỉ đổi UI

`selectionFullWindowPolicy: 'ALLOW' | 'REST'` đã chạy đúng ngữ nghĩa "đủ N/N thì bắt buộc nghỉ trận kế tiếp" và đã là admin-only. **Không đổi kiểu dữ liệu, không đổi logic.**

Đề xuất UI: thay select hiện tại (`AdminSpinTab.tsx:190-200`) bằng cặp toggle đối xứng:

| Toggle | Bật | Tắt |
| --- | --- | --- |
| Chắc chắn nghỉ khi đủ N/N | `REST` | `ALLOW` |
| Chắc chắn vào khi 0/N | `selectionZeroWindowGuarantee = true` | `false` |

Hai toggle độc lập, bật cả hai là hợp lệ (hai đầu của cửa sổ). Ghi chú dưới toggle: "Nghỉ là ràng buộc cứng — sure-pick cũng không ghi đè được."

---

## 5. Quyền và snapshot

- **Admin toàn cục** cho cả dãy trọng số, N, và hai toggle (nhất quán với chốt cũ và với N/policy hiện tại). Host chỉ đổi `playerSelectionMode` (`UNIFORM`/`RECENT_WINDOW`).
- Snapshot vào `RoomConfig` lúc tạo phòng qua `buildInitialConfig` / `resolveSelectionSettings` (`room/config.ts:22-50`), và `cloneConfig` phải copy sâu mảng weights (`:101-107`) để phòng reset không dùng chung mảng với phòng cũ.
- **Không** khai báo field mới trong `RoomConfigPatchSchema` → `.strict()` tự chặn host patch. Thêm test khẳng định điều này (pattern sẵn có ở `weightedPlayerSelection.test.cjs:55-62`).
- Admin đổi cấu hình chỉ áp cho **phòng tạo sau**; phòng đang chờ giữ luật lúc tạo (đúng tinh thần plan cũ §2.5).

---

## 6. Danh sách file phải đụng

| Lớp | File | Việc |
| --- | --- | --- |
| shared | `packages/shared/src/draftEngine.ts` | `buildDefaultSelectionWeights`, `resolvePlayerSelectionWeight(k, weights?)`, `resolveSelectionWeights(config)`, default config |
| shared | `packages/shared/src/types.ts` | `RoomConfig.playerSelectionWeights?`, `playerSelectionZeroGuarantee?`; `PlayerSelectionProfile.guaranteed`; `PlayerSelectionPreview` (nếu cần lộ dãy trọng số ra lobby) |
| server | `apps/server/src/models/SpinConfig.model.ts` | `selectionWeights: [Number]`, `selectionZeroWindowGuarantee: Boolean` (optional/default để doc cũ không phải migration) |
| server | `apps/server/src/services/spinConfigService.ts` | interface + default + `cloneConfig` (copy mảng) + `hydrate` (thiếu dãy → sinh từ N) + `update` (validate dãy, co giãn khi đổi N) |
| server | `apps/server/src/models/Room.model.ts` | `ConfigSchema` thêm 2 field (Mongoose sẽ loại field lạ nếu thiếu) |
| server | `apps/server/src/services/room/config.ts` | `buildInitialConfig`, `resolveSelectionSettings`, `cloneConfig` |
| server | `apps/server/src/services/room/playerSelection.ts` | truyền dãy vào weight; `needsHistory` thêm guarantee; profile `guaranteed`; tách nhóm ưu tiên |
| server | `apps/server/src/services/room/spin.ts` | `selectTopPlayers` nhận `options.guaranteedIds`, gộp với sure-pick |
| server | `apps/server/src/services/roomService.ts` | log `[SELECTION]` thêm `guaranteed=… weights=…` (`:701-707`) |
| web | `apps/web/src/views/admin/AdminSpinTab.tsx` | dãy N ô %, 2 toggle, validate, nút sinh lại (D5) |
| web | `apps/web/src/components/lobby/LobbyPlayersPanel.tsx` | badge "chắc chắn vào", vô hiệu sure-pick khi đã guarantee |
| web | `apps/web/src/components/lobby/LobbyConfigPanel.tsx` | dòng tóm tắt luật admin + đếm guarantee |
| test | `apps/server/test/weightedPlayerSelection.test.cjs` | mở rộng (mục 7) |
| docs | `docs/weighted-player-selection-plan.md`, `docs/SPIN_METHOD_V2_INTEGRATION.md:560`, `docs/dto-design.md` | ghi chú cập nhật, không viết lại plan cũ |

Không đụng: `spinEvents.ts`, `spinTimeline.ts`, `spinDialogue.ts`, `SpinEventView.tsx`, `EventEffects.tsx`, `index.css` — tính năng này không liên quan màn quay.

---

## 7. Kiểm thử (mở rộng `weightedPlayerSelection.test.cjs`)

Thuần server, không cần browser; stub `mongoStore.findRecentParticipationRooms` như test sẵn có.

1. Dãy mặc định sinh từ N=5 cho đúng `[65, 42.25, 27.46, 17.85, 15]` (2 chữ số thập phân, khớp công thức cũ từng bit).
2. `resolvePlayerSelectionWeight(k)` không truyền dãy → kết quả **y hệt** trước khi refactor (chống regression).
3. Dãy tùy chỉnh `[90, 10, 10, 10, 10]` → người k=1 weight 0.9, k=2 weight 0.1.
4. Validate: thiếu ô, thừa ô, ô ngoài 1..100, ô không phải số → ném lỗi tiếng Việt đúng regex.
5. Đổi N 5→8: dãy dài 8, 3 ô mới = ô cuối; 8→3: cắt còn 3, giữ giá trị đầu.
6. `hydrate` doc cũ không có `selectionWeights` → tự sinh dãy theo N đã lưu, không ném lỗi.
7. Guarantee bật + một người k=0 + 5 người k≥1, slot 2 → người k=0 **luôn** vào Top qua 200 lần chạy với `nextInt` giả.
8. Guarantee bật nhưng `ambiguousIdentity` → **không** được ưu tiên (bẫy 3.3.2).
9. Guarantee bật, mode `UNIFORM` → bỏ qua, không đọc lịch sử.
10. Guarantee bật + policy `ALLOW` + candidate ít hơn slot → vẫn đọc lịch sử (bẫy 3.3.1).
11. Nhóm ưu tiên vượt slot (3 guarantee + 2 sure-pick, slot 2) → xáo đều trong nhóm, không thiên vị sure-pick.
12. REST vẫn thắng hết: người k=N bị loại dù host gửi sure-pick; eligible < numCaptains → từ chối quay.
13. Host patch `playerSelectionWeights` / `playerSelectionZeroGuarantee` → `ValidationError` (DTO strict).
14. `cloneConfig` copy sâu mảng weights (sửa phòng này không đổi phòng kia).

Chạy: `npm run build -w @banpick/shared && npm run build -w server && npm test -w server` (theo lệnh thực tế trong `package.json` khi triển khai).

---

## 8. Triển khai, deploy, tương thích

- **Không migration, không backfill.** Field mới optional + default sinh từ công thức cũ; doc `SpinConfig` và phòng FINISHED cũ đọc vẫn đúng.
- Guarantee mặc định **tắt** → deploy xong luật chơi không đổi cho tới khi admin bật.
- Cần `restart` PROD vì `packages/shared/dist` + `apps/server/dist` đổi; `apps/web/dist` đổi thì chỉ cần đẩy file.
- Không chạy seed/migration nào (`seed-*`, `migrate-*`) — không liên quan.
- Phòng đang chờ lúc deploy giữ config cũ (không có dãy) → hàm weight rơi về công thức cũ, không lỗi.

Thứ tự đề xuất: shared (hàm + type) → server config/model → server selection/sampler → test → web admin → web lobby → build/lint/test → duyệt ảnh chụp UI admin + lobby → commit.

---

## 9. Quyết định mở — ĐÃ CHỐT (triển khai theo đề xuất, riêng D1 đổi sang 2 chữ số thập phân)

| Mã | Câu hỏi | Chốt |
| --- | --- | --- |
| D1 | Ô trọng số nhận khoảng nào? | **1..100, bước 0.01** (đổi so với đề xuất số nguyên — xem §2.4); không cho 0 vì sampler kẹp sàn 0.01 |
| D2 | `k = 0` có cho chỉnh không? | **Cố định 100%**, dãy chỉ từ k=1 |
| D3 | Đổi N thì dãy co giãn ra sao? | Tăng: ô mới = ô cuối; giảm: cắt bỏ; dãy rỗng → trọn mặc định |
| D4 | Guarantee và sure-pick ai trước? | **Gộp một nhóm ưu tiên**, vượt slot thì xáo đều trong nhóm |
| D5 | Có nút "sinh lại theo 0.65" không? | Có, kèm modal xác nhận tone warning |
| D6 | Người đã guarantee thì nút sure-pick của host? | Vô hiệu + title giải thích |
| D7 | Guarantee có nên tự tắt khi số người k=0 quá đông? | **Không** — chỉ cảnh báo trong UI lobby/admin |

---

## 10. Ước tính

| Phần | Khối lượng |
| --- | --- |
| shared + server config/model | ~0.5 ngày |
| selection + sampler + guarantee | ~0.5 ngày |
| test (14 ca) | ~0.5 ngày |
| UI admin (dãy ô + toggle) | ~0.5 ngày |
| UI lobby (badge + tóm tắt) | ~0.25 ngày |
| Build/lint/verify ảnh chụp + docs | ~0.25 ngày |

Tổng ~2.5 ngày làm việc, không có rủi ro dữ liệu (không migration, không xoá gì trên PROD).

---

## 11. Kết quả triển khai (2026-11-17)

### 11.1 Test tự động

- `apps/server/test/weightedPlayerSelection.test.cjs`: **38/38 pass** (22 cũ + 16 mới phủ đủ 14 ca mục 7, thêm regression legacy k=0..8 cả hai đường có/không dãy và hydrate doc cũ).
- Toàn bộ suite server: **277/277 pass**. Lint toàn monorepo sạch.
- Hai lỗi thật bị test bắt và đã sửa:
  1. `resizeSelectionWeights` với dãy rỗng kéo dài ô đầu (`[65,65]` ở N=2) thay vì trọn mặc định → thêm nhánh `source.length === 0 → fallback`.
  2. Test phân phối xáo đều dùng LCG tự chế bị thiên vị bit thấp (s1 = 0/400) — lỗi của **PRNG test**, không phải app; đổi sang mulberry32 thì đều (s1 ≈ 148/400, crypto ≈ 159/400).

### 11.2 Kiểm chứng API thật (server QA, DB test)

- `GET /api/admin/spin-config` trả `selectionWeights` + `selectionZeroGuarantee`.
- POST dãy tùy chỉnh + guarantee → 200; đổi N 5→8 tự nối ô cuối; ô 0% và guarantee không phải boolean → 400 thông báo tiếng Việt.
- Field API là `selectionFullWindowPolicy` (khác key RoomConfig `playerSelectionFullWindowPolicy`) — khi viết script QA nhớ dùng đúng key API.

### 11.3 Kiểm chứng browser (Playwright, viewport 1440, ảnh thật)

Admin (`tmp/qa-selection-20261117-2/admin/`, 6 ảnh + report):
- Ô nhập đọc/ghi đúng, đổi N co giãn tại chỗ, ô ngoài khoảng hiện viền đỏ + toast "Trọng số k=1 phải từ 1 đến 100%".
- Nút sinh lại có modal xác nhận warning, bấm xong dãy về `[65, 42.25, 27.46, 17.85, 15, …]`.
- Hai toggle bật/tắt độc lập, lưu thành công, 0 lỗi console.
- Nit đã sửa: ô invalid đang focus bị `focus:border-brand-500` đè viền đỏ → thêm `focus:border-rose-500` có điều kiện.

Lobby (`tmp/qa-selection-20261117-4/lobby/`, phòng thật 4 người, N=1 để ép k=0):
- Chip xanh `0/1 · chắc chắn vào` cho 2 người k=0; chip `1/1 trận · x0.90` cho người k=1 (dãy [90]).
- Nút sure-pick của người guarantee bị vô hiệu, title "Đã chắc chắn vào theo cân bằng lượt chơi (0/N), không cần sure-pick".
- Dòng tóm tắt admin có "0/1: chắc chắn vào" + dòng đếm "2 người chưa vào Top trận nào trong cửa sổ đang được ưu tiên cứng vào Top."
- Khối sticky quay có notice "2 người chưa vào Top trận nào được chắc chắn vào Top." 0 lỗi console.
- Đã trả cấu hình QA về mặc định (N=5, dãy mặc định, guarantee tắt, ALLOW) và dọn harness/server sau kiểm chứng.

### 11.4 Ghi chú vận hành

- Mặc định tái tạo legacy từng bit → deploy không đổi luật chơi cho tới khi admin sửa; không migration/backfill.
- PROD cần restart (shared + server dist đổi); web chỉ cần đẩy file.