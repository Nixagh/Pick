# Kế hoạch thể thức, thống kê, kèo và bảng chia chi phí

Đã chốt toàn bộ nghiệp vụ ngày 2026-12-09; chưa triển khai code.
Quyết định: Skip, cách xét nghỉ thua liên tục + UNIFORM phương án A, đối đầu đầy đủ, hạng thắng bet 1/1/3 và 1-2-3, `MERGE_SPLIT`, bộ % mặc định theo thể thức, tổng chặn = 100, payment link công khai.

## 1. Phạm vi

1. RANDOM khóa quyền chọn Tộc/Hệ theo kết quả: ra Đơn/Đôi ⇒ Host quay/chốt (luồng hiện tại), ra Đội ⇒ đội trưởng chọn.
2. Tab Đối đầu liệt kê **toàn bộ** người chơi, gồm cả người chưa từng gặp.
3. W-L-D ⇒ W-L-S: bỏ ô Draw, thêm Skip = số lượt không chơi.
4. Config mới: chắc chắn nghỉ khi thua liên tục, mặc định 3.
5. Config tỉ lệ xuất hiện thể thức khi chọn Ngẫu nhiên, mặc định 20-30-50 (Đơn-Đôi-Đội).
6. Tab config bet theo từng thể thức: hệ số chấp điểm + chọn hạng nào là thắng/thua bet.
7. Modal riêng xem toàn bộ phong độ (bỏ giới hạn 10 trận), vẫn giữ khối xem nhanh 10 trận.
8. Tab config payment theo thể thức: % từng hạng, % phần bet thua, cách tính; tab toàn cục chọn trận → tự nạp mẫu → bản tính **chỉ xem, có chia sẻ** → hiện công thức chi tiết.

## 2. Hiện trạng đã đối chiếu

- `packages/shared/src/types.ts`: SOLO 8×1, DUO 4×2, SQUAD 2×4; `RoomConfig.teamFormat`/`resolvedTeamFormat`; `clanPickMode: HOST_REROLL | CAPTAIN_PICK` (mặc định `HOST_REROLL`).
- `apps/server/src/services/roomService.ts`: RANDOM đang `shuffle(['SOLO','DUO','SQUAD'])[0]` (xác suất đều) ngay sau khi chọn đủ 8 người; `rollClanRound` yêu cầu host + `clanPickMode === 'CAPTAIN_PICK'`; `pickClan` yêu cầu đúng lượt đội trưởng.
- `apps/server/src/services/room/config.ts`: `applyTeamFormatConstraints` chuẩn hóa theo thể thức, `numCaptains !== 2` ⇒ tắt minigame/đặt `FIRST_PICK`.
- `apps/server/src/services/room/playerSelection.ts`: `recentCount` = số phòng đã vào Top trong cửa sổ; `restRequired` theo `isFullWindowRestRequired`; priority = guaranteed ∪ sure-pick; UNIFORM bỏ qua lịch sử.
- `apps/server/src/services/spinConfigService.ts` + `SpinConfig.model.ts`: config admin toàn cục, hydrate/persist, snapshot vào `RoomConfig` khi tạo phòng.
- `apps/server/src/services/leaderboard/placements.ts`: `buildAccountProfileStats` cắt `form` 10 trận, đếm win/loss/draw; `buildRivals(rooms, accounts, userId, limit = 6)` và `slice(0, min(20, limit))`; thắng/thua đối đầu lấy `me.result` của series (không so hạng từng cặp).
- `apps/server/src/routes/accountRoutes.ts`: `buildAccountStatsView` gọi `buildRivals(..., 6)`.
- `packages/shared/src/betSettlement.ts`: chấp = 0,5 × (MMR cao nhất − MMR đội); điểm kèo = điểm thật + chấp; **điểm kèo thấp nhất thắng**; nhiều đội đồng điểm thấp nhất ⇒ `winningTeamId = null`, `isDraw = true`.
- `packages/shared/src/betEligibility.ts`: chỉ người không ở trong đội/captain/bể chọn mới được bet.
- `BetEntry`: `{ playerId, userId, displayName, teamId, timestamp }` — không có số tiền cược.
- `apps/web/src/components/AccountStatsModal.tsx`: tab Tổng quan / Đối đầu; `ProfilePlacementStats` hiển thị form 10 trận.

## 3. Nghiệp vụ đã chốt

### 3.1 Skip (đã chốt)

