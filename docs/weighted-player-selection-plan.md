# Kế hoạch giảm xác suất chọn ngưới đã tham gia nhiều trận gần đây

- Ngày lập: 2026-10-26
- Cập nhật: bổ sung Traditional/Spin V2, feint, admin config và quy tắc nghỉ N/N; 2026-11-17 dãy trọng số thành cấu hình admin chỉnh được + toggle "chắc chắn vào khi 0/N" (xem `selection-weight-config-plan.md`)
- Trạng thái: **Đã triển khai code trên `feat/weighted-player-selection`; chưa commit**
- Phạm vi: chọn Top N ngưới vào trận/vòng Draft ở Lobby cho cả quay Truyền thống và Spin V2; sửa decoy/feint của Spin V2
- Mục tiêu: ngưới đã vào Top nhiều trong các trận gần nhất có trọng số thấp hơn ở lần quay tiếp theo; admin có thể cấu hình cửa sổ lịch sử và chính sách nghỉ khi đủ N/N
- Cập nhật ngày 2026-12-17: **kế hoạch đang áp dụng là cách 1 — bù người chơi ít theo cửa sổ lịch sử, chỉ tính trận sau ngày tạo tài khoản, trần ×2, ở mục 14; đã triển khai code trên nhánh `feat/history-window-bonus`, chưa commit**. Mục 13 giữ lại làm hồ sơ phương án nợ đã được thay thế, không triển khai; các mục 1–12 là hồ sơ thiết kế trước đây.

## 1. Hiện trạng và khoảng trống

Luồng hiện tại:

1. Host có thể chọn một tập ngưới tham gia quay; nếu không chọn riêng, tất cả ngưới trong phòng là candidate.
2. `RoomService.startSpin()` gọi `selectTopPlayers(candidatePlayers, targetSize)`.
3. `selectTopPlayers()` đang xáo trộn đồng đều nhóm sure-pick, sau đó xáo trộn đồng đều phần còn lại và lấy đủ Top N.
4. Kết quả được ghi vào `spinResultPlayerIds`; ngưới không vào Top có trạng thái `BENCH`.
5. Cả `START_SPIN` và `START_SPIN_V2` đi qua cùng `handleStartSpin()` và `RoomService.startSpin()`; Traditional dừng ở kết quả Top N, còn Spin V2 tạo thêm `SpinResult` để phát animation.
6. Chọn Captain, `AUTO_TIER`, snake draft và Spin V2 chỉ tiêu thụ kết quả Top N, không quyết định lại ai được vào Top.
7. `buildSpinResult()` đang tạo feint từ toàn bộ candidate; `generateFeints()` chỉ loại winner hiện tại khỏi decoy nên decoy vẫn có thể là một winner khác và có thể lặp giữa các vòng.

Các điểm tích hợp chính đã xác nhận:

- `apps/server/src/services/room/spin.ts`: thuật toán chọn Top N và điểm tạo `SpinResult` cho V2.
- `apps/server/src/services/roomService.ts`: điểm điều phối chung `startSpin()` cho cả hai chế độ.
- `apps/server/src/services/spinEngineService.ts`: tạo feint/decoy; `startSpinV2()` trong file này hiện không có production caller và không được dùng để tạo một đường chọn winner song song.
- `apps/server/src/repositories/RoomRepository.ts`: truy vấn phòng `FINISHED`.
- `apps/server/src/models/SpinConfig.model.ts` và `apps/server/src/services/spinConfigService.ts`: cấu hình admin toàn hệ thống đã hydrate/persist qua Mongo.
- `apps/server/src/routes/adminRoutes.ts` và `apps/web/src/views/admin/AdminSpinTab.tsx`: API/UI admin cho cấu hình spin.
- `packages/shared/src/types.ts` và `packages/shared/src/draftEngine.ts`: type/default cấu hình phòng.
- `apps/server/src/dtos/room.ts`: zod patch của host đang dùng `.strict()`; chỉ khai báo field host được phép sửa.
- `apps/server/src/models/Room.model.ts`: snapshot config lưu lịch sử, bắt buộc bổ sung field để Mongoose không loại dữ liệu.
- `apps/web/src/components/lobby/LobbyConfigPanel.tsx`: hiển thị/cấu hình chế độ chọn ngưới trong phòng.
- `apps/web/src/components/lobby/LobbyPlayersPanel.tsx`: hiển thị thông tin minh bạch cho từng candidate.
- `apps/web/src/components/SpinEventView.tsx`: phát feint và lock winner theo timeline.

Lịch sử leaderboard không nên tái sử dụng trực tiếp cho tính năng này vì `collectSeriesRecords()` phục vụ chuỗi các đợt xếp hạng đã khóa, có thể bỏ qua phòng chưa đủ điều kiện thống kê. Cơ chế cân bằng lượt chơi chỉ cần biết **ai đã thực sự vào Top của mỗi phòng FINISHED**, không cần điểm, thắng/thua hay kết quả ranking.

## 2. Quyết định đề xuất

### 2.1 Áp trọng số ở đâu

Chỉ áp cho bước **chọn Top N**, trong tập candidate mà host đã chọn.

Áp dụng bắt buộc cho **cả hai kiểu quay**:

- `TRADITIONAL`: dùng weighted Top N rồi phát kết quả như hiện tại, không có feint.
- `NEW_V2`: dùng cùng weighted Top N, sau đó mới tạo event/feint/theme từ kết quả này.
- Không gọi `spinEngineService.selectWinners()` hoặc `startSpinV2()` để chọn lại winner sau khi `RoomService.startSpin()` đã chốt Top N.

Không thay đổi:

- Quyền host loại/chọn candidate trước khi quay, ngoại trừ điều kiện nghỉ bắt buộc N/N ở mục 2.5.
- Chọn Captain bằng `HOST_SELECT`, `RANDOM` hoặc `RANDOM_SAME_TIER`.
- `captainTierPickMode`, thứ tự snake draft và lượt pick chủ động của Captain.
- Chia đội `AUTO_TIER`.
- Event, theme và cách lock/capture winner của Spin V2; chỉ sửa nguồn decoy/feint ở mục 7.

Như vậy trọng số ảnh hưởng cơ hội **vào trận**, không âm thầm thay đổi xác suất làm Captain hay cách chia đội sau đó.

### 2.2 Chọn mô hình cửa sổ N trận gần nhất

Đề xuất bản đầu dùng `RECENT_WINDOW`:

- Lấy N phòng `FINISHED` mới nhất trên toàn hệ thống, mặc định `N = 5`; **admin cấu hình N trong DB**, host không tự thay đổi giá trị toàn hệ thống này.
- Với mỗi candidate, đếm `k` = số phòng trong cửa sổ mà ngưới đó có mặt trong Top.
- Tính trọng số giảm lũy tiến theo `k`.
- Ngưới không có lịch sử hoặc không tham gia trận nào trong cửa sổ có `k = 0`, trọng số tối đa.

**Cửa sổ phải là N trận chung của hệ thống, không phải N trận gần nhất của từng ngưới.** Nếu lấy theo từng ngưới, một ngưới nghỉ lâu vẫn giữ nguyên các trận cũ trong lịch sử cá nhân và trọng số không bao giờ phục hồi. Với cửa sổ chung, mỗi trận mới diễn ra đều đẩy một trận cũ ra ngoài, kể cả khi candidate không tham gia trận mới đó.

### 2.3 Công thức trọng số

> **Từ 2026-11-17:** công thức dưới đây chỉ còn là **bộ sinh mặc định**. Dãy phần trăm theo k (`selectionWeights`, mặc định `[65, 42.25, 27.46, 17.85, 15]`) do admin chỉnh trực tiếp trong SpinConfig; k=0 cố định 100%. Chi tiết và quy tắc co giãn khi đổi N: `selection-weight-config-plan.md`.

Đề xuất:

```text
weight(k) = max(minWeight, decay ^ k)

windowSize = 5
decay = 0.65
minWeight = 0.15
weight(0) = 1
```

Minh họa:

| Số lần vào Top trong 5 trận gần nhất (`k`) | Trọng số | Tương quan với ngưới chưa chơi |
|---:|---:|---:|
| 0 | 1.0000 | 100% |
| 1 | 0.6500 | 65% |
| 2 | 0.4225 | 42.25% |
| 3 | 0.2746 | 27.46% |
| 4 | 0.1785 | 17.85% |
| 5 trở lên | 0.1500 | 15% (chạm sàn) |

Đây là **trọng số**, không phải xác suất phần trăm được chọn trực tiếp. Xác suất thực tế còn phụ thuộc số candidate, số slot còn lại, sure-pick và trọng số của những ngưới khác.

Ví dụ khi chỉ chọn một ngưới giữa A có `weight = 1` và B có `weight = 0.65`:

```text
P(A) = 1 / (1 + 0.65) = 60.61%
P(B) = 0.65 / (1 + 0.65) = 39.39%
```

Khi chọn nhiều slot không hoàn lại, không dùng phép chia trọng số một lần rồi nhân lên; phải dùng thuật toán sampling không hoàn lại ở mục 4.

### 2.4 Vì sao không chỉ dùng chuỗi liên tiếp

Phương án `CONSECUTIVE_STREAK` có thể dùng:

```text
streak = số trận liên tiếp gần nhất có vào Top
weight = max(minWeight, decay ^ streak)
```

Ví dụ chuỗi 1, 2, 3, 4 trận tương ứng trọng số `0.65`, `0.4225`, `0.2746`, `0.1785`. Chỉ cần nghỉ một trận là streak về 0.

| Tiêu chí | Cửa sổ N trận — đề xuất | Chuỗi liên tiếp |
|---|---|---|
| Phạt khi chơi liên tục | Có, giảm lũy tiến | Có, giảm lũy tiến |
| Phạt khi chơi thưa nhưng vẫn khá thường xuyên | Có | Không đáng kể |
| Phục hồi khi nghỉ | Từng bước khi trận cũ rồi cửa sổ | Ngay sau một trận nghỉ |
| Tránh cảm giác bị phạt lại ngay sau khi vừa nghỉ | Tốt hơn | Kém hơn |
| Cách giải thích cho host | `k/N trận gần nhất` | `streak trận liên tiếp` |
| Độ phức tạp | Thấp | Thấp |

Không đề xuất bản đầu nhân đồng thờ i cả hệ số streak và hệ số recent-count vì phạt hai lần cùng một hành vi, khó hiểu và khó cân bằng. Nếu thực tế cho thấy cần reset nhanh hơn, có thể bổ sung mode streak sau mà vẫn tái sử dụng cùng nguồn lịch sử và sampler.

### 2.5 Có nên có tùy chọn nghỉ khi đã chơi đủ N/N không

**Nên có**, nhưng là chính sách admin toàn hệ thống và mặc định phải là **cho phép chơi tiếp** để giữ tinh thần “giảm xác suất, không loại cứng” và tránh phòng thiếu ngưới bất ngờ.

Đề xuất enum:

```ts
type FullWindowParticipationPolicy = 'ALLOW' | 'REST';

// SpinConfig mặc định:
playerSelectionFullWindowPolicy = 'ALLOW'
```

Ngữ nghĩa khi `k = N`, tức ngưới đó đã vào Top của toàn bộ N trận trong cửa sổ:

| Policy | Kết quả ở lượt tiếp theo |
|---|---|
| `ALLOW` — mặc định | Vẫn được chọn với `weight = minWeight`; không bị khóa |
| `REST` | Không đủ điều kiện vào Top ở lượt này; bị loại khỏi pool trước khi xét sure-pick/weighted sampling |

Quy tắc khi bật `REST`:

- Đây là nghỉ bắt buộc, nên **sure-pick không được ghi đè**. Server phải lọc lại ngay cả khi client cố gửi sure-pick; UI đánh dấu “Đủ N/N · cần nghỉ” và vô hiệu thao tác sure-pick cho ngưới đó.
- Ngưới có `k < N` vẫn dùng công thức trọng số bình thường. Không gán `weight = 0` rồi đưa vào sampler; phải loại khỏi eligible pool để bảo đảm không thể được chọn.
- Sau khi lọc, `targetSize = min(maxPlayers, eligibleCount)`. Nếu `eligibleCount < numCaptains`, từ chối quay với thông báo số ngưới còn đủ điều kiện/số ngưới cần; phòng giữ `WAITING`.
- Các validate chuyên biệt của Captain Tier/AUTO_TIER vẫn chạy trên Top thực tế như hiện tại. Nếu cấu hình không thể hoàn tất với số ngưới hợp lệ, báo lỗi trước khi đổi trạng thái phòng.
- Khi một trận cũ rồi cửa sổ chung, `k` giảm xuống dưới N và ngưới chơi tự động đủ điều kiện trở lại; không cần admin reset tay.
- Host vẫn được chọn candidate, nhưng không thể dùng selection hoặc sure-pick để vượt chính sách admin.
- Policy và N được snapshot vào room config khi tạo phòng. Admin sửa global config chỉ áp cho phòng tạo sau, tránh làm phòng đang chờ thay đổi luật giữa chừng.

Nếu muốn “nghỉ sau N trận **liên tiếp**” thay vì N/N trong cửa sổ, đó là policy khác cần streak; không trộn hai ngữ nghĩa trong cùng toggle này.

## 3. Ngữ nghĩa dữ liệu lịch sử

### 3.1 Một lần “tham gia” là gì

Một ngưới được tính là đã tham gia phòng khi:

- Phòng có `status = FINISHED`.
- `spinResultPlayerIds` chứa `player.id` của ngưới đó.

Không dùng toàn bộ `players` vì danh sách này còn gồm ngưới ngồi bench. Không phụ thuộc vào Captain, đội, ranking, kết quả thắng/thua hoặc việc đã chốt kèo.

Mỗi `playerId` chỉ được đếm tối đa một lần trong một phòng, phòng dữ liệu cũ bị trùng ID.

### 3.2 Phòng offline và dữ liệu cũ

- Trận admin nhập offline được tính, vì đây vẫn là một trận thực tế đã diễn ra và hiện có `spinResultPlayerIds` chứa toàn bộ ngưới vào trận.
- Phòng `FINISHED` thiếu `spinResultPlayerIds` hoặc thiếu thờ i gian hoàn tất hợp lệ không đủ căn cứ đếm; bỏ qua và ghi log cảnh báo ở mức có kiểm soát.
- Không tính điểm/ranking nhập tay thành lượt tham gia.
- Không cần migration hay backfill. Phòng mới chỉ dùng lịch sử sẵn có; thiếu lịch sử thì trọng số mặc định là 1.
- Cấu hình mới được lưu cùng phòng FINISHED để lịch sử phản ánh đúng cơ chế đã dùng tại thờ i điểm quay.

### 3.3 Danh tính ngưới chơi

Không dùng `player.id` làm danh tính xuyên phòng vì ID này gắn với snapshot ngưới chơi trong phòng.

Quy tắc đối chiếu:

1. Ngưới có tài khoản: ưu tiên `userId`, giữ lịch sử khi đổi display name.
2. Dữ liệu lịch sử cũ không có `userId`: cho phép fallback theo `displayName` đã trim và chuẩn hóa Unicode NFC, nhưng **giữ nguyên chữ hoa/thường**.
3. Ngưới thủ công: đối chiếu theo exact display name với bản ghi thủ công/không có `userId`; không tự nhận lịch sử của một tài khoản khác chỉ vì trùng tên.
4. `DK` và `dk` là hai danh tính khác nhau; tuyệt đối không dùng `normalizePlayerName()` hiện tại cho tính năng này vì helper đó lowercase.
5. Hai ngưới thủ công trùng exact display name là trường hợp không thể phân biệt xuyên phòng. Bản đầu nên coi là danh tính mơ hồ, không gán trọng số phạt từ tên mơ hồ; hiển thị cảnh báo để host đổi tên hoặc dùng tài khoản.

Có thể đóng gói quy tắc trong `buildPlayerSelectionIdentity()` và kiểm thử riêng, không trộn với thuật toán random.

### 3.4 Thứ tự cửa sổ

Sắp xếp giảm dần theo:

```text
matchSummary.finishedAt → createdAt → code
```

`code` chỉ là khóa phá hòa ổn định khi hai trận có cùng timestamp. Phòng hiện tại đang `WAITING` nên tự nhiên không xuất hiện trong lịch sử; vẫn nên loại `room.code` khi truy vấn để bảo vệ khỏi dữ liệu/trạng thái bất thường.

## 4. Thuật toán chọn Top N có trọng số

### 4.1 Weighted sampling without replacement

Dùng Efraimidis–Spirakis cho nhóm không phải sure-pick:

```text
Với mỗi candidate i có weight wi > 0:
  ui = số ngẫu nhiên độc lập trong (0, 1]
  keyi = ui ^ (1 / wi)

Sắp xếp key giảm dần, lấy đủ số slot còn lại.
```

Đặc điểm:

- Không hoàn lại, một ngưới không thể xuất hiện hai lần.
- Ngưới trọng số cao có xu hướng đứng trước nhưng không bảo đảm tuyệt đối.
- Trọng số sàn `0.15` bảo đảm ngưới chơi nhiều vẫn còn cơ hội.
- Có thể inject nguồn random trong unit test để kiểm tra deterministic.
- Runtime tiếp tục dùng nguồn ngẫu nhiên cryptographic của server; không dùng `Math.random()` cho quyết định chọn ngưới.

### 4.2 Sure-pick và các trường hợp biên

Quy tắc đề xuất:

1. Ở `RECENT_WINDOW`, đọc lịch sử trước để tính `k`; nếu policy là `REST`, loại candidate có `k = N` trước mọi bước khác.
2. `targetSize = min(maxPlayers, eligibleCandidateCount)` và phải kiểm tra đủ ngưới theo `numCaptains`.
3. Nếu mode `UNIFORM`, giữ nguyên nhánh thuật toán hiện tại và không đọc Mongo.
4. Ở `RECENT_WINDOW + ALLOW`, nếu `candidateCount <= maxPlayers`: trả toàn bộ candidate và có thể bỏ qua query vì weight không làm thay đổi tập được chọn.
5. Ở `RECENT_WINDOW + REST`, **không được dùng shortcut trên** vì vẫn cần lịch sử để biết ai phải nghỉ, kể cả khi tổng candidate không vượt maxPlayers.
6. Sure-pick của ngưới đủ điều kiện vẫn được ưu tiên tuyệt đối trong phạm vi slot sẵn có; không giảm trọng số sure-pick.
7. Nếu số sure-pick nhỏ hơn `targetSize`: shuffle đồng đều sure-pick như hiện tại, lấy toàn bộ; weighted sample nhóm còn lại cho slot còn lại.
8. Nếu số sure-pick lớn hơn `targetSize`: không thể giữ tất cả. Giữ hành vi cũ là chọn đồng đều một phần trong nhóm sure-pick và không lấy ngưới thường.
9. Lịch sử của sure-pick vẫn được tính ở các trận sau nếu họ thực sự vào Top; ưu tiên ở hiện tại không xóa lịch sử.

Kết quả cuối cùng phải có đúng `targetSize` phần tử, không trùng và là tập con của eligible candidate. Traditional và Spin V2 đều dùng chung kết quả này, tuyệt đối không chọn lại winner ở tầng animation.

### 4.3 Ví dụ một lượt quay

Giả sử `maxPlayers = 2`, không có sure-pick:

| Candidate | Số trận trong 5 trận gần nhất | Weight |
|---|---:|---:|
| A | 0 | 1.0000 |
| B | 1 | 0.6500 |
| C | 3 | 0.2746 |
| D | 5 | 0.1500 |

Server tạo một key cho mỗi ngưới, lấy hai key cao nhất. D vẫn có thể được chọn nhưng ít hơn A; không loại D cứng khỏi danh sách.

Nếu A là sure-pick thì A chiếm một slot trước; chỉ B/C/D tham gia weighted sampling cho slot cuối.

## 5. Thiết kế module và thay đổi theo file

### 5.1 Shared config và phân quyền cấu hình

Tại `packages/shared/src/types.ts` và `packages/shared/src/draftEngine.ts`:

```ts
type PlayerSelectionMode = 'UNIFORM' | 'RECENT_WINDOW';
type FullWindowParticipationPolicy = 'ALLOW' | 'REST';

// RoomConfig: snapshot tại thờ i điểm tạo phòng
playerSelectionMode: PlayerSelectionMode;                 // phòng mới: RECENT_WINDOW
playerSelectionWindowSize: number;                        // kế thừa admin, default 5, 1..20
playerSelectionFullWindowPolicy: FullWindowParticipationPolicy; // kế thừa admin, default ALLOW
playerSelectionDecay: number;                             // default 0.65, 0.05..1
playerSelectionMinWeight: number;                         // default 0.15, 0.01..1
```

Phân quyền:

- **Admin toàn hệ thống:** `playerSelectionWindowSize` và `playerSelectionFullWindowPolicy`, lưu trong `SpinConfig` Mongo.
- **Host trong phòng:** mode `UNIFORM/RECENT_WINDOW`, decay và minWeight nếu giữ các control này trên UI.
- Host không được patch N hoặc full-window policy qua `UPDATE_ROOM_CONFIG`; server không dựa vào việc UI ẩn control để phân quyền.
- Khi tạo phòng, `buildInitialConfig()` snapshot N/policy từ `spinConfigService.get()`. Thay đổi admin chỉ áp cho phòng tạo sau; lịch sử trận vẫn đọc được đúng luật đã dùng.

Ràng buộc chéo khi merge config:

- `decay = 1` tương đương không phạt nhưng vẫn đi qua weighted sampler; UI nên giới hạn preset nhỏ hơn 1 hoặc giải thích rõ.
- `minWeight <= 1`.
- Để tránh cấu hình vô nghĩa, yêu cầu `minWeight <= decay` khi `RECENT_WINDOW`.
- Không cho giá trị `NaN`, Infinity hoặc weight 0 trong sampler; REST dùng eligible pool thay vì weight 0.

`UNIFORM` vẫn là lựa chọn hợp lệ để host chủ động quay như cũ. Policy REST chỉ có ý nghĩa khi `RECENT_WINDOW`; UI giải thích rõ và server không áp nó vào nhánh uniform. Không cần migration cho lịch sử cũ; field optional khi đọc dữ liệu cũ và default chỉ áp cho phòng mới/runtime cần giá trị.

### 5.2 DTO và Mongoose

Cập nhật đồng bộ:

- `apps/server/src/dtos/room.ts`: chỉ thêm các field host được phép sửa (`mode`, `decay`, `minWeight`) vào `RoomConfigPatchSchema`; không expose N/policy admin qua patch của host.
- `apps/server/src/services/room/config.ts`: default/merge/clone, snapshot admin config và ràng buộc chéo.
- `apps/server/src/models/Room.model.ts`: thêm đủ năm field vào `ConfigSchema`, đúng default/enum/min/max để lưu snapshot lịch sử.
- `apps/server/src/models/SpinConfig.model.ts`: thêm N/policy global, default lần lượt 5 và `ALLOW`.
- `apps/server/src/services/spinConfigService.ts`: mở rộng `SpinConfig`, `DEFAULT_SPIN_CONFIG`, clone/hydrate/update/persist; validate N là số nguyên 1..20 và policy chỉ nhận `ALLOW/REST`.
- `apps/server/src/routes/adminRoutes.ts`: dùng chung GET/POST `/api/admin/spin-config`, mở rộng nhận diện validation error cho field mới; vẫn bắt buộc admin auth như hiện tại.
- Test lưu–đọc cả room config và SpinConfig để phát hiện field bị Mongoose drop; test restart bằng cách hydrate lại từ document đã lưu.

Không thay đổi schema Player hay thêm dữ liệu lịch sử vào từng user. Không tạo collection mới vì `SpinConfig` hiện đã là singleton cấu hình spin trong DB.

### 5.3 Truy vấn lịch sử chuyên biệt

Thêm vào `RoomRepository`, ví dụ:

```ts
findRecentParticipationRooms(windowSize: number, excludedCode?: string)
```

Query:

- `status: FINISHED`.
- Có `matchSummary.finishedAt` hợp lệ và `spinResultPlayerIds.0` tồn tại.
- Loại phòng hiện tại.
- Sort theo thứ tự ở mục 3.4.
- Limit đúng `windowSize`.
- `.lean()`.
- Chỉ select `code createdAt players.id players.userId players.displayName players.isManual spinResultPlayerIds matchSummary.finishedAt`.

Expose qua `MongoStore`, không gọi repository trực tiếp từ UI/socket.

Không dùng `findFinishedRooms()` vì hàm này tải full room, giới hạn 100 và map nhiều dữ liệu không cần thiết. Không query từng candidate; một lần quay chỉ cần một truy vấn.

### 5.4 Service tính lịch sử và trọng số

Tạo module server riêng, ví dụ `apps/server/src/services/room/playerSelection.ts`:

- `collectRecentParticipation(rooms)`: chuyển projection Mongo thành danh sách participant keys theo trận.
- `countRecentAppearances(candidates, recentRooms)`: trả `k` và cờ danh tính mơ hồ.
- `calculateSelectionWeight(k, config)`: áp công thức và sàn.
- `buildSelectionInputs(...)`: gom dữ liệu phục vụ sampler và preview.

Tách module này khỏi random để test độc lập và có thể thêm streak sau.

`spin.ts` mở rộng `selectTopPlayers()` để nhận danh sách weight/đầu vào tùy chọn; giữ chữ ký tương thích cho nhánh đồng đều nếu phù hợp, nhưng không thêm cơ chế tương thích không cần thiết nếu toàn bộ caller đã được cập nhật.

### 5.5 Điều phối `startSpin()`

`RoomService.startSpin()` cần trở thành async ở mode weighted:

1. Kiểm tra phòng, quyền host, trạng thái và candidate như hiện tại.
2. Nếu mode `UNIFORM`, hoặc `RECENT_WINDOW + ALLOW` có tất cả candidate chắc chắn vào Top, chọn ngay không query.
3. Nếu weighted cần lịch sử, await một query recent rooms, tính `k`, áp policy REST để tạo eligible pool rồi mới tính weight/chọn Top.
4. Validate lại số ngưới đủ điều kiện và capacity Captain trước khi mutate phòng.
5. Chỉ sau khi có kết quả mới thay đổi status ngưới chơi, `spinResultPlayerIds`, `room.status` và Spin V2 state.
6. Nếu là `NEW_V2`, gọi `buildSpinResult(room, topPlayerIds, candidateIds)` từ chính Top đã chọn; nếu Traditional thì không tạo SpinResult/feint. Cả hai trả cùng `topPlayers` cho socket handler.
7. Socket handler hiện đã `await roomService.startSpin()` và dùng chung `handleStartSpin()` cho `START_SPIN`/`START_SPIN_V2`; vẫn phải rà toàn bộ caller/test để await đúng và không tạo nhánh weighted riêng.

**Tránh race khi host double-click trong lúc chờ Mongo:** dùng khóa in-flight theo room code hoặc mutex nhỏ trong `RoomService`. Lượt thứ hai nhận lỗi “Đang chuẩn bị quay”; khóa luôn được giải phóng trong `finally`. Không cần thêm `RoomStatus` mới.

Nếu Mongo lỗi ở `RECENT_WINDOW`:

- Trả lỗi rõ cho host, giữ phòng `WAITING`, không đổi trạng thái ngưới chơi.
- Không âm thầm fallback sang đồng đều vì làm mất công bằng và khó kiểm soát.
- Host có thể thử lại hoặc chủ động đổi `UNIFORM`.
- Không log connection string, credential hoặc secret.

## 6. UX/UI và tính minh bạch

### 6.1 Admin và Lobby configuration

**AdminSpinTab — section “Cân bằng lượt chơi toàn hệ thống”:**

- Input `N trận gần nhất`, số nguyên 1..20, mặc định 5.
- Select `Khi ngưới chơi đã vào Top đủ N/N`: `Vẫn cho phép, chỉ giảm trọng số` (`ALLOW`) hoặc `Bắt buộc nghỉ lượt tiếp theo` (`REST`).
- Nút lưu dùng chung API spin-config và persist vào Mongo; sau reload/restart phải hydrate lại đúng giá trị.
- Mô tả rõ “Áp dụng cho phòng tạo mới; phòng hiện có giữ snapshot cấu hình”.
- Không log/trả secret trong request/response; chỉ trả các field cấu hình công khai như API hiện tại.

**LobbyConfigPanel — section “Cân bằng lượt chơi”:**

- Hai lựa chọn: `Ngẫu nhiên đồng đều` và `Ưu tiên ngưới ít chơi gần đây`.
- Hiển thị N và policy từ snapshot room config ở dạng read-only, ví dụ `5 trận · Đủ 5/5 vẫn được chơi` hoặc `5 trận · Đủ 5/5 phải nghỉ`.
- Host chỉnh mức giảm mỗi lần tham gia nếu giữ control decay (mặc định 35%, tương ứng 0.65); không có input sửa N/policy admin.
- `minWeight` có thể để là hằng số/default ở bản đầu nếu muốn UI gọn; vẫn lưu giá trị trong config để thuật toán minh bạch.
- Tooltip nêu rõ: tính ngưới vào Top trong N trận FINISHED gần nhất; sure-pick chỉ ưu tiên ngưới đủ điều kiện; policy REST có thể loại ngưới đủ N/N.
- Ngưới không phải host chỉ xem, không chỉnh config.

Không đổi nhãn hay bố cục captain/Tier hiện có ngoài phần cần thiết. Cả Traditional và Spin V2 đọc cùng section này, không có cấu hình weighted riêng theo animation mode.

### 6.2 Thông tin trên danh sách ngưới chơi

Đề xuất hiển thị nhỏ trên candidate card khi weighted đang bật:

```text
3/5 trận gần đây · hệ số 0.27
```

Ngưới chưa có lịch sử: `Chưa vào Top trong 5 trận · hệ số 1.00`.

Để có dữ liệu trước khi quay, thêm một socket request/response `GET_PLAYER_SELECTION_WEIGHTS`:

- Chỉ ngưới trong phòng mới được yêu cầu.
- Server dùng `lobbyParticipantIds` hiện tại; rỗng nghĩa là tất cả.
- Trả `{ playerId, recentCount, windowSize, weight, eligible, restRequired, ambiguousIdentity }`, không trả lịch sử chi tiết hay dữ liệu tài khoản.
- Client debounce khi đổi participant/config và bỏ response cũ nếu request mới hơn đã hoàn tất.
- Sure-pick đủ điều kiện vẫn hiển thị hệ số lịch sử nhưng có nhãn “Ưu tiên vào Top”.
- Với `REST` và `k = N`, hiển thị `Đủ N/N · cần nghỉ`, vô hiệu sure-pick và không hiển thị weight như thể vẫn có cơ hội; server vẫn là điểm kiểm soát cuối cùng.

Nếu muốn giảm phạm vi UI ở bước đầu, có thể tách preview thành giai đoạn 3; tuy nhiên trước khi bật mặc định trên production nên có tối thiểu mô tả công thức và kết quả `k/N` để ngưới dùng không cảm thấy quay số thiếu minh bạch.

### 6.3 Audit

Ở mỗi lần weighted spin, log một dòng có cấu trúc:

- Room code, spin mode, selection mode, window, full-window policy, số candidate/eligible, số bị REST và số sure-pick.
- `playerId`, `recentCount`, eligibility, weight và kết quả được chọn ở mức log phù hợp.

Không cần lưu thêm toàn bộ audit vào Mongo ở bản đầu vì config và Top N đã được lưu; tránh nhân đôi dữ liệu. Nếu sau này cần tranh luận/đối soát, mới bổ sung snapshot audit vào match summary theo yêu cầu riêng.

## 7. Sửa feint Spin V2: không chọn lại ngưới đã được chọn

### 7.1 Vấn đề hiện tại

`buildSpinResult()` đang gọi:

```ts
topPlayerIds.flatMap((winnerId, index) =>
  spinEngineService.generateFeints(winnerId, candidateIds, index)
)
```

Trong `generateFeints()`:

- Có một bản ghi feint nhắm ngay winner hiện tại trước khi UI lock winner đó ở bước riêng.
- Decoy chỉ loại `winnerId` hiện tại, chưa loại toàn bộ `topPlayerIds`; vì vậy một ngưới đã nằm trong Top có thể xuất hiện như decoy của winner khác.
- Mỗi vòng random độc lập nên cùng decoy có thể lặp lại nhiều lần.

Điều này làm animation mâu thuẫn với kết quả: ngưới đã được chọn/captured vẫn có thể bị gọi lại như một lần “suýt trúng”.

### 7.2 Invariant mới

1. `winnerIds` là kết quả duy nhất của weighted selection, không trùng và không bị Spin V2 chọn lại.
2. Mọi `feint.targetId` đều là candidate hợp lệ nhưng **không nằm trong `winnerIds`**.
3. Không lặp decoy trong toàn bộ sequence: mỗi `feint.targetId` chỉ xuất hiện tối đa một lần.
4. Winner chỉ xuất hiện ở bước lock/capture thật của `SpinEventView`, không tạo feint nhắm winner trước lock.
5. Nếu không còn decoy hợp lệ, bỏ feint ở vòng đó; không fallback sang winner hoặc decoy đã dùng.
6. Traditional không có feint; quy tắc này chỉ thuộc presentation của `NEW_V2` và không làm thay đổi Top N.

### 7.3 Thuật toán đề xuất

Tạo sequence tập trung thay vì để từng winner tự random từ pool đầy đủ:

```text
winnerSet = Set(topPlayerIds)
decoyPool = unique(candidateIds) - winnerSet
usedDecoyIds = Set()
feints = []

for each winnerIndex in topPlayerIds:
  nếu random < xác suất feint và decoyPool còn phần tử:
    decoyId = lấy ngẫu nhiên một phần tử khỏi decoyPool
    xóa decoyId khỏi decoyPool và thêm vào usedDecoyIds
    thêm { targetId: decoyId, winnerIndex, isPlotTwist: false }
```

Có thể đổi `generateFeints()` thành `generateFeints(winnerIds, candidateIds)` để invariant nằm ở một hàm duy nhất. Nếu vẫn giữ helper theo từng vòng, bắt buộc truyền `blockedIds = winnerSet + usedDecoyIds`; không được chỉ truyền winner hiện tại.

`SpinEventView` tiếp tục lock/capture từng winner như hiện tại và phát các feint còn lại. `getSpinV2DurationMs()` phải dùng số feint thực tế; kiểm tra không có CSS/timeline nào giả định mỗi winner luôn có một hoặc hai feint. Không thêm winner vào mảng feints chỉ để giữ số lượng animation cũ.

### 7.4 Trường hợp biên feint

- `candidateIds = winnerIds`: `feints = []`, animation vẫn lock/capture winners bình thường.
- Chỉ một decoy: decoy xuất hiện tối đa một lần rồi các vòng sau bỏ feint.
- Random quyết định không tạo feint: trả mảng rỗng, không bắt buộc có decoy.
- Candidate đầu vào bị trùng: khử trùng trước khi tạo pool.
- Winner đã capture ở vòng trước: không bao giờ xuất hiện trong feint vòng sau.
- Top N từ weighted selection và sure-pick không đổi sau khi sửa feint.

## 8. Kế hoạch kiểm thử

### 8.1 Unit test công thức, lịch sử và admin config

Tạo test cho:

- `k = 0, 1, 2, 3, 4, 5`, sàn trọng số và config biên.
- Cửa sổ chung: ngưới vắng mặt ở trận mới vẫn thấy trận cũ của mình bị đẩy ra ngoài sau đủ N trận.
- Admin đổi N: query limit và `k/N` thay đổi đúng; giá trị được persist/hydrate sau restart.
- `ALLOW`: ngưới `k = N` vẫn eligible với minWeight; `REST`: ngưới `k = N` bị loại, ngưới `k < N` còn lại đúng weight.
- REST không cho sure-pick vượt quy tắc; trường hợp không đủ ngưới trả lỗi rõ.
- Global config mới chỉ ảnh hưởng phòng tạo sau; snapshot phòng cũ không đổi.
- Thứ tự timestamp, tie-break và giới hạn đúng N.
- Mỗi phòng chỉ đếm một lần dù ID bị trùng.
- Bench không được tính; Top N được tính; offline FINISHED được tính.
- Ranking/manual points không tạo lượt tham gia.
- Đổi display name vẫn map bằng `userId`.
- `DK` và `dk` không trộn lịch sử.
- Manual exact name, dữ liệu legacy và danh tính mơ hồ.
- Candidate mới không có lịch sử nhận weight 1.

