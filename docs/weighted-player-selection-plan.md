# Kế hoạch giảm xác suất chọn ngưới đã tham gia nhiều trận gần đây

- Ngày lập: 2026-10-26
- Cập nhật: bổ sung Traditional/Spin V2, feint, admin config và quy tắc nghỉ N/N; 2026-11-17 dãy trọng số thành cấu hình admin chỉnh được + toggle "chắc chắn vào khi 0/N" (xem `selection-weight-config-plan.md`)
- Trạng thái: **Đã triển khai code trên `feat/weighted-player-selection`; chưa commit**
- Phạm vi: chọn Top N ngưới vào trận/vòng Draft ở Lobby cho cả quay Truyền thống và Spin V2; sửa decoy/feint của Spin V2
- Mục tiêu: ngưới đã vào Top nhiều trong các trận gần nhất có trọng số thấp hơn ở lần quay tiếp theo; admin có thể cấu hình cửa sổ lịch sử và chính sách nghỉ khi đủ N/N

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