- Một "trận" thống kê = một **series đã chốt kết quả** (phòng FINISHED có `matchSummary.ranking` finalized), không tính từng ván nhỏ.
- `S = tổng trận trong phạm vi − số series người đó thực sự tham gia`.
- Bỏ ô Draw khỏi bảng W-L-S nhưng **giữ nguyên dữ liệu hòa** trong nguồn; không suy diễn dữ liệu thiếu thành thắng/thua/nghỉ.
- Hệ quả cần nêu rõ trong UI: khi có trận hòa thì `W + L + S < tổng`. Đề xuất chú thích nhỏ "Hòa: n" ở tooltip/modal, không thêm ô riêng.
- Phạm vi "tổng": để mặc định là **mọi series đã chốt toàn hệ thống từ ngày tạo tài khoản**; hiển thị rõ dòng phạm vi. (Chỉ còn xác nhận nếu bạn muốn giới hạn hẹp hơn.)
- Skip **không** áp dụng cho thống kê bet hay đối đầu: không bet ≠ không chơi; chưa gặp ≠ bỏ trận.
- Hệ quả code: mỗi khối dùng mẫu số từ đúng nguồn sinh ra W/L của mình — bảng xếp hạng đếm theo `collectSeriesRecords` (`countFinalizedSeries`), khối hồ sơ/counta đối đầu đếm theo `buildPlacementMap` (`countPlacementSeries`). Hai nguồn trùng nhau với phòng có đủ 3 đợt LOCKED, nhưng phòng cũ thiếu `matches` thì không bị trừ thiếu mẫu số.

### 3.2 Chắc chắn nghỉ vì thua liên tục (đã chốt, đổi cách xét)

- Xét theo **tổng N series đã chốt gần nhất** (toàn hệ thống), không chỉ đếm các trận người đó tham gia.
- Điều kiện nghỉ: người đó **tham gia đủ N series gần nhất và thua cả N**. Chỉ cần vắng mặt một series trong cửa sổ N ⇒ **được tính là nghỉ ⇒ chuỗi đứt**.
- Nhờ vậy không còn rủi ro "nghỉ vĩnh viễn" và **không cần** cơ chế ghi nhận lượt nghỉ đã thực hiện.
- Mặc định **N = 3**, admin chỉnh được, có toggle bật/tắt.
- "Cao nhất" = ưu tiên cứng: người thuộc diện nghỉ **không được chọn ở màn cấu hình phòng lẫn lúc quay**, thắng sure-pick và bảo đảm 0/N.
- Hòa không phải thua ⇒ hòa cũng cắt chuỗi.
- Dùng kết quả thi đấu (WIN/LOSS/DRAW), không dùng thắng/thua kèo.
- Nghỉ vì đủ cửa sổ trọng số và nghỉ vì thua liên tục xảy ra đồng thời ⇒ chỉ tốn **một** lượt nghỉ.
- Không nới luật khi thiếu người: nếu số người đủ điều kiện < 8 thì báo lỗi nêu rõ ai nghỉ và lý do.
  - Hệ quả code: bắt buộc đủ **Top N** chỉ áp dụng cho phòng có `teamFormat` (Đơn/Đôi/Đội/Ngẫu nhiên); phòng classic không có field này giữ nguyên ngưỡng `numCaptains` cũ để không đổi hành vi đã chạy.
- Cửa sổ đọc lịch sử: `max(selectionHistoryWindow, N)`; số phòng chưa đủ N ⇒ chưa đủ bằng chứng ⇒ không cấm.
- Lobby/cấu hình phòng hiển thị badge "nghỉ · thua N/N" cạnh "0/N · chắc chắn vào".
- UNIFORM: **đã chốt phương án A** — UNIFORM chỉ bỏ **trọng số**, không bỏ điều kiện đủ tư cách. Cả hai luật nghỉ (đủ cửa sổ N/N và thua liên tục) đều áp dụng khi host chọn quay đồng đều; **thua liên tục là ưu tiên cao nhất**, thắng sure-pick và bảo đảm 0/N.
- Hệ quả code: nhánh `if (mode === 'UNIFORM') return ...` tại `apps/server/src/services/room/playerSelection.ts:153` phải tách thành "bỏ trọng số" thay vì "bỏ toàn bộ lịch sử", nếu không luật nghỉ sẽ vô hiệu ở UNIFORM.
- Hệ quả code đã làm: `recentCount` chỉ đếm trong **cửa sổ trọng số**, còn chuỗi thua đọc tới `max(N, cửa sổ)` phòng; hai con số này tách nhau để tăng N không làm lệch thang trọng số. Bảo đảm 0/N vẫn **tắt** ở UNIFORM vì nó gắn với thang trọng số, chỉ luật nghỉ là vượt lên trên.

#### 3.2.1 UNIFORM liên quan gì tới chắc chắn nghỉ

`playerSelectionMode` trong `RoomConfig` có hai giá trị (`packages/shared/src/types.ts:39`):

- `RECENT_WINDOW` (mặc định hiện tại): cân nhắc lịch sử — trọng số giảm theo số lần vào Top, có "chắc chắn nghỉ khi đủ N/N" và "0/N chắc chắn vào".
- `UNIFORM`: `selectTopPlayersWithHistory` (`apps/server/src/services/room/playerSelection.ts:153`) return sớm, **không đọc lịch sử**, mọi ứng viên có trọng số bằng nhau, đồng thời **bỏ luôn** cả nghỉ cửa sổ lẫn sure-pick.