### 8.2 Unit test sampler

- Không trùng, đủ số lượng, luôn là tập con eligible candidate.
- Candidate ít hơn/equal `maxPlayers` trả tất cả khi ALLOW; REST vẫn query và lọc trước.
- Sure-pick ít hơn, bằng và nhiều hơn số slot.
- Weight 1 ở mọi ngưới tương đương phân phối đồng đều về mặt kỳ vọng.
- Nguồn random injected cho phép kiểm tra key và thứ tự chọn deterministic.
- Mô phỏng seeded nhiều vòng: ngưới weight cao được chọn nhiều hơn ngưới weight thấp; dùng khoảng tolerance rộng để tránh flaky test, không assert từng kết quả ngẫu nhiên.
- Kiểm thử không có weight 0/NaN/Infinity lọt vào sampler.

### 8.3 Unit test feint Spin V2

- Với mọi kết quả: `feint.targetId` thuộc candidate, không thuộc `winnerIds` và không trùng nhau.
- Không có feint nhắm winner trước lock; mỗi winner vẫn được lock/capture đúng một lần.
- Toàn bộ candidate là winner thì `feints = []` và timeline vẫn hoàn tất.
- Một decoy không bị dùng lại ở vòng sau; hết decoy thì bỏ feint, không fallback sang winner.
- Random injected kiểm tra cả nhánh có/không tạo feint.
- `getSpinV2DurationMs()` khớp số feint thực tế; không giả định số feint cố định trên mỗi winner.
- Sửa feint không thay đổi winnerIds từ weighted selection.

### 8.4 Integration test `RoomService` và cả hai kiểu quay

- Weighted mode gọi đúng một query và truyền weight vào Top N.
- Chỉ tính lịch sử trong candidate host đã chọn; candidate bị host loại không chiếm slot; candidate bị REST loại cũng không chiếm slot.
- `UNIFORM` không query Mongo.
- Candidate đủ Top không query Mongo khi ALLOW nhưng vẫn query khi REST.
- Lỗi repository giữ phòng `WAITING`, trả lỗi và không tạo kết quả spin.
- Double start trong lúc await chỉ tạo một lượt quay.
- Captain random/same-tier và `AUTO_TIER` nhận đúng Top N như trước.
- `TRADITIONAL` dùng weighted Top N, không tạo feint và trả kết quả đúng.
- `NEW_V2` dùng **cùng một** weighted Top N cho `spinResultPlayerIds` và `spinState.spinResult.winnerIds`; không gọi sampler lần hai.
- Socket `START_SPIN` và `START_SPIN_V2` đều await, callback đúng và đi qua cùng weighted selection.
- Config mới qua zod, merge, Mongoose save/load không bị mất; host không thể patch N/policy admin.

### 8.5 Build, lint và browser

- Chạy full server test hiện có, build shared/server/web và lint.
- Chạy server thật cùng web khi kiểm thử UI.
- Admin: đổi/lưu N và ALLOW/REST, reload trang, restart server để kiểm tra hydrate; xác nhận chỉ phòng mới nhận snapshot mới.
- Lobby desktop/mobile: đổi mode/decay, host/non-host, đổi participant, sure-pick, tooltip, badge và trạng thái nghỉ N/N.
- Verify Traditional có weighted selection và không xuất hiện feint.
- Verify Spin V2 có cùng weighted selection, decoy không trùng winner/không lặp, lock/capture đủ Top và tổng thờ i lượng khớp timeline.
- Mặc định chỉ đọc lịch sử Atlas; không seed hay tạo trận FINISHED thật khi chưa được phép.
- Test làm thay đổi lịch sử hoặc ghi SpinConfig trên Atlas chung phải xin phép trước. Ưu tiên Mongo local riêng; nếu bắt buộc dùng Atlas chung phải có cleanup manifest, khôi phục giá trị config ban đầu và xóa/đối soát dữ liệu tạm ngay sau test.

## 9. Thứ tự triển khai đề xuất

### Giai đoạn 1 — Engine thuần và config

1. Thêm shared type/default, zod, room config snapshot và SpinConfig admin.
2. Implement persist/hydrate/validate cho N và ALLOW/REST; thêm API/UI admin.
3. Thêm history projection, identity, recent-count, eligibility và weight functions.
4. Thêm Efraimidis–Spirakis sampler và sure-pick/REST handling.
5. Hoàn thiện unit test engine/config.

### Giai đoạn 2 — Tích hợp cả hai luồng quay và sửa feint

1. Expose query qua `MongoStore`.
2. Tích hợp async `startSpin()`, in-flight lock và lỗi rõ ràng tại điểm dùng chung.
3. Rà mọi caller/test socket; chứng minh Traditional và V2 nhận cùng Top N, không có lần chọn winner thứ hai.
4. Refactor feint thành sequence dùng `winnerSet + usedDecoyIds`; bỏ feint nhắm winner và decoy lặp.
5. Hoàn thiện integration/regression test cho Captain, `AUTO_TIER`, Traditional, V2 và timeline.

### Giai đoạn 3 — UI và minh bạch

1. Hoàn thiện admin/lobby section, tooltip và trạng thái read-only N/policy trong phòng.
2. Thêm preview `k/N`, weight, trạng thái nghỉ và cảnh báo danh tính mơ hồ.
3. Verify bằng server thật cho cả hai kiểu quay; không ghi dữ liệu Atlas ngoài phạm vi được phép.

### Giai đoạn 4 — Quan sát và tinh chỉnh

1. Theo dõi phân bố lượt vào Top, số lần phòng thiếu ngưới do REST và log lỗi lịch sử.
2. Đánh giá N=5, decay=0.65, sàn 0.15 và policy mặc định ALLOW trên dữ liệu thực tế.
3. Chỉ thêm `CONSECUTIVE_STREAK` nếu nhu cầu “nghỉ một trận là reset” thực sự xuất hiện.

## 10. Tiêu chí nghiệm thu

- Host bật weighted mode và chọn Top N từ đúng eligible candidate; cả Traditional và Spin V2 dùng chung một kết quả chọn, không random lại ở tầng V2.
- Ngưới có nhiều lượt vào Top trong N trận gần nhất có trọng số giảm lũy tiến; nghỉ đủ lâu thì phục hồi.
- Admin cấu hình được N và ALLOW/REST, giá trị tồn tại sau reload/restart và chỉ áp cho phòng tạo mới; host không patch được hai setting này.
- ALLOW giữ cơ hội cho ngưới N/N ở minWeight; REST loại đúng ngưới N/N, không cho sure-pick bypass và báo lỗi rõ nếu thiếu ngưới.
- Không trùng winner, không thiếu slot nếu còn đủ ngưới hợp lệ, không thay đổi Captain/draft/AUTO_TIER ngoài Top N đầu vào.
- Feint không nhắm bất kỳ winner nào, không lặp decoy, dừng an toàn khi hết decoy; lock/capture và duration vẫn đúng.
- `DK`/`dk`, tài khoản đổi tên và manual player được xử lý đúng quy tắc danh tính.
- Một lần quay tối đa một truy vấn lịch sử; không N+1.
- Lỗi lịch sử không làm phòng kẹt `SPINNING` và không âm thầm đổi sang uniform.
- UI giải thích được vì sao trọng số thay đổi hoặc vì sao phải nghỉ; snapshot cấu hình được lưu đầy đủ trong lịch sử.
- Toàn bộ test cũ/mới pass, build pass, không có lỗi lint mới; UI của cả hai kiểu quay được verify với server thật.

## 11. Ngoài phạm vi bản đầu

- Không dùng Elo/MMR, thắng/thua hay điểm hạng để tính trọng số lượt chơi.
- Không áp trọng số cho Captain hoặc lượt pick của Captain.
- Không thêm quota theo ngày/tuần hoặc giới hạn tổng số trận của tài khoản; chỉ có tùy chọn nghỉ theo cửa sổ N/N đã mô tả.
- Không thêm bảng/collection lịch sử mới hoặc migration dữ liệu cũ.
- Không kết hợp streak + recent-count trong cùng một công thức.
- Không thay đổi cơ chế leaderboard/manual ranking.

## 12. Ghi chú triển khai thực tế

Bản code trên nhánh `feat/weighted-player-selection` chốt các quyết định sau để giữ phạm vi đơn giản:

- `decay` cố định `0.65` và `minWeight` cố định `0.15`, đặt trong shared; chưa cho host chỉnh từng phòng.
- Host chỉ chọn `UNIFORM` hoặc `RECENT_WINDOW`.
- Admin lưu `selectionHistoryWindow` (N) và `selectionFullWindowPolicy` (`ALLOW`/`REST`) trong `SpinConfig` Mongo; giá trị được snapshot vào `RoomConfig` khi tạo phòng.
- Policy `REST` chỉ áp dụng khi mode là `RECENT_WINDOW`. Sure-pick bị loại nếu ứng viên phải nghỉ; UI disable sure-pick, còn server vẫn lọc lại trước sampling.
- `selectTopPlayers()` dùng Efraimidis–Spirakis cho nhóm không phải sure-pick và vẫn giữ shortcut cho các trường hợp đồng đều.
- `startSpin()` có lock in-flight theo room code; lỗi history giữ phòng `WAITING` và trả lỗi cho host.
- Preview dùng socket `GET_PLAYER_SELECTION_PREVIEW`, trả `recentCount`, `weight`, `eligible`, `restRequired` và `ambiguousIdentity`.
- Feint Spin V2 được gom lại thành sequence: không chứa bất kỳ winner nào, không lặp decoy và dừng an toàn khi hết decoy. Các method `selectWinners`/`startSpinV2` cũ không còn được dùng làm đường chọn winner thứ hai.

Kết quả kiểm chứng đợt này: `117/117` server test pass, build shared/server/web pass, ESLint exit 0. UI được xác minh bundle/app chạy với server thật ở cổng 4000 và socket kết nối; chưa thể xác minh màn Lobby/Admin bằng trình duyệt trong phiên này vì không có tài khoản đăng nhập và không tự ý ghi tài khoản test lên Atlas chung.

## 13. Kế hoạch kết hợp bù trượt và nợ lượt, trần tổng ×2 — 2026-12-17

**Trạng thái: đã được thay thế bởi mục 14, không triển khai phương án nợ.** Nội dung dưới đây chỉ giữ làm hồ sơ so sánh; không thực hiện các thay đổi bộ đếm User/Room, snapshot settlement, transaction hoặc lifecycle được đề xuất tại mục 13. Phương án này chưa từng được đưa vào thuật toán thật.

### 13.1 Mục tiêu và căn cứ mô phỏng

Giảm chênh lệch số lần vào Top ngay trong phiên thực tế **10–20 trận**, đồng thời giảm cảm giác phải trượt nhiều lượt liên tiếp. Giữ weighted random, không chuyển sang ưu tiên tuyệt đối nhóm ít chơi.

Đã mô phỏng 810.000 lượt quay: 12/15/20 người, Top 8, 10/15/20 trận, 1.000 phiên độc lập mỗi cấu hình. Dữ liệu đầy đủ ở [báo cáo phiên ngắn](../tmp/short-session-hybrid-2026-12-16T22-19-26-406Z.json), công thức ở [script mô phỏng](../tmp/compare-short-session-hybrid-20261217.mjs).

| Số trận mỗi phiên | Giảm độ lệch chuẩn lượt chơi khi kết hợp, trần ×2 |
| --- | --- |
| 10 | 16,6–17,2% |
| 15 | 19,4–20,8% |
| 20 | 22,0–24,0% |

Ví dụ 20 người/20 trận: chênh lệch nhiều nhất–ít nhất trung bình giảm từ 5,195 xuống 4,087 lượt; chuỗi trượt dài nhất trung bình giảm từ 6,655 xuống 5,612 lượt. Đây là kết quả với roster cố định, lịch sử và nợ ban đầu bằng 0, không có nghỉ bắt buộc/sure-pick/guarantee. Không coi các mức giảm trên là bảo đảm ở dữ liệu thật; đặc biệt chưa chứng minh chuỗi chờ có giới hạn hữu hạn.

