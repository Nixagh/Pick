# Ngẫu nhiên ra "Đội" cho đội trưởng pick + hiện % trong lobby

Ngày: 2026-12-11. Nhánh: `feat/random-squad-captain-draft`.

## Bối cảnh

Host chọn thể thức chia đội = **Ngẫu nhiên** thì server quay 1 trong 3 thể thức theo
`randomFormatWeights` (admin đặt ở tab *Spin Method V2*, mặc định 20/30/50, tổng = 100).
Phần **tỉ lệ đã có admin từ trước**, không hardcode.

Hardcode thật nằm ở chỗ khác: `applyTeamFormatConstraints` khóa
`teamAssignmentMode = 'AUTO_TIER'` ngay khi host chọn Ngẫu nhiên, và giá trị đó bị
**thừa kế** lúc chốt thể thức (`roomService.completeSpin` → `pickWeightedTeamFormat` →
`applyTeamFormatConstraints({...config, teamFormat: resolved})` → `applyResolvedFormatLocks`).
Hệ quả:

| Cách vào phòng | Đơn 8×1 | Đôi 4×2 | Đội 2×4 |
|---|---|---|---|
| Chọn thẳng "Đội" | — | — | đội trưởng draft |
| Ngẫu nhiên ra "Đội" (hiện tại) | auto chia bậc | auto chia bậc | **auto chia bậc** |

Chỉ có `clanPickMode` là được suy lại (ra Đội ⇒ `CAPTAIN_PICK`), nên Summary đang ghi
"đội trưởng chọn Tộc/Hệ" trong khi danh sách đội vẫn tự chia — người dùng đọc thành mâu thuẫn.

## Quyết định đã chốt với user

1. **Không đổi mặc định của Đôi và Đơn**: vẫn chia theo bậc. Chỉ "Đội" có khả năng draft.
2. **Admin bật/tắt được**: thêm công tắc toàn cục cho trường hợp Ngẫu nhiên ra "Đội".
   Mặc định **BẬT** (`RANDOM_SQUAD_CAPTAIN_DRAFT_DEFAULT = true`) — user chốt 2026-12-11:
   ra "Đội" thì đội trưởng pick, tắt mới về chia theo bậc. Cờ chỉ có nghĩa với "Đội";
   "Đơn" và "Đôi" luôn chia theo bậc.
3. **Lobby hiện % thể thức** ngay cạnh lựa chọn Ngẫu nhiên để thấy số do admin đặt.

## Thiết kế

### Trường mới

- `RoomConfig.randomSquadCaptainDraft?: boolean` — snapshot theo phòng lúc tạo, giống
  `randomFormatWeights`.
- `SpinConfig.randomSquadCaptainDraft` — mặc định admin, `RANDOM_SQUAD_CAPTAIN_DRAFT_DEFAULT = true`
  đặt ở `@banpick/shared` để admin UI và engine không lệch nhau. Bản ghi DB cũ chưa có field thì
  hydrate theo mặc định bật (`!== false`), chỉ tắt khi admin lưu rõ `false`.

Phải khai báo thêm trong `Room.model.ts` (`IRoom.config` + `ConfigSchema`) vì Mongoose subdocument
strict sẽ âm thầm bỏ field nếu không có trong schema, và phòng lưu/xoay lại sẽ mất cờ.

### Điểm chốt thể thức

`applyResolvedFormatLocks` (đã chạy đúng lúc sau khi quay, chỉ khi `teamFormat === 'RANDOM'`)
thêm nhánh:

- `resolvedTeamFormat === 'SQUAD'` && flag bật ⇒ `teamAssignmentMode = 'CAPTAIN_DRAFT'`.
- Cờ tắt ⇒ giữ `AUTO_TIER` như hiện tại.
- Không phải SQUAD ⇒ không đổi.

`captainSelectionMethod` vẫn là `RANDOM` nên 2 đội trưởng bốc từ Top 8 qua quay số,
`numCaptains = 2` nên minigame và `clanPickMode = CAPTAIN_PICK` tự hoạt động như phòng "Đội" thường.

### Bảo đảm `draftPattern` khớp

`resolveNextTurn` lấy `% numCaptains` nên dãy không vỡ chỉ số, **nhưng** tổng dãy phải đúng
số lượt pick của thể thức (`numCaptains × (teamSize − 1)` = 6 với 2×4). Lobby ẩn hẳn khối
draft khi chọn Ngẫu nhiên nên dãy có thể còn sót của cấu hình 3–4 đội cũ, và
`finishDraft` không tự bù (`autoFillRemainingTeams` chỉ chạy khi một đội chạm `targetSizes`),
tức dãy ngắn hơn sẽ kết thúc draft sớm và bỏ người chưa vào đội.
Vì vậy khi bật draft: nếu `sum(draftPattern) !== 6` thì thay bằng `SQUAD_DRAFT_PATTERN`
(`[1, 2, 1, 1, 1]`, cũng chính là dãy mặc định trong `DEFAULT_ROOM_CONFIG`); khớp rồi thì giữ
nguyên lựa chọn của host.

### Chuỗi config

Giống hệt `randomFormatWeights`: `SpinConfig.model` → `spinConfigService`
(DEFAULTS/clone/hydrate/update allowlist) → `resolveSelectionSettings` → `cloneConfig` phòng.
Không thêm endpoint. Không đụng `roomPreset` (preset không mang cờ này trong đợt này).

### UI

- **Admin** (`AdminSpinTab`, khối "Tỉ lệ xuất hiện thể thức…"): `SelectionToggle`
  "Ngẫu nhiên ra \"Đội\" ⇒ đội trưởng pick", hint nói rõ phòng tạo sau mới nhận, trận đang chạy giữ snapshot.
- **Lobby** (`LobbyConfigPanel`, thẻ Ngẫu nhiên): dòng `%` đọc từ `config.randomFormatWeights`,
  thêm ghi chú "ra Đội ⇒ đội trưởng pick / chia theo bậc" theo đúng cờ để host không bất ngờ ở bước quay.

## Kiểm thử

All trong `apps/server/test/lossStreakAndRandomFormat.test.cjs` (4 case mới; gộp cả đợt
nhãn Đối đầu thì master chạy 498/498):

- `applyResolvedFormatLocks`: SQUAD + bật ⇒ `CAPTAIN_DRAFT` kèm `clanPickMode = CAPTAIN_PICK`;
  SQUAD + tắt ⇒ vẫn `AUTO_TIER`; SOLO/DUO + bật ⇒ vẫn `AUTO_TIER`.
- `draftPattern`: dãy lệch tổng (`[1,1,1]`) ⇒ về `[1,2,1,1,1]`; dãy đã đủ 6 lượt (`[2,2,2]`) ⇒ giữ nguyên.
- `resolveSelectionSettings`: phòng không set ⇒ kế thừa admin; phòng set `false` ⇒ thắng admin `true`.
- `spinConfigService.update`: mặc định `true`, ghi `false` đè được `true` và ngược lại,
  `buildInitialConfig()` snapshot theo đúng cờ, và `restore()` của suite phải trả cờ về giá trị cũ.

## Không làm

- Không đổi % mặc định 20/30/50, không đổi luồng Đơn/Đôi.
- Không cho host sửa cờ này trong lobby (chỉ admin).
- Không đưa cờ vào preset phòng.