Vì code đang bỏ hết logic lịch sử trong nhánh UNIFORM, cần quyết định: chắc chắn nghỉ vì thua liên tục có phải là **điều kiện đủ tư cách** (áp dụng cả UNIFORM) hay chỉ là **một phần của cách quay theo lịch sử** (UNIFORM miễn nhiễm hoàn toàn).

- Phương án A (đề xuất): UNIFORM chỉ bỏ **trọng số**, vẫn giữ **nghỉ**. Nghĩa: "quay đồng đều giữa những người đang được phép quay", người thua 3 trận liên tiếp vẫn bị loại khỏi pool. Nhất quán với quyết định "cao nhất = không bị chọn lúc cấu hình phòng hay spin".
- Phương án B: UNIFORM là chế độ "tay đôi tuyệt đối", mọi luật lịch sử tắt, người thua liên tục vẫn có thể trúng quay. Đơn giản hơn, giữ đúng tinh thần đồng đều, nhưng làm mất tác dụng của luật nghỉ.

Đã chốt **phương án A**, kèm hệ quả: nghỉ vì đủ cửa sổ N/N và nghỉ vì thua liên tục **cùng áp dụng** trong UNIFORM để hai luật không hành xử khác nhau; trong đó thua liên tục là ưu tiên cao nhất.

### 3.3 Kèo và payment tách thành hai lớp (đã chốt)

- **Kèo**: hệ số chấp điểm + hạng nào được tính thắng/thua bet, cấu hình theo từng thể thức.
- **Payment**: % chi phí theo **từng hạng**, phần bet thua tính riêng.
- Luật được **snapshot khi trận kết thúc**; trận cũ luôn hiện đúng luật đã snapshot dù admin đổi config.
- Không thêm ví tiền/nạp/rút/giao dịch thật; bet không có stake nên tab payment lấy **tổng tiền nhập tay**.

## 4. Thiết kế chi tiết

### A. RANDOM và Tộc/Hệ

- RANDOM ra SOLO/DUO ⇒ ép `HOST_REROLL`; ra SQUAD ⇒ ép `CAPTAIN_PICK`.
- `applyTeamFormatConstraints` sau resolve phải set `clanPickMode` theo thể thức đã chốt.
- Không có điểm nghẽn số đội: `clanPickMode` không bị ràng buộc `numCaptains`; `HOST_REROLL` (Host quay 3 đợt × 3 Tộc/Hệ) chạy độc lập với số captain, còn `CAPTAIN_PICK` chỉ được dùng khi ra SQUAD = 2 đội — đúng luồng đã QA. Luật hiện tại vẫn tắt minigame khi `numCaptains !== 2`, giữ nguyên.
- Server chặn lại mọi attempt đổi `clanPickMode` sau khi RANDOM đã resolve (socket/config/preset).
  - Hệ quả code đã làm: khóa nằm ở 3 tầng — DTO `RoomConfigPatchSchema` là `.strict()` nên host không tiêm được field admin; `applyResolvedFormatLocks()` ép lại mapping sau mỗi `updateConfig`/`applyPreset`; `assertHostClanFlow()` chặn cả luồng socket `rollClanRound`/`finishClanReroll`, nên client cố tình vẫn không mở được luồng đội trưởng cho phòng ra Đơn/Đôi (và ngược lại).
- UI Summary hiển thị nhãn: "Thể thức Ngẫu nhiên ra Đơn/Đôi ⇒ Host chọn Tộc/Hệ" hoặc "ra Đội ⇒ đội trưởng chọn".
- Điều kiện hiện hữu giữ nguyên: cần đã chốt kèo, sau khi trận kết thúc, 3 đợt, không trùng clan trong đợt.

### B. Tỉ lệ xuất hiện thể thức khi chọn Ngẫu nhiên

- Admin: ba giá trị % cho SOLO/DUO/SQUAD, mặc định **20 / 30 / 50**; mỗi giá trị 0..100, tổng phải bằng 100 (báo lỗi rõ, không tự normalize).
- 0% = không xuất hiện; cả ba đều 0 ⇒ không cho lưu.
- Snapshot bộ % vào phòng khi tạo; `startSpin` lấy mẫu **một lần** có trọng số sau khi đã chọn đủ 8 người; lưu `% đã dùng` + `resolvedTeamFormat` vào lịch sử để giải thích kết quả.
- Test deterministic: seed RNG, kiểm tra ngưỡng lấy mẫu theo trọng số, không dùng test thống kê dễ đỏ.

### C. Đối đầu liệt kê toàn bộ