### 13.2 Những gì giữ nguyên

- Trọng số gốc vẫn lấy từ `RECENT_WINDOW`, cửa sổ N và dãy admin hiện có; không thay dãy `[65, 42.25, 27.46, 17.85, 15]` bằng hệ số bù.
- Host vẫn chọn candidates như hiện tại. Sau đó server lọc nghỉ đủ N/N và nghỉ do chuỗi thua để có eligible pool.
- Nghỉ bắt buộc vẫn thắng sure-pick và guarantee. Sure-pick + guarantee vẫn cùng nhóm ưu tiên; vượt slot thì xáo đều trong nhóm.
- Hệ số mới chỉ ảnh hưởng phần bốc thăm theo trọng số; không biến ×2 thành chắc chắn vào, không ghi đè ưu tiên cứng.
- Giữ sampler Efraimidis–Spirakis và nguồn random hiện tại; không chọn lại Top ở tầng animation.
- Áp dụng cùng một đường cho `TRADITIONAL` và `NEW_V2`; không đổi sự kiện, feint, Captain, chia đội, draft, điểm, kèo hoặc leaderboard Skip.
- `UNIFORM` vẫn quay đồng đều trong pool đủ điều kiện. Đề xuất không tích lũy/cập nhật bộ đếm bù mới trong mode này; bộ đếm đang có được giữ nguyên.

Điểm tích hợp đã kiểm tra: `playerSelection.ts:104–157,229–289`, `room/spin.ts:51–83`, `roomService.ts:748–843`. `getIdentityKeys` hiện dùng userId và tên legacy (`playerSelection.ts:41–46`); không thay matching lịch sử cũ trong đợt này.

### 13.3 Công thức chính xác

Với một lượt quay:

- `E`: tập candidates thực sự đủ điều kiện sau các luật nghỉ.
- `M = |E|`: không dùng toàn bộ roster hoặc danh sách BENCH.
- `K`: số slot Top thực tế server sẽ chọn, bao gồm slot sure-pick/guarantee.
- `q = K / M`: phần lượt công bằng của mỗi người trong E ở lượt này.
- `s`: số lần trượt liên tiếp trong các lần người đó đủ điều kiện tham gia quay.
- `d`: nợ lượt đã lưu từ các trận được tính trước đó; có thể âm.
- `w0`: trọng số gốc theo lịch sử N trận và dãy admin.

```text
dBefore = d + q
missFactor = 1 + 0.2 * min(s, 5)
debtFactor = 1 + 0.2 * min(max(dBefore, 0), 5)
bonusMultiplier = min(2, missFactor * debtFactor)
finalWeight = w0 * bonusMultiplier
```

**Phải cộng q trước khi tính debtFactor**, đúng script đã mô phỏng; không dùng chỉ d của trận trước. `dBefore` chỉ là giá trị tính toán ở bước chuẩn bị/preview, chưa ghi DB.

Trần ×2 áp cho **tích hai hệ số**, không phải cho từng hệ số rồi nhân ra ×4, cũng không phải chặn finalWeight ở 1. Ví dụ w0 = 1 có thể thành 2; đó vẫn là trọng số tương đối, không phải 200% xác suất vào Top. Hệ số bù nằm trong [1, 2], nên không giảm thêm trọng số của người đang có nợ âm.

Khi một trận được tính, với mỗi người trong E:

```text
dAfter = dCurrent + q - (selected ? 1 : 0)
sAfter = selected ? 0 : sCurrent + 1
```

`dCurrent/sCurrent` là state mới nhất tại lúc ghi, không ghi đè bằng bản đọc cũ tại startSpin nếu đã có phòng khác cập nhật. Trong phiên tuần tự, `dAfter` tương đương `dBefore - selected`.

- Vào Top: reset chuỗi trượt; chỉ trừ 1 nợ, **không reset toàn bộ nợ**.
- Eligible nhưng không vào Top: tăng chuỗi trượt và nhận q.
- Vắng mặt, host không chọn vào candidates hoặc phải nghỉ: giữ nguyên cả hai bộ đếm; không cộng q, không tăng s và cũng không reset s.
- Không kẹp nợ đã lưu vào [0, 5]; chỉ phần đưa vào debtFactor bị kẹp. Nợ âm và phần nợ vượt 5 phải được giữ để không làm sai nghĩa tích lũy.
- Mức 5 của hai thành phần là hằng số riêng, không đổi theo N của cửa sổ admin. Nợ có phần thập phân; không làm tròn thành số nguyên trước tính hệ số.
- Nếu K = M, tất cả được chọn: q = 1, nợ không đổi và chuỗi trượt về 0.

Ví dụ M = 15, K = 8, d = 1,5, s = 3, w0 = 0,4225: q ≈ 0,5333; dBefore ≈ 2,0333; tích hai hệ số ≈ 2,2507 nên bonusMultiplier = 2; finalWeight = 0,845. Vào Top thì nợ còn ≈ 1,0333 và s = 0; trượt thì nợ ≈ 2,0333 và s = 4.

### 13.4 Phạm vi bộ đếm và dữ liệu cũ — mặc định đề xuất

- Theo **tài khoản userId xuyên phòng**, từ mốc triển khai trở đi; đổi tên hoặc tạo/reset phòng không xóa nợ.
- Không tự reset sau 10/15/20 trận, sau một ngày hoặc khi người chơi tạm vắng. Các mốc này là thời lượng đánh giá, không phải hạn sử dụng bộ đếm. Nếu muốn bộ đếm riêng từng buổi thì cần chốt lại phạm vi trước triển khai.
- Tài khoản chưa có state: d = 0, s = 0; khởi tạo lười khi có trận cần cập nhật, không chạy backfill toàn bộ users.
- Không suy nợ hoặc chuỗi trượt từ Skip, BENCH hoặc roster lịch sử. Query hiện chỉ lưu/phản ánh Top của phòng FINISHED, không lưu eligible pool (`RoomRepository.ts:50–64,203–225`).
- Phòng lịch sử cũ, trận nhập offline và các lần sửa ranking/kèo không có snapshot eligible của một lượt quay mới: không phát sinh nợ/bù. Chúng vẫn ảnh hưởng trọng số recent-window theo luật hiện tại.
- Bộ đếm mới chỉ dùng userId ổn định do server xác định. Không dùng tên hiển thị/gameId do người dùng thay đổi để nối nợ; trường hợp legacy không có userId vẫn dùng trọng số lịch sử cũ, không nhận bộ đếm bù mới.

### 13.5 Mốc tính lượt — mặc định đề xuất

Đề xuất tính khi phòng **FINISHED được lưu thành công**, cùng mốc dữ liệu mà thuật toán lịch sử hiện tại đang dùng (`mongoStore.ts:23–26`). FINISHED ở đây là phòng đã chốt đội/Draft, **không chờ nhập ranking, chốt kèo hoặc trận trong game thực sự kết thúc**. AUTO_TIER hiện đi thẳng tới FINISHED sau quay (`roomService.ts:873–890`).

- Tại `startSpin`: đóng băng E, K, M, userId và Top đã chọn sau validation; chỉ tính hệ số để chọn, chưa tăng bộ đếm.
- Snapshot này đi cùng phòng qua animation, Captain và draft; không dựng lại E từ BENCH hoặc roster tại lúc kết thúc.
- Tại FINISHED: ghi kết quả phòng + cập nhật bộ đếm + đánh dấu đã tính **trong cùng transaction**.
- Lượt chuẩn bị lỗi, không đủ eligible, không chốt được Top hoặc phòng chưa tới FINISHED: chưa phát sinh credit/trượt/lượt chơi.
- Khóa dữ liệu một lần theo room code/snapshot; timer và thông báo kết thúc animation của client không trực tiếp cập nhật bộ đếm.
- Reset phòng sau FINISHED giữ bộ đếm tài khoản, tạo snapshot mới cho room code mới; không mang snapshot đã chốt sang phòng mới.

Mốc này giữ nghĩa “lượt chơi” hiện có và tương đương mô phỏng ở các phiên tuần tự mỗi lượt đều hoàn tất. Nếu muốn tính ngay khi được chọn vào Top, kể cả bỏ dở draft, đó là quyết định nghiệp vụ khác; không âm thầm trộn hai mốc.

### 13.6 Lưu dữ liệu và chống tính hai lần

Đề xuất mở rộng dữ liệu hiện có, **không thêm journal/collection riêng hoặc cơ chế khôi phục toàn bộ phòng đang chạy**:

1. `User.model.ts`: subdocument nội bộ `playerSelectionBalance` với `debt`, `consecutiveEligibleMisses`; signed Number cho debt, số nguyên không âm cho misses. Thiếu field được hiểu là 0.
2. `RoomState` và `Room.model.ts`: snapshot selection chứa phiên bản công thức, eligible playerId/userId, selected playerIds, K và M; dấu `selectionBalanceAppliedAt` chỉ do server ghi. Snapshot không chứa cookie/token hay dữ liệu auth.
3. `UserRepository`: một query theo toàn bộ userIds để đọc state; không query từng player, không trả counters mới qua response auth/profile mặc định.
4. `RoomRepository.saveFinishedRoom`: transaction đọc bản ghi phòng mới nhất; nếu snapshot chưa được tính thì cập nhật state tất cả tài khoản eligible và đánh dấu đã tính; sau đó lưu kết quả FINISHED. Nếu đã tính, chỉ lưu các phần kết quả khác.
5. Dấu đã tính và snapshot gốc không bị `$set` từ bản room RAM cũ xóa/ghi đè khi lưu lại kèo, ranking hoặc summary. Chỉ có một snapshot chuẩn cho một room code.

Transaction phải dùng state tài khoản mới nhất và xử lý write conflict khi hai phòng cùng chốt; cập nhật nợ là cộng q rồi trừ selected, còn chuỗi trượt reset/tăng theo thứ tự giao dịch đã commit. Retry transaction không phát lại animation, bốc lại Top hoặc cấp thưởng; những tác vụ này nằm ngoài transaction.

Hai phòng quay đồng thời có thể đọc cùng state trước khi một phòng FINISHED; kế hoạch bảo đảm không mất/nhân đôi cập nhật, **không cam kết quyết định chọn của phòng sau thấy kết quả chưa được chốt ở phòng trước**. Đây cũng là giới hạn của recent-window hiện tại.

Không dùng fire-and-forget lỗi chỉ log cho bước cập nhật bù. Cần await chốt dữ liệu trước khi công bố FINISHED/reset hoặc cho lần quay kế tiếp của cùng chuỗi phòng sử dụng state mới. Lỗi DB phải được trả rõ, giữ bản chốt/snapshot để thử lưu lại và không âm thầm fallback uniform. Hoàn tất trên bản chuẩn bị, không phát một trạng thái FINISHED một phần rồi mới phát hiện transaction thất bại.

Transaction nhiều document yêu cầu Mongo replica set phù hợp. Hiện source chưa có đường transaction cho tác vụ này; phải kiểm chứng ở môi trường QA riêng trước khi chốt triển khai. Không dùng hai lần ghi rời rạc nếu transaction chưa được hỗ trợ.

### 13.7 Tích hợp engine và điểm thay đổi