- Bỏ trần 6/20; `buildRivals` nhận `limit` lớn hoặc tách hàm liệt kê đầy đủ + phân trang server-side.
- Gồm **cả tài khoản chưa từng gặp**: `matches = 0`, nhãn "Chưa gặp"; vẫn hiện tên/avatar để dễ nhận.
- Sắp xếp mặc định theo số lần gặp giảm dần rồi đến tên (localeCompare `vi`); hỗ trợ tìm theo tên.
- Giữ ngữ nghĩa đã chốt: thắng/thua theo **kết quả đội của cả series**; mỗi dòng hiện `against`, `together`, W-L, hạng trung bình.
- Vì hòa vẫn tồn tại, dòng đối đầu cần hiển thị đủ `wins/losses/draws` dù bảng tổng ẩn ô Draw; đây là hai ngữ nghĩa khác nhau.
- Hiệu năng: tách endpoint riêng, không gom vào payload hồ sơ ban đầu; cache theo `userId` + page.

### D. W-L-S và modal phong độ

- `buildAccountProfileStats`: thêm `played` (số series thực tham gia), `skipped = total − played`; giữ `draws` trong dữ liệu, ẩn khỏi bảng chính.
- everywhere đang render W-L-D (account modal, recap, lịch sử, leaderboard nếu có) phải đổi sang W-L-S nhất quán — kiểm kê trước khi sửa.
- Modal "Xem toàn bộ phong độ": mở modal riêng, phân trang, cột ngày/mã phòng/thể thức thực tế/hạng/kết quả + liên kết mở chi tiết trận; lọc theo khoảng thời gian, thể thức, kết quả.
- Khối xem nhanh vẫn 10 trận; lịch sử đầy đủ chỉ tải khi mở modal.

### E. Tab config bet theo thể thức

- Ba tab con Đơn (8 hạng) / Đôi (4 hạng) / Đội (2 hạng) — số hàng đúng theo số đội của thể thức (8, 4, 2 với 8 người chơi).
- Field mỗi thể thức:
  - `betEnabled`.
  - `handicapFactor` — hệ số chấp điểm, mặc định **0,5** (chấp = factor × (MMR cao nhất − MMR đội)). Đặt **0** là tắt chấp điểm: vì series và kèo đều xếp theo điểm từ thấp lên cao, `betPoints = finalPoints` nên hạng kèo trùng hạng thật và "hạng 1 thắng kèo" chính là đội thắng series. Tab admin có nút **Không chấp điểm** set 0 cho cả ba thể thức cùng lúc; `normalizeBetRules` giữ nguyên 0 (`?? fallback`, không qua falsy) và chú thích hiển thị "Không chấp điểm" thay vì "Chấp 0 × chênh MMR".
  - `betWinRanks: number[]` — **danh sách hạng được tính thắng bet**, tích chọn trên bảng hạng đã sắp xếp. Mặc định đã chốt: **SQUAD `[1]`, DUO `[1]`, SOLO `[1,2,3]`** (Đơn cho top 3 thắng); admin tích chọn tự do theo bảng 8/4/2 dòng.
  - Hạng tính bằng **competition rank** trên điểm kèo (1,2,2,4) để đồng điểm nhận cùng hạng và cùng kết luận.
  - `betTiePolicy` — config riêng cho trường hợp nhiều đội **bằng điểm kèo**, các lựa chọn:
    - `MERGE_SPLIT` (mặc định đã chốt): các đội đồng điểm nhận cùng một nhóm hạng, **cộng phần % của các hạng đó lại rồi chia đều** cho từng đội; kết luận thắng/thua bet lấy theo nhóm hạng (đã có hạng thắng trong nhóm ⇒ cả nhóm thắng nếu % gộp > 0).
    - `STRICT_ORDER`: tách hạng bằng tie-break cố định (MMR, rồi tên) để mỗi đội một hạng riêng.
    - `VOID_GROUP`: coi nhóm đồng điểm là hòa kèo, hoàn phần bet/chi phí của nhóm.
  - Hệ quả cần lưu khi làm: hiện `calculateBetSettlement` trả `winningTeamId = null` khi nhiều đội cùng điểm kèo thấp nhất (coi là hòa kèo). Đổi sang `MERGE_SPLIT` nghĩa là **nhóm đồng hạng nhất cùng thắng bet**. Đây là thay đổi hành vi thật, nên chỉ áp cho trận có snapshot; trận cũ giữ nguyên kết quả đã lưu.
  - Đơn vị bet vẫn là **đội** (`BetEntry.teamId`), không phải thứ hạng cá nhân.
- Kết luận bet của một đội = `rank ∈ betWinRanks` ? thắng : thua. Thay dần cách đọc `winningTeamId` duy nhất trong settlement, nhưng **một hàm duy nhất** cho lịch sử/thống kê/thưởng token/payment.
- Snapshot luật (đã chốt): đóng băng bản đang dùng khi bắt đầu nhận kèo, ghi chính thức vào trận khi trận kết thúc; trận cũ thiếu snapshot ⇒ chạy lại bằng **luật cũ** (`LEGACY_BET_RULES`: chấp 0,5, hạng 1 thắng, đồng điểm hòa kèo) chứ không dùng cấu hình admin hiện tại, vì `badgeService.recalculateAll('ADD_ONLY')` tính lại mọi trận mỗi lần chốt series — dùng luật hiện tại sẽ đổi kết quả kèo và huy hiệu của trận đã công bố. UI ghi chú rõ "trận này dùng luật kèo cũ".
- UI bet hiện: bảng từng đội kèm điểm thật, chấp, điểm kèo, hạng, thắng/thua bet, và dòng tóm tắt "chấp = 0,5 × chênh MMR cao nhất; hạng được chọn thắng: 1–K".

### F. Payment: % theo hạng và bản tính chia sẻ

Admin, ba mẫu theo thể thức:
- Bảng hạng (8 / 4 / 2 dòng) với input `%` cho từng hạng — dùng chính danh sách hạng đã tích chọn bên bet để xác định hạng nào là hạng thua.
- **Bộ % mặc định đã chốt (2026-12-09)**, tổng luôn = 100:
  - **Đội** (2 đội × 4): `[100]` cho đội thua, tức hạng 1 = 0%, hạng 2 = 100% ⇒ mỗi thành viên đội thua chịu **25%**.
  - **Đôi** (4 đội × 2): hạng 1-2-3-4 = **0 / 10 / 30 / 60** ⇒ mỗi thành viên chịu **0 / 5 / 15 / 30%**.
  - **Đơn** (8 đội × 1): hạng 1-8 = **0 / 0 / 0 / 10 / 15 / 20 / 25 / 30** ⇒ đúng bằng phần của từng người.
  - Tính khớp với hạng thắng bet mặc định `1 / 1 / 1,2,3`: mọi hạng thắng đều mang 0%.
- `rankShares` không âm và **tổng các hạng = 100%**: chặn lưu kèm báo lỗi nếu ≠ 100, không tự normalize. Khi `MERGE_SPLIT` gộp hạng đồng điểm, tổng vẫn 100 vì chỉ gộp phần của các hạng bị hòa.
- Áp cùng luật đồng điểm bên bet (`betTiePolicy`): mặc định `MERGE_SPLIT` — ví dụ hạng 3 và 4 đồng điểm, `%` lần lượt 25% và 15% ⇒ quỹ gộp 40% chia đều, mỗi đội 20%. Công thức luôn hiển thị rõ "hạng 3=4 gộp 25%+15% = 40% : 2 đội".
- `betShare` (hoặc `betMode`) cho phần người bet thua, và `paymentOrder` vì bạn muốn tự do sắp xếp:
  - `BET_FIRST` (mặc định, đúng mô tả của bạn): `R = T − B`; chia `R` theo % từng hạng thua; `B` chia cho người bet thua.
  - `RANK_FIRST`: áp % lên `T` trước, rồi trừ phần bet.
  - `SEPARATE`: `T` chỉ cho đội thua, bet tính ngoài `T`.
- Chia nội bộ một hạng: mặc định chia đều cho thành viên; ghi nhận nếu muốn theo tỷ lệ đóng góp.

Tab toàn cục (mọi người, read-only + chia sẻ):
1. Chọn trận đã chốt (danh sách global hoặc mở từ lịch sử trận).
2. Nhận diện thể thức thực tế của trận → nạp **mẫu đã snapshot của trận đó**.
3. Tự điền: đội, thành viên, điểm, hạng, điểm kèo, danh sách bet và thắng/thua bet, `%` và `factor`.
4. Người dùng nhập tổng chi phí `T` và mức bet đầu người (nếu có) — **chỉ tính cục bộ**, không ghi vào trận hay mẫu admin.
5. Kết quả: số tiền từng nhóm, từng đội, từng người, kèm **toàn bộ bước tính** có số đã thay thế, ví dụ:
   - `B = 4 người bet thua × 50.000 = 200.000`
   - `R = 1.000.000 − 200.000 = 800.000`
   - `Hạng 3 (Đội A) = 800.000 × 25% = 200.000 → mỗi thành viên 100.000`
   - `Mỗi người bet thua = 200.000 / 4 = 50.000`
- Số tiền tính bằng đơn vị nhỏ nhất dạng số nguyên; phân bổ số dư làm tròn theo thứ hạng để tổng khớp; hiện rõ khoản chưa phân bổ (nếu có).
- Trường hợp đặc biệt: không có người bet thua (chọn chuyển sang đội thua hay để trống), trận hòa kèo, thiếu dữ liệu bet ⇒ đánh dấu "thiếu", không hiểu thành "không ai cược".
- Chia sẻ (đã chốt: **ai có link đều xem được**): lưu snapshot bản tính (`ownerId`, `roomCode`, đầu vào, `paymentOrder`, `shareCode`) và trang xem **read-only** qua `shareCode`; chủ sheet vẫn sửa/xóa được.
  - `shareCode` sinh ngẫu nhiên đủ dài (≥ 20 ký tự, alphabet an toàn) vì không có lớp đăng nhập; endpoint xem không cần auth nhưng phải **giới hạn tần suất** và không lộ dữ liệu ngoài nội dung sheet.
  - Trang chia sẻ chỉ chứa tên hiển thị, đội, hạng, %, số tiền do người tạo nhập — không token, không email, không ID nội bộ.
  - PROD đang HTTP-only ⇒ link đọc được dạng cleartext trên đường truyền; chủ sheet cần nút **thu hồi/tạo lại link** và tùy chọn hết hạn. Đây là đánh đổi bạn đã chấp nhận, mình ghi lại để sau này siết nếu cần.
  - Không nhồi dữ liệu trận lên URL, chỉ truyền `shareCode`.