| File/điểm hiện tại | Thay đổi dự kiến |
| --- | --- |
| `apps/server/src/services/room/playerSelection.ts:104–157,177–198,229–289` | Tính profile gốc/rest trước; xác định E/K/M; đọc balance theo userId; áp cùng helper công thức cho preview và chọn thật; trả snapshot nội bộ cho startSpin. Shortcut không-history vẫn phải có E/K/M chính xác khi cần bookkeeping. |
| `packages/shared/src/types.ts:51–77` | Bổ sung baseWeight, chuỗi trượt, debt trước quay và bonusMultiplier cho profile; weight tiếp tục mang nghĩa trọng số cuối. Thêm kiểu snapshot tối thiểu. |
| `apps/server/src/models/User.model.ts:25–39,72–88` và `repositories/UserRepository.ts:77–84` | Lưu/đọc state balance theo tài khoản, projection riêng; không expose nhầm vào profile/auth hoặc cho client patch. |
| `apps/server/src/models/Room.model.ts:13–85,141–164` | Lưu snapshot và marker, không để Mongoose bỏ các field mới. |
| `apps/server/src/repositories/RoomRepository.ts:22–41,178–225` và `store/mongoStore.ts:23–26` | Map snapshot và chốt transaction idempotent trong đường lưu FINISHED chung. Giữ các đường ghi kết quả hiện có nhưng không tính bù lại. |
| `apps/server/src/services/roomService.ts:748–843,845–891,1459–1476,1513–1551` | Đóng băng snapshot tại start; xử lý FINISHED có await cho cả AUTO_TIER và draft; reset không đua với settlement và không xóa balance. |
| `apps/server/src/socket/socketHandler.ts:298–411,643` và các caller finishDraft/makePick/autoPick | Propagate async nếu cần; chỉ phát state/result bước tiếp theo sau khi hoàn tất bước chốt liên quan. Các caller completeSpin/reset ở socket đã await, nhưng test và caller draft vẫn phải rà lại. |
| `apps/web/src/components/lobby/LobbyPlayersPanel.tsx:45–79,305–328` | Chip hiển thị weight cuối; tooltip giải thích base, trượt, nợ và bù. Giữ nhãn nghỉ/guarantee ưu tiên cao hơn, không thêm hàng/card làm lobby phình ra. |
| `apps/server/test/weightedPlayerSelection.test.cjs` | Bổ sung công thức, snapshot, vắng/nghỉ, identity, lifecycle và regression; thêm test transaction trên DB QA riêng khi kiểm chứng persistence. |

`room/spin.ts` không cần đổi sampler/nhóm ưu tiên. Dãy trọng số, N và các toggle nghỉ/guarantee của admin giữ nguyên. 20%/5 mức/trần ×2 là hằng số đã chọn cho bản này; không thêm toggle bật/tắt, nút reset nợ hoặc bốn ô cấu hình mới khi chưa có nhu cầu.

Preview chỉ đọc và tính, không cộng debt hay tăng misses. Khi host đổi candidates, K/M và multiplier phải được tính lại trên eligible pool mới. Preview là ảnh chụp trạng thái tại lúc đọc; server tính lại khi startSpin, không tin con số client gửi.

### 13.8 Kế hoạch kiểm thử và nghiệm thu

**Engine thuần:**

- Chặn tích tổng ở ×2, không ×4; weight cuối luôn trong [w0, 2 × w0].
- d âm/0/dương, d lớn hơn 5; debt phân số và cộng q trước tính hệ số; s = 0/1/5/>5.
- Vào Top chỉ trừ 1 nợ, reset s; trượt tăng s và q; ngoài E giữ nguyên.
- K = M, K/M biến thiên, Top không trùng và đủ slot, tổng số lượt selected = tổng K. Với toàn bộ identities được theo dõi, tổng biến thiên debt mỗi trận ≈ 0 trong sai số số thực.
- State đầu bằng 0: hệ số debt trước vòng đầu giống nhau cho mọi eligible, không thiên vị người mới chỉ do thứ tự roster.

**Luật hiện tại và lifecycle:**

- REST/chuỗi thua vẫn loại trước sure-pick; guarantee/sure-pick vượt slot vẫn xáo đều.
- UNIFORM không áp hệ số mới và không cập nhật balance; nghỉ bắt buộc vẫn đúng như current code.
- Host loại candidates, nghỉ tự nguyện, disconnect/leave lúc WAITING không bị cộng trượt; đổi tên/create/reset vẫn nhận state userId đúng.
- Preview gọi nhiều lần không thay state; đổi pool làm q thay đổi; startSpin đóng băng snapshot đúng.
- TRADITIONAL/NEW_V2 dùng cùng Top; AUTO_TIER, captain draft và reset đều đi đúng đường chốt một lần.
- Chuẩn bị quay lỗi, draft chưa FINISHED, lỗi transaction, save lại sau khi khóa kèo/sửa ranking, hai callback completion và hai phòng cùng tài khoản: không cộng hai lần hoặc mất nợ.
- Restart sau transaction thành công giữ state; phòng đang chạy mất khi restart vẫn là giới hạn RAM hiện có, không tự suy nó thành trận đã chơi.
- Bản ghi User/Room cũ thiếu field vẫn đọc được, không backfill; offline/history không có snapshot không cập nhật balance.

**Mô phỏng phiên ngắn trên engine mới:**

- Lặp 12/15/20 người, Top 8, 10/15/20 trận, ít nhất 1.000 seeds mỗi cấu hình; đối chiếu công thức với báo cáo đã có.
- Chạy qua đường production selection + bookkeeping đã build, không chỉ sampler với trọng số tự tính ngoài engine.
- Bổ sung có người vào/rời/không được host chọn, REST/guarantee/sure-pick, N/dãy admin tùy chỉnh, nợ ban đầu khác 0 và debt âm lớn.
- Báo cáo SD, gap trung bình/P95, min/max lượt, chuỗi trượt dài nhất/P95, tỷ lệ chờ ≥5; ghi giới hạn đo và lưu báo cáo mới có timestamp, không đè file cũ.
- Cải thiện 17–24% là mốc tham khảo ở fixture cũ, không đặt thành assertion cho mọi cấu hình. Không yêu cầu gap ≤1 vì không dùng strict priority.

**Build và QA thật khi triển khai:**

- Full build shared/server/web, full test và lint; không chỉ chạy test mới.
- Persistence phải kiểm thử với Mongo hỗ trợ transaction riêng, không chỉ mock trả thành công; xác minh marker và state trước/sau repeat save/restart.
- Khởi động dev server và dùng browser kiểm tra lobby desktop/mobile, host/non-host, thay pool, tooltip hệ số, chắc chắn nghỉ/vào, hai kiểu quay; kiểm tra console và các flow cũ.
- Thao tác QA có ghi DB dùng môi trường riêng hoặc chỉ thực hiện sau khi được phép; không tự ghi/cập nhật PROD hay Atlas chung. Nếu chưa kiểm thử browser/persistence được phải báo rõ, không kết luận đã nghiệm thu.

### 13.9 Thứ tự triển khai sau khi duyệt

1. **Chốt nghiệp vụ:** xác nhận các mặc định đề xuất ở 13.4–13.5: userId xuyên phòng, không reset theo buổi; tính tại FINISHED; UNIFORM tạm dừng balance. Công thức 20%, 5 mức và trần tích ×2 đã được chọn trong yêu cầu lập kế hoạch.
2. **Nhánh + engine:** tạo nhánh `feat/hybrid-selection-balance` khi được yêu cầu triển khai; thêm helper thuần và tests công thức, chưa bật một đường ghi state thiếu idempotence.
3. **Snapshot + persistence:** schema, projection, transaction, marker; kiểm chứng DB thật và lỗi/retry. Nếu transaction không khả dụng, dừng để chốt lại thiết kế trước khi nối vào luồng đang chạy.
4. **Lifecycle + preview:** tích hợp cả hai spin, AUTO_TIER/draft/reset và các caller async; dùng chung công thức preview, cập nhật tooltip/chip tối thiểu.
5. **Nghiệm thu:** full regression, mô phỏng 10–20 trận có attendance/lịch sử đa dạng, QA browser và persistence, review diff. Chỉ commit/push/deploy khi user yêu cầu riêng.

Deploy sau nghiệm thu, ưu tiên lúc không có phòng đang chơi để tránh giới hạn phòng RAM khi restart. Cần build shared/server/web và server restart; không seed/backfill/reset balance cũ. Những bộ đếm mới bắt đầu bằng 0 từ mốc triển khai, còn trọng số recent-window vẫn đọc lịch sử sẵn có.

## 14. Kế hoạch đang áp dụng: bù người chơi ít theo lịch sử, chỉ tính sau ngày tạo tài khoản, trần ×2 — 2026-12-17

**Trạng thái: user đã chọn cách 1; đã triển khai code trên nhánh `feat/history-window-bonus`, chưa commit.** Mục này thay thế toàn bộ hướng bù trượt/nợ tại mục 13. Đã build shared/server/web, `npm test` pass 515/515, lint 0 error; chưa QA trình duyệt thật và chưa chạy lại mô phỏng có điều kiện ngày tạo tài khoản. Chưa ghi DB, push hoặc deploy.

### 14.1 Mục tiêu và phạm vi

Giảm chênh lệch lượt vào Top trong phiên 10–20 trận, tận dụng trực tiếp lịch sử FINISHED đã có và vẫn giữ weighted random. Không lưu nợ, không khôi phục chuỗi quay trượt từ BENCH, không chuyển sang ưu tiên cứng nhóm ít lượt.

**Bổ sung mốc ngày tạo tài khoản:** chỉ tính các trận có thời điểm chốt trận **lớn hơn** `createdAt` của tài khoản. Trận trước khi tài khoản tồn tại không được coi là skip/ít chơi của người mới. Tài khoản chưa có trận nào sau ngày tạo sẽ giữ bonus ×1, không tự động nhận ×2 vì `c = 0`. Phần này không thay đổi trường Skip toàn hệ thống trên leaderboard.

Hai lớp độc lập:

- **N:** cửa sổ trọng số gốc hiện tại, do admin cấu hình, mặc định 5; giữ nguyên dãy trọng số và các luật nghỉ/guarantee.
- **W:** cửa sổ đếm lượt để tính bonus mới; **đề xuất mặc định 20**. Không đổi N thành 20 để thay thế cơ chế hiện tại.

W = 20 phù hợp mục tiêu quan sát phiên 15–20 trận. Mô phỏng cho thấy W = 10 tốt hơn với phiên mới chỉ 10 trận khi đã có lịch sử cũ; W = 20 tốt hơn với phiên 20 trận; ở mốc 15 kết quả tùy cấu hình. Cần duyệt W trước triển khai, không tự đoán độ dài phiên tương lai hoặc tự thay W giữa chừng.

Bản đầu dùng hằng số W trong shared để server/preview cùng nguồn, không thêm toggle bật/tắt hoặc control admin mới. Nếu user chốt W = 10 thì thay giá trị đề xuất này trước khi code; 20% và trần ×2 giữ nguyên.

### 14.2 Công thức và điều chỉnh theo ngày tạo tài khoản

1. Host chọn candidates như hiện tại.
2. Dựng profile gốc và lọc người phải nghỉ theo N/N hoặc chuỗi thua để có tập đủ điều kiện E.
3. Trong cùng W phòng FINISHED gần nhất, với từng người i trong E có danh tính và ngày tạo tài khoản hợp lệ:
   - `matchTime(r)` = `matchSummary.finishedAt` của phòng; nếu thiếu thì dùng `createdAt` của phòng.
   - Chỉ tính phòng `r` khi `matchTime(r) > createdAt(account i)` (so sánh thời gian tuyệt đối, dấu `>` nghiêm ngặt; trận hoàn tất trước khi tài khoản được tạo không tính).
   - `O_i` là tập phòng trong W thỏa điều kiện trên; `h_i = |O_i|` là số trận thực sự quan sát được sau ngày tạo.
   - `c_i` = số phòng trong `O_i` mà người i có trong Top. Đây là dữ liệu cho bonus, không đọc Skip toàn hệ thống.
4. Nhóm tính tỷ lệ gồm các thành viên đủ điều kiện, có identity đáng tin và ngày tạo tài khoản hợp lệ với `h_i > 0`. Tính tỷ lệ vào Top chung trên các trận đã quan sát:
   `meanRate = Σ c_j / Σ h_j`. Nếu tổng `h_j = 0` thì `meanRate = null`.
5. Nhân bonus vào trọng số gốc; phần thiếu tính theo số trận thực sự có thể tham gia sau ngày tạo:

```text
baseWeight_i = trọng số hiện tại từ k_i trong N trận và dãy admin

observedRooms_i = h_i
playedInObserved_i = c_i

meanRate = (Σ c_j) / (Σ h_j)        # chỉ nhóm j đủ điều kiện, đáng tin, h_j > 0
expected_i = meanRate * h_i
shortfall_i = max(expected_i - c_i, 0)
bonusMultiplier_i = min(2, 1 + 0.2 * shortfall_i)
finalWeight_i = baseWeight_i * bonusMultiplier_i
```