## 5. Kiến trúc

- Shared: `TeamFormatBetConfig`, `PaymentPreset`, `betWinRanks`, hàm thuần `resolveBetOutcomes`, `buildPaymentBreakdown`; mở rộng `TeamFormat`/spec giữ nguyên.
- Server: `SpinConfig` (hoặc doc mới `formatRules`) thêm `%` RANDOM + bet/payment theo thể thức; snapshot vào `RoomState`/room doc; REST admin + endpoint đối đầu/phong độ phân trang + payment sheet.
- Web: tab Admin mới (Kèo, Payment), bảng tích chọn hạng, badge nghỉ ở Lobby/config, modal phong độ, tab payment toàn cục.
- Không nhồi hết vào tab Spin; tách config phòng (host) khỏi chính sách hệ thống (admin), chỉ admin đổi luật chung.
- Mọi input qua Zod DTO, chặn NaN/âm/tổng sai; không eval biểu thức do người dùng nhập.
- Preset full-config cần bổ sung field mới để không mất dữ liệu khi lưu/nạp preset.

## 6. Các đợt triển khai

1. ✅ Kiểm kê nơi dùng W-L-D, `winningTeamId`, clan pick theo `numCaptains`; chốt hợp đồng dữ liệu.
2. ✅ RANDOM `%` 20-30-50 + khóa Tộc/Hệ theo thể thức resolve + nghỉ thua liên tục + badge Lobby (shared + server + web + 23 test, 324 pass).
3. ✅ W-L-S (mẫu số = series đã chốt, giữ `draws` trong API), modal phong độ có phân trang + lọc kết quả/thể thức/thời gian/mã phòng, tab Đối đầu liệt kê toàn bộ kèm tìm tên bỏ dấu và lọc đã gặp/chưa gặp (server + web + 12 test, 336 pass).
4. ✅ Bet theo hạng: `betRules` per-format (betEnabled / handicapFactor / betWinRanks / betTiePolicy) trong SpinConfig + snapshot vào `RoomConfig` và `matchSummary.ranking.betRules`, settlement competition-rank với 3 policy hòa điểm, một đường `settlementFromSeries` cho web · lịch sử · thưởng token · huy hiệu, tab admin "Kèo đội" (server + web + 28 test, 364 pass).
5. ✅ Payment preset (`rankShares`, `paymentOrder`), tab toàn cục read-only + chia sẻ, công thức chi tiết (shared + server + web + 28 test, 392 pass).
5b. ✅ Bổ sung "Không chấp điểm": nút set `handicapFactor = 0` cho cả 3 thể thức trong tab Kèo đội, chú thích admin + tooltip trận viết lại là "Không chấp điểm", `describeBetRules` bỏ chữ "handicap" lẫn trong chuỗi tiếng Việt (1 test, 393 pass).
5c. ✅ Dữ liệu QA thật cho Đơn/Đôi/Đội: `apps/server/scripts/seed-qa-formats.cjs` (dry-run mặc định, `--apply` mới ghi, manifest `tmp/seed-qa-formats-<stamp>.json` để dọn bằng `cleanup-test-data.cjs`). 17 tài khoản `qa.fmt*` + 15 trận FINISHED: 6 trận kịch bản (SOLO không chấp điểm có nhóm đồng hạng, DUO chấp 0,5 + STRICT_ORDER + RANK_FIRST trừ ngược bet, SQUAD VOID_GROUP hòa kèo + SEPARATE, RANDOM→SQUAD có Tộc/Hệ, DUO MMR bằng nhau MERGE_SPLIT, trận cũ không snapshot ra `rulesSource = LEGACY`) và 9 trận biến thể PRNG, trong đó một trận tắt kèo và một trận mở kèo nhưng chưa ai đặt. Mọi con số nghiệm thu chạy qua `settlementFromSeries` + `buildPaymentBreakdown` thật, sai là abort trước khi ghi.
5d. ✅ Sửa projection: `findAllFinishedRankings` và `findAllFinishedBadgeActivity` không chọn `hostId` nên `isHost` luôn false — nhãn Host trong modal phong độ và huy hiệu tổ chức im lặng mất (2 test projection + 1 test offline SOLO, 396 pass).
6. ✅ Regression lint/build/test + cập nhật docs — làm ở mọi đợt. Phần "browser QA thật": **[KHÔNG LÀM]** (bác bỏ 2026-12-12, xem mục 10).