- Khi mọi người đã có đủ W trận sau ngày tạo (`h_i = W`), `expected_i` chính là trung bình `mu` của cửa sổ W như công thức ban đầu; `shortfall_i = max(mu - c_i, 0)`.
- Tài khoản mới có `h_i = 0` (chưa có trận nào sau ngày tạo): `expected_i = 0`, `shortfall_i = 0` dù `c_i = 0`; **multiplier = 1, không tự nhận ×2**.
- Tài khoản tạo gần đây có ít trận quan sát được chỉ được so trên `h_i` trận đó, không bị coi là 0/W. Ví dụ W = 20, `meanRate` = 0,3, `h` = 2, trượt cả 2 (`c = 0`): `expected = 0,6`, `bonus = 1,12`, không phải ×2.
- `shortfall` có thể là số thập phân; không làm tròn thành số nguyên trước khi tính multiplier.
- Người bằng hoặc cao hơn kỳ vọng: multiplier = 1, không bị phạt thêm. Người thấp hơn: tăng 20% hệ số cho mỗi lượt chênh; chặn **bonus ở ×2**, không chặn finalWeight ở 1 và không hiểu là cộng điểm phần trăm xác suất vào Top.
- Thêm/bớt người trong tập quay hoặc một người phải nghỉ có thể làm `meanRate` thay đổi; server tính lại từ E, không lấy trung bình toàn bộ tài khoản hoặc roster ngoài candidates. Tài khoản `h = 0` không làm thay đổi `meanRate`.
- Nhóm tính tỷ lệ phải có `reliableKeys.length > 0` theo ownership của identity hiện tại; không chỉ kiểm tra `!ambiguousIdentity`, vì không có key nào vẫn có thể mang cờ ambiguous = false.
- Danh tính thiếu/mơ hồ hoặc không có ngày tạo tài khoản hợp lệ (người thủ công, tài khoản legacy thiếu `createdAt`): không đưa vào `meanRate`, không nhận bonus mới, giữ multiplier = 1 và cách xử lý trọng số gốc hiện có. Khi không có thành viên đủ điều kiện với key và ngày tạo đáng tin, `meanRate = null`, không áp bonus.
- `skip sau ngày tạo` của tài khoản i có thể hiểu là `h_i - c_i` (số trận quan sát được mà không vào Top); trận trước ngày tạo không nằm trong `h_i`. Trường `skipped` trên leaderboard toàn hệ thống vẫn giữ nguyên semantics và không được dùng trực tiếp cho bonus.

Đây là số liệu suy ra mỗi lần đọc lịch sử, **không phải khoản nợ phải trả**. Không lưu shortfall hoặc multiplier làm bộ đếm để cộng dồn qua các lần quay.

### 14.3 Dữ liệu cũ, ngày tạo tài khoản, người vắng và reset

- Dùng cùng nguồn `findRecentParticipationRooms`: phòng FINISHED có Top, thứ tự `matchSummary.finishedAt → createdAt → code`, loại phòng hiện tại (`RoomRepository.ts:50–64`). Thời điểm trận dùng `matchSummary.finishedAt` (fallback `createdAt` của phòng).
- Ngày tạo tài khoản lấy từ `createdAt` trong User tương ứng, đọc theo lô từ các `userId` đáng tin của candidates; không lấy từ ngày vào phòng, ngày có trận đầu tiên hay ngày cập nhật tài khoản. `User.createdAt` hiện có sẵn trong schema và mapper (`User.model.ts:86`, `UserRepository.ts:194`).
- Chỉ phòng có `matchTime > createdAt` được tính cho tài khoản đó. Phòng cũ vẫn chiếm vị trí trong W chung toàn hệ thống nhưng bị loại khỏi `O_i/h_i/c_i` của tài khoản được tạo sau thời điểm chốt trận; không đọc thêm phòng cũ hơn để “bù đủ W” cho người mới.
- W là cửa sổ chung, như cơ chế N hiện tại; `h_i` là số phòng trong W thực sự sau ngày tạo của từng tài khoản. Không lấy W trận gần nhất của riêng từng người và không tự tạo khái niệm nhóm phiên từ tất cả tài khoản.
- Mỗi người chỉ đếm một lần trong một phòng. Dùng mapping userId/legacy và loại khóa mơ hồ hiện có; không đổi quy tắc nối danh tính trong đợt này.
- Có hàng trăm trận cũ vẫn dùng được ngay cho tài khoản đủ điều kiện ngày tạo: chỉ đọc phần cần thiết của cửa sổ, không quét toàn bộ DB, không migration/backfill và không khởi tạo state tài khoản.
- Nếu lịch sử mới có H < W phòng, dùng các phòng thực sự có; không thêm phòng giả hoặc nhân c_i lên W/H. Điều kiện ngày tạo còn có thể làm `h_i < H` cho một tài khoản.
- Trận offline có Top/danh tính hợp lệ vẫn được đếm như trọng số gốc hiện tại; riêng bonus chỉ đếm nếu trận đó lớn hơn ngày tạo tài khoản. Không nhân số lượt theo các đợt ranking; sửa điểm không tự tạo một lượt vào Top.
- Người vắng không được đưa vào E hoặc chọn khi đang vắng. Khi quay lại, `c_i` được suy lại từ các trận sau ngày tạo, nên có thể nhận bonus vì ít chơi hơn; không cần biết vắng hay quay trượt ở từng trận cũ.
- Sang phiên mới/reset phòng/restart server: không có bộ đếm để reset hoặc phục hồi. Các trận cũ còn trong W và sau ngày tạo vẫn ảnh hưởng; ra khỏi W thì ảnh hưởng tự mất.
- Phòng trong query thiếu roster/mapping vẫn chiếm vị trí trong W; chỉ đếm Top đối chiếu được, không lọc phòng rồi đọc bù làm thay đổi cửa sổ N/W.
- Với `h_i > 0`, `c_i = 0` nghĩa là không tìm thấy lượt Top đối chiếu được trong các trận sau ngày tạo; không chứng minh người đó chưa từng chơi nếu dữ liệu cũ thiếu mapping. Với `h_i = 0`, không có dữ liệu để tính bonus và multiplier = 1; không được dùng `c_i = 0` của trường hợp này như 0 lượt trên W.
- Không suy dữ liệu thiếu thành chuỗi quay trượt hoặc phát minh lịch sử bổ sung. Nếu thiếu `createdAt` hoặc ngày tạo không hợp lệ, không lấy một mốc suy đoán làm ngày tạo: tài khoản giữ multiplier = 1 và không vào nhóm tính `meanRate`.

### 14.4 Giữ nguyên luật và vòng đời phòng

- Bonus chỉ hoạt động trong `RECENT_WINDOW`. `UNIFORM` giữ chọn đồng đều trong pool đủ điều kiện và không đọc thêm W chỉ để tính bonus; các query phục vụ luật nghỉ hiện tại vẫn giữ nguyên.
- Nghỉ N/N và chuỗi thua vẫn được xác định từ cửa sổ/config gốc, không bị kéo dài theo W. Nghỉ bắt buộc vẫn thắng sure-pick và guarantee.
- Sure-pick + guarantee giữ nguyên nhóm ưu tiên; nếu vượt slot vẫn xáo đều trong nhóm. Bonus không cho người phải nghỉ vào Top và không biến multiplier ×2 thành chắc chắn vào.
- Giữ sampler, nguồn random và số slot hiện tại. Traditional/Spin V2 dùng chung Top, không chọn lại người ở animation.
- Không đổi Captain, draft, AUTO_TIER, format RANDOM, kèo, ranking, reward hoặc cách lưu FINISHED. Trường Skip trên leaderboard là thống kê toàn hệ thống, không đổi công thức; bonus dùng `h_i/c_i` sau ngày tạo như định nghĩa tại mục 14.2.
- Không ghi thêm ngày tạo tài khoản vào Player/Room: chỉ đọc `User.createdAt` hiện có và so với thời điểm trận. Không đổi `resetRoom`, `startSpin` hay User profile.
- Không sửa completeSpin/finishDraft/reset thành async vì bonus này; không cần journal, transaction hay marker settlement.
- Preview chỉ đọc, không làm thay đổi lịch sử. StartSpin tự đọc và tính lại; không tin weight/mean gửi từ client.
- Lỗi đọc lịch sử vẫn báo rõ và giữ phòng WAITING, không âm thầm quay uniform. Khóa chống double-start hiện tại giữ nguyên.

### 14.5 Tích hợp server: đọc lịch sử + ngày tạo theo lô, một builder profile

`historyReadLimit` cần lấy tối đa:

```text
RECENT_WINDOW: max(N, W, số phòng cần cho luật chuỗi thua)
UNIFORM: giữ số phòng cần cho các luật hiện tại, không cộng W
```

Nguồn đọc cho một lượt preview/quay:

1. Query phòng recent FINISHED như hiện tại, limit theo `historyReadLimit`; projection đã có `players.id/userId/displayName`, `spinResultPlayerIds`, `createdAt`, `matchSummary.finishedAt`.
2. Một query theo lô lấy `_id` và `createdAt` của các `userId` hợp lệ/đáng tin trong candidates (ví dụ `UserModel.find({ _id: { $in: ids } }).select('_id createdAt').lean()` qua repository/store). Không query từng player (không N+1), không trả `createdAt` ra ngoài; không ghi hay cập nhật User.
3. Từ hai kết quả, dựng identity, k/N, baseWeight, restRequired, guaranteed; với từng người, lọc phòng `matchTime > account.createdAt`, tính `h_i`, `c_i`.
4. Lọc E, nhóm `reliableKeys.length > 0` có `createdAt` hợp lệ và `h_i > 0`, tính `meanRate`; áp bonus trong RECENT_WINDOW. Khi pool không có trận quan sát hợp lệ, mode UNIFORM hoặc thiếu ngày tạo, `meanRate = null`, multiplier = 1. Giữ weight của profile mang nghĩa **trọng số cuối**.
5. Preview và selectTopPlayersWithHistory dùng cùng builder/helper để tránh nói một hệ số nhưng quay bằng hệ số khác. Chỉ truyền weights của người đủ điều kiện vào sampler; số slot và guaranteedIds giữ nguyên.

Nếu đọc User `createdAt` lỗi, cùng chính sách với lỗi lịch sử: báo lỗi rõ và giữ phòng `WAITING`, không âm thầm bỏ mốc ngày tạo rồi cho bonus sai. Nếu tài khoản không có ngày tạo hợp lệ một cách hợp lệ (manual/legacy), xử lý trung lập như mục 14.3, không phải lỗi query.

Shortcut có thể giữ khi toàn bộ candidates chắc chắn vào Top và không có luật nào cần history; vì không có bộ đếm cần cập nhật, không bắt buộc query thêm chỉ để bookkeeping. Preview vẫn cần lịch sử và ngày tạo để giải thích hệ số. Không tự dùng profile rỗng làm cơ sở tính tỷ lệ.

Các vòng N, W và lookback chuỗi thua phải được slice riêng: đọc 20 phòng không đồng nghĩa đếm 20 phòng cho luật N/N hoặc chuỗi thua. Điều kiện `matchTime > createdAt` chỉ lọc cho `h_i/c_i` của bonus, không làm giảm lịch sử dùng cho trọng số gốc N hay luật nghỉ hiện có.

### 14.6 Shared profile và UI tối thiểu

Profile bổ sung `baseWeight`, `balanceCount`, `balanceWindowSize`, `balanceObservedRooms`, `balanceMeanRate`, `balanceExpectedCount`, `balanceMultiplier`; `weight` tiếp tục là trọng số cuối. `balanceObservedRooms = h_i`, `balanceCount = c_i`, `balanceExpectedCount = expected_i`. Khi danh tính không có key đáng tin, thiếu `createdAt` hoặc mode UNIFORM: các trường dữ liệu bonus là null và multiplier = 1; khi `h_i = 0`: `balanceObservedRooms = 0`, `balanceCount = 0`, `balanceExpectedCount = 0`, `balanceMeanRate` lấy từ nhóm nếu có, multiplier = 1. `balanceMeanRate` là null khi không có nhóm quan sát hợp lệ/UNIFORM. Không thêm debt/misses vào User/Room.