Ghi chú đợt 5:
- **Người bet thua là khán giả, không phải thành viên đội.** Engine nhận thêm `bettors[]` (tên + đội đặt kèo) và đếm thua kèo theo `betOutcome` của đội được đặt; trước đó bản nháp tính nhầm thành viên đội thua kèo thành người nộp bet.
- `normalizePaymentRules` **không tự chia lại** cho đủ 100: `%` rác/tổng ≠ 100 thì quay về mặc định của thể thức, đúng nguyên tắc "chặn lưu kèm báo lỗi, không tự normalize" ở mục F.
- Tiền chia bằng số nguyên: phần tử từng đội lấy phần nguyên rồi phát dư theo hạng cao trước nên `teamTotal` luôn khớp `R`; `splitToMembers` phát dư cho thành viên, không còn tiền chưa phân bổ ngoài ý muốn. `betLossFallback` xử lý phần dư khi không có người bet thua.
- `RANK_FIRST` chốt cách hiểu: % áp lên toàn bộ `T`, sau đó lấy tổng bet thua trừ ngược vào phần của các đội đang nộp (đội nộp nhiều nhất trừ trước, không dưới 0); `SEPARATE` cộng bet ngoài `T`.
- Mẫu chia tiền snapshot vào `matchSummary.ranking.paymentRules` lúc chốt series và bị xóa khi `unlockRankingRound`, nên trận cũ luôn tính theo luật của chính nó.
- Chia sẻ public: `shareCode` 24 ký tự alphabet không nhầm lẫn (retry khi trùng), payload lưu `Mixed` nhưng chỉ qua một hàm whitelist `sanitizePaymentSheetPayload` (không userId/email/token), endpoint đọc không auth nhưng giới hạn 60 lượt/phút/IP và `no-store`; nút thu hồi = quay vòng mã, chủ sheet xóa/hết hạn được.
- **[KHÔNG LÀM]** Chia % nội bộ theo tỷ lệ đóng góp (mục F) — bác bỏ 2026-12-12, giữ chia đều cho thành viên (mục 10).
- **[KHÔNG LÀM]** Browser QA thật cho các đợt 2, 4, 5: đến giờ vẫn **chưa từng chạy** (chỉ unit test + build). Bác bỏ 2026-12-12 ở mục 10 — không dựng harness tự động; khi cần vẫn bấm tay trên `localhost:4000`.

Ghi chú đợt 4:
- `BetSettlement` bỏ `winningTeamId`/`isDraw`, thay bằng `winningTeamIds`/`drawnTeamIds` và `betOutcome` từng đội; `ranking.winningTeamId` (đội thắng cả series) vẫn giữ nguyên cho thưởng thắng.
- Hạng thắng bị chặn theo **số đội thực của trận** khi validate (`BET_TEAM_COUNT_BY_FORMAT`: 8/4/2) nên SQUAD vẫn tích được hạng 2 dù mặc định chỉ hạng 1; settlement tự dồn hạng vượt số đội.
- Preset full-config nay mang cả `playerSelectionLossStreakRest/Count`, `randomFormatWeights`, `betRules`; Room model cũng đã lưu hai field nghỉ-thua và tỉ lệ thể thức bị sót ở đợt 2.
- `findAllFinishedRankings` và `findAllFinishedBadgeActivity` chiếu thêm `config.*`/`teams.id`/`captains` để cột thể thức và luật kèo không rỗng.
- Browser QA thật vẫn chưa chạy (không có công cụ điều khiển trình duyệt trong phiên này).

Ghi chú đợt 2: browser QA thật chưa chạy (phiên này không có công cụ điều khiển trình duyệt); Admin Spin, badge Lobby và chú thích Summary mới chỉ được verify qua build + unit test.

Chỉ code sau khi bạn duyệt nốt mục còn mở. Chưa commit/push/merge/deploy.

## 7. Kiểm thử dự kiến