- Lobby giữ chip gọn `k/N trận · x<weight cuối>`.
- Tooltip giải thích hai lớp, ví dụ: `Gốc ×0,42 · 3 lượt / 12 trận sau ngày tạo tài khoản · trung bình 30% · bù ×1,60 → hệ số ×0,67`.
- Tài khoản `h = 0`: tooltip `Chưa có trận nào sau ngày tạo tài khoản · giữ hệ số gốc`; không hiển thị như 0/W đã chơi và không hiện bù ×2. Thiếu ngày tạo: `Chưa xác định được ngày tạo tài khoản · giữ hệ số gốc`.
- Khi H < W hoặc `h_i < W`, tooltip nói rõ số trận thực sự quan sát được (`h_i`), không khiến người dùng hiểu là có đủ W trận; nếu lịch sử thiếu mapping thì dùng nhãn số lượt đối chiếu được, không khẳng định chưa từng chơi. Các giá trị null không được hiển thị thành count/mean = 0.
- Nhãn nghỉ/guarantee/trùng tên vẫn ưu tiên cao hơn; không hiển thị bonus như xác suất hoặc như suất chắc chắn.
- Dòng tóm tắt luật trong lobby thêm mô tả read-only `Bù người chơi ít trong W trận sau ngày tạo tài khoản · tối đa ×2`; không thêm card/modal/hàng điều khiển dài hoặc control admin mới.
- Thay participant/config khiến preview tính lại trên pool mới; response cũ vẫn bị bỏ theo cơ chế hiện có. Việc một phòng khác FINISHED sau preview có thể làm hệ số lúc start khác preview, như lịch sử hiện tại.

### 14.7 Các file dự kiến thay đổi

| File/điểm đã kiểm tra | Việc dự kiến |
| --- | --- |
| `packages/shared/src/draftEngine.ts` hoặc hằng số shared phù hợp | W mặc định và các hằng số bonus 0,2/trần 2; không thay bộ sinh dãy trọng số gốc. |
| `packages/shared/src/types.ts:51–77` | Thông tin bonus trên profile/preview gồm `h_i`, `c_i`, meanRate, expected và multiplier; weight cuối rõ nghĩa; không thêm mode hay state nợ. |
| `apps/server/src/services/room/playerSelection.ts:104–157,170–198,229–289` | Cửa sổ W trong query limit; đọc batch `User.createdAt`; lọc `matchTime > createdAt` cho h/c; hai bước eligibility/meanRate/bonus; dùng chung cho preview và quay thật. |
| `apps/server/src/repositories/UserRepository.ts`, `apps/server/src/store/mongoStore.ts` | Thêm hàm đọc batch `_id` + `createdAt` theo danh sách userId cho selection; không sửa schema User, không trả thêm dữ liệu qua API profile/auth. |
| `apps/server/src/services/roomService.ts` | Chỉ cập nhật log selection nếu cần phân biệt trọng số gốc/bonus; không đổi vòng đời hoặc persistence. |
| `apps/web/src/components/lobby/LobbyPlayersPanel.tsx:45–79,305–328` | Chip dùng hệ số cuối, tooltip giải thích bonus và lịch sử thiếu/mơ hồ. |
| `apps/web/src/components/lobby/LobbyConfigPanel.tsx` | Mô tả read-only về W/trần, không sửa các control N/policy hiện có. |
| `apps/server/test/weightedPlayerSelection.test.cjs`, `lossStreakAndRandomFormat.test.cjs` | Test bonus và bảo vệ semantics của N/REST/guarantee/UNIFORM. |
| `tmp/compare-history-selection-20261217.mjs` | Đối chiếu phương án 1 với code đã build sau triển khai; báo cáo mới có timestamp. |

Không cần đổi `User.model.ts` (đã có `createdAt`), `Room.model.ts`, DTO patch của host hoặc SpinConfig admin để lưu nợ/W ở bản đầu dùng hằng số. `RoomRepository` giữ nguyên query/projection/index hiện có, chỉ caller yêu cầu limit lớn hơn; `UserRepository` chỉ thêm đường đọc `createdAt` theo lô; `room/spin.ts` giữ nguyên sampler.

### 14.8 Căn cứ đo và giới hạn

Đã đo 8.640.000 lượt quay trên 144 cấu hình, mỗi cách/cấu hình 1.000 phiên; thêm 1.440.000 lượt để sinh lịch sử cũ giả lập. [Lịch sử rỗng](../tmp/history-selection-cold-2026-12-16T23-36-03-292Z.json), [có 20 trận cũ](../tmp/history-selection-warm-2026-12-16T23-36-19-797Z.json).

Với W = 20 và có lịch sử cũ, phương án 1 giảm SD/gap trong cả 36 cấu hình; giảm chuỗi trượt dài nhất trung bình ở 32/36, không bảo đảm giảm mọi cấu hình. Mức giảm SD phiên mới:

| Phiên | Giảm SD so với hiện tại |
| --- | --- |
| 10 trận | 3,2–7,7% |
| 15 trận | 5,1–14,1% |
| 20 trận | 6,7–19,6% |

Ví dụ 15 người/15 trận, 3 người nghỉ 5 trận giữa phiên, có lịch sử cũ, W = 20: gap trung bình 5,445 → 4,976; chuỗi trượt dài nhất trung bình 4,158 → 4,104; vào Top ngay khi quay lại 90,07% → 94,93%.

Đây là lịch sử giả lập, N gốc = 5, không có sure-pick/guarantee/REST/danh tính legacy; không phải số đo từ PROD. Các mô phỏng trên chỉ dùng công thức khi mọi người có đủ W trận quan sát (`h = W`), **chưa mô hình hoá lọc `matchTime > createdAt`, tài khoản mới `h < W/h = 0` hay tài liệu thiếu ngày tạo**; vì vậy chúng là mốc tham khảo cho tài khoản cũ đủ lịch sử, không phải bằng chứng cho hành vi người mới sau điều chỉnh này. Cần mô phỏng lại các trường hợp đó sau khi triển khai engine/helper. Không biến mức giảm tham khảo thành assertion cho mọi cấu hình, không cam kết gap ≤1 hay thời gian chờ hữu hạn.

### 14.9 Kiểm thử và nghiệm thu

**Công thức và dữ liệu:**

- `meanRate`, `expected` và `shortfall` phân số; c thấp hơn/bằng/cao hơn kỳ vọng; chạm trần và vượt trần; finalWeight luôn trong [baseWeight, 2 × baseWeight].
- Không làm tròn shortfall hoặc multiplier trước sampling; dãy admin và resolvePlayerSelectionWeight vẫn tái tạo trọng số gốc như cũ.
- Cùng một phòng không đếm hai lần, nhiều identity keys không nhân số lượt, đổi tên vẫn map userId; trùng tên/không có key giữ bonus trung lập và không làm lệch mean. Kiểm tra trường hợp không có key nhưng ambiguousIdentity = false, mean/count null khác với giá trị 0 hợp lệ.
- W/N khác nhau; có ít hơn W phòng; hàng trăm trận cũ chỉ lấy đúng cửa sổ; phòng hiện tại không tự đếm; khi trận cũ ra khỏi W bonus tự đổi.
- Ngày trận dùng `matchSummary.finishedAt`, fallback `createdAt` khi thiếu; chỉ tính khi `matchTime > account.createdAt`; kiểm tra biên bằng/trước/sau ngày tạo. Phòng cũ bị loại khỏi h/c của tài khoản mới nhưng vẫn nằm trong W chung, không đọc bù phòng cũ hơn.
- `h = W` tái tạo công thức ban đầu trên cùng mean; `h < W` dùng `expected = meanRate*h`, không nhân lên W; `h = 0` có `expected = 0`, `shortfall = 0`, multiplier = 1 dù `c = 0`; tài khoản mới trượt `h` trận chỉ nhận bonus theo `h`.
- Tài khoản không có key đáng tin, không có `createdAt` hợp lệ hoặc người thủ công giữ multiplier = 1, không vào mean và không làm lệch `meanRate`; pool không có người quan sát hợp lệ có `meanRate = null`, không NaN/chia cho 0.
- Đọc `createdAt` theo lô một lần cho tất cả userId; thiếu User/ID không hợp lệ được xử lý trung lập, lỗi truy vấn không âm thầm fallback; không query per-player.
- Mean chỉ từ E đáng tin: host thêm/loại candidate, nghỉ bắt buộc, sure-pick/guarantee, E trống ở preview; không NaN hoặc chia cho 0.
- Người vắng rồi quay lại tính bonus từ số Top thật, không tăng một bộ đếm trượt/nợ nào; reset/restart không cần phục hồi state mới.

**Regression và hiệu năng:**

- Query max(N, W, loss lookback) cho weighted, giữ query semantics UNIFORM; không N+1, không quét toàn bộ lịch sử.
- N/N, chuỗi thua và guarantee vẫn dùng cửa sổ riêng, không bị W mở rộng; nghỉ vẫn thắng sure-pick.
- Top đủ slot/không trùng/thuộc E; nhóm ưu tiên vượt slot vẫn xáo đều; Traditional/V2 không bốc Top lần hai.
- Lỗi history giữ WAITING, double-start vẫn bị chặn; shortcut chắc chắn đủ Top vẫn đúng.
- Preview và start dùng cùng công thức; client không patch được hệ số; test legacy vốn kiểm tra trọng số gốc sẽ kiểm tra baseWeight hoặc helper gốc, đồng thời có assertion riêng cho weight cuối thay vì che thay đổi hành vi.

**Mô phỏng và QA khi triển khai:**

- Chạy lại 12/15/20 người, 10/15/20 trận, có/không lịch sử cũ, vắng đầu/giữa/rải rác, W được duyệt; so fixture phương án 1 với đường production selection đã build.
- Bổ sung nhóm tài khoản mới tạo trước/sau các mốc trận: `h = 0`, `h` nhỏ hơn nhiều W, tài khoản cũ có đủ W, nhiều tài khoản mới đang chơi; báo cáo riêng lượt của người mới và ảnh hưởng lên người cũ để xác nhận không tự thưởng ×2 cho người chưa có cơ hội.
- Bổ sung N/dãy admin khác mặc định, REST/guarantee/sure-pick và danh tính mơ hồ; báo cáo session counts, end-window counts, gap/P95, chuỗi chờ và tỷ lệ quay lại.
- Full test, build shared/server/web và lint, không chỉ test mới.
- Dev server + browser thật: lobby desktop/mobile, host/non-host, thay pool, mode UNIFORM, tooltip, nghỉ/guarantee và cả hai kiểu quay; kiểm tra console và regression các flow cũ.
- Không cần thao tác ghi DB để backfill. QA có tạo phòng/trận hoặc sửa cấu hình phải dùng môi trường riêng/được cho phép; không tự ghi PROD hoặc Atlas chung.

### 14.10 Thứ tự triển khai sau khi duyệt

1. **Duyệt W:** đề xuất 20, độc lập N; hệ số 20%/trần ×2, không lưu nợ và mốc `matchTime > account.createdAt` giữ theo yêu cầu. Không thêm control mới khi chưa có yêu cầu.
2. **Engine + shared:** hằng số, fields profile, helper pure và tests; đọc history một lần, đọc `User.createdAt` theo lô, lọc h/c theo ngày tạo, tính meanRate/expected/bonus, giữ base weights/identity/REST.
3. **Tích hợp + UI:** preview/quay cùng builder, cập nhật tooltip và mô tả read-only; không nối thêm đường ghi persistence hoặc đổi lifecycle.
4. **Nghiệm thu:** full regression, mô phỏng dữ liệu cũ và attendance, browser thật, review diff. Tạo nhánh `feat/history-window-bonus` khi được yêu cầu triển khai; chỉ commit/push/deploy khi user yêu cầu riêng.

Không migration/backfill, không xóa/reset lịch sử và không thay toàn bộ N/dãy admin. Sau build/deploy + restart server, weighted spin đọc lịch sử cũ và nhận bonus ngay; không cần đợi tích lũy nợ qua vài trận. Ưu tiên restart lúc không có phòng đang chơi vì giới hạn phòng RAM hiện tại.