- RANDOM `%`: biên 0/100, tổng ≠ 100, âm/NaN, mẫu deterministic; snapshot không đổi theo admin.
- Tộc/Hệ: ra SOLO/DUO ⇒ Host được, captain bị chặn; ra SQUAD ⇒ ngược lại; chặn đổi mode sau resolve; hồi quy phòng thể thức cố định.
- Nghỉ: chuỗi LLL ⇒ nghỉ; LLW, LL-hòa, có 1 series vắng mặt ⇒ không nghỉ; thiếu dữ liệu ⇒ không nghỉ; nghỉ vì cửa sổ + nghỉ thua liên tục chỉ một lượt; sure-pick/0/N bị vượt; thiếu 8 người báo lỗi; UNIFORM.
- Skip: trận hòa, chưa đủ dữ liệu, tài khoản mới, nhất quán giữa account/recap/history.
- Đối đầu: > 20 đối thủ, chưa từng gặp, phân trang không trùng/mất, đồng đội không tính thắng.
- Bet: `betWinRanks` top 1 và top K, đồng điểm biên, đội thiếu kết quả, trận cũ không snapshot, không đổi settlement hai lần cho reward.
- Payment: ✅ 8/4/2 hạng, `BET_FIRST`/`RANK_FIRST`/`SEPARATE`, không có bet, bet thua = 0, làm tròn số dư, tổng khớp, trận cũ giữ luật cũ, chia sẻ read-only không sửa được trận (`apps/server/test/paymentRules.test.cjs`, 28 test).
- `npm test` (nay 396 pass, baseline 301) + lint 0 error + build đủ shared→server→web; **[KHÔNG LÀM]** QA browser thật + chụp ảnh các màn mới (mục 10).
- Data QA để bấm thử: `node apps/server/scripts/seed-qa-formats.cjs` (xem trước + nghiệm thu) rồi `--apply` (mật khẩu tài khoản `qa.fmt*` nằm trong constant `PASSWORD` của script). Đã verify qua HTTP: `/api/leaderboard` ra W-L-S với `seriesTotal = 19`, `/api/leaderboard/cheatsheet` có cả 15 mã trận, `/api/payment-sheets` tạo → đọc công khai không cần login → xóa được.

## 8. Đề xuất thêm

- Hiển thị **lý do nghỉ** và danh sách đủ điều kiện ngay cạnh nút quay, để Host không bất ngờ khi bị chặn.
- Trước khi nhận bet hiện tóm tắt luật kèo của trận; sau trận hiện bảng suy dẫn từng đội.
- Trong modal phong độ thêm cột "thể thức thực tế" để đối chiếu với luật bet/payment.
- Sheet payment có nhãn "Bản tính tham khảo — không phải giao dịch", nút khôi phục mẫu, copy bảng/xuất ảnh.
- Giữ nguyên `draws` trong API để các chỉ số khác (recap, badge) không bị lệch khi chỉ ẩn ô Draw.

## 9. Tình trạng quyết định

Toàn bộ quyết định nghiệp vụ đã chốt ngày 2026-12-09 (UNIFORM phương án A, hạng thắng bet 1/1/3 và 1-2-3, `MERGE_SPLIT`, bộ % mặc định 100 / 0-10-30-60 / 0-0-0-10-15-20-25-30, tổng chặn = 100, link payment công khai).

Hai giả định còn lại sẽ dùng nếu bạn không nói khác:
- "Tổng trận" cho Skip = mọi series đã chốt toàn hệ thống kể từ ngày tạo tài khoản.
- Nghỉ vì đủ cửa sổ N/N cũng áp dụng trong UNIFORM cùng luật thua liên tục (nhất quán, vì đã chọn A).

Một lưu ý nghiệp vụ: **% chịu phí không đồng nghĩa thắng/thua bet**. Ở thể thức Đôi, hạng 2 thua bet nhưng chỉ chịu 10%; hạng 1 thắng bet, 0%. UI nên hiển thị cả hai cột riêng (Thắng bet / % chịu phí) để không gây hiểu nhầm.

---

## 10. Bác bỏ 2026-12-12 — đừng đề xuất lại

Ngày 2026-12-12 rà lại toàn bộ dự án và liệt kê 5 đề xuất. User chốt làm mục 1 (manifest chỉ ghi file đã xác minh — xem `tools/deploy.cjs`) và mục 5 (vá palette `brand` trong `apps/web/tailwind.config.js`), ba mục còn lại **bác bỏ có chủ đích**. Ghi lại ở đây để các phiên sau không đem ra bàn lại:

1. **Mùa giải (Season) + BXH theo mùa + thưởng cuối mùa** — từng là D5 trong `docs/preview-badge-metrics-plan.md`. Không làm. `seasonId` tiếp tục mang `'ALL'`, window `SEASON` không thêm. Chi phí ~3–4 ngày, mà cộng đồng hiện tại còn quá nhỏ để việc chia mùa tạo ra khác biệt thật.
2. **Chia % nội bộ theo tỷ lệ đóng góp** (thành viên nộp bet nhiều thì nhận nhiều) — không làm. Chia đều giữ luật đơn giản, dễ giải thích trong sheet, và tránh tranh cãi về "đóng góp" khi bet chỉ là vui.
3. **Harness E2E browser thật** (Playwright/CDP chạy luồng 3 thể thức) — không làm. Bảo trì harness tốn hơn viết test; lớp kiểm chứng hiện tại (508 unit test + build + bấm tay khi user mở Browser panel) đủ cho quy mô dự án.

Nếu sau này user tự hỏi lại một trong ba mục, hãy nhắc họ từng bác bỏ ngày 2026-12-12 và lý do ở trên, chứ đừng coi như ý tưởng mới.
