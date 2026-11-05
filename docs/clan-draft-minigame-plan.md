# Kế hoạch: Chọn Tộc/Hệ ở Summary và minigame giành quyền pick

- Ngày lập: 2026-10-30
- Nhánh: `feat/clan-draft-minigame`
- Trạng thái: **Đã triển khai MVP**
- Phạm vi: chọn Tộc/Hệ sau trận ở Summary (thay `ClanRerollView`) và minigame trước player draft

## 1. Mục tiêu

1. Thêm pha **chọn Tộc/Hệ** giữa các đội trưởng ở cuối màn Summary, thay thế `ClanRerollView`; đội có tổng MMR thấp hơn được chọn trước.
2. Cấu hình được việc Tộc/Hệ có được trùng với đợt roll/lượt chọn trước hay không, áp dụng cho cả host roll và đội trưởng chọn.
3. Thêm minigame trước khi player draft để quyết định quyền pick trước; hỗ trợ chế độ chỉ đội trưởng chơi hoặc cả thành viên đội chơi.
4. Thêm option **mỗi lượt pick chơi một minigame**: đội thắng lượt đó được chọn 1 người; một đội đủ đội hình trước thì đội còn lại nhận toàn bộ người còn lại.
5. Đồng bộ minigame trên mọi màn hình người chơi dù độ trễ mạng hiện tại 1–2 giây.
6. **Không triển khai** tùy chọn chọn người cho đội đối phương.

## 2. Hiện trạng liên quan

- Luồng hiện tại: `WAITING → SPINNING → CAPTAIN_PICK → DRAFTING → FINISHED`.
- Pick người do server xử lý trong `makePick`: luôn gán người được chọn vào đội của captain đang tới lượt.
- `firstPickCaptainIndex` do host chọn tay trước khi bắt đầu draft.
- Tộc/Hệ hiện chỉ xuất hiện **sau trận** ở `ClanRerollView`: host quay 3 đợt, mỗi đợt 3 clan, lưu vào `matchSummary.clanResults`; chưa có pha chọn trước trận.
- `ClanRerollView` đang random ở client rồi gửi kết quả lên server; server chỉ lưu, không kiểm chứng và không có đội trưởng chọn.
- Phản hồi thao tác phòng chậm 1–2 giây: cần đo RTT và tách nguyên nhân mạng/server trước khi tối ưu.

## 3. Luồng đề xuất

```
WAITING
  → SPINNING
  → CAPTAIN_PICK
  → MINIGAME (tùy chọn: quyết định thứ tự pick đầu draft)
  → DRAFTING
  → FINISHED / Summary
  → CLAN_PICK (thay ClanRerollView, diễn ra trong màn Summary)
```

- `CLAN_PICK` không phải trạng thái trận mới; là sub-state trong Summary sau khi trận kết thúc, giống vị trí `ClanRerollView` hiện tại.
- Host roll từng đợt (server-authoritative), đội trưởng chọn clan; người khác theo dõi.
- Minigame diễn ra trước player draft và chỉ quyết định thứ tự pick. `FIRST_PICK` (từ 2026-11-04): **đội thắng tự chọn pick trước hay nhường pick trước**; mặc định khi chưa chọn là nhường (đội thua pick trước). `EACH_PICK` vẫn giữ đội thắng lượt đó được chọn 1 người.

### 3.1 Cấu hình trong phòng

Cả 2 tính năng đều là setting của phòng, host chỉnh ở `LobbyConfigPanel` trước khi bắt đầu:

- **Cách Ban/Pick** (nhóm "Cấu hình Vòng đấu", đặt ngay trên Thời gian đếm ngược):
  - `Snake Draft`: giữ nguyên luồng hiện tại.
  - `Minigame` → hiện thêm 2 lựa chọn `Chỉ đầu draft` (`FIRST_PICK`) / `Mỗi lượt pick` (`EACH_PICK`).
  - `EACH_PICK` ẩn Thời gian đếm ngược mỗi lượt Pick, Đội trưởng nào Pick trước và Quy tắc Snake Draft.
  - Minigame chỉ hỗ trợ đúng 2 đội: khi chọn 3/4 đội, nút Minigame biến mất và hiện ghi chú "Minigame chỉ khả dụng khi phòng có đúng 2 đội."; server tự tắt `minigameEnabled`/đưa `minigameMode` về `FIRST_PICK` khi `numCaptains !== 2`.
  - Label có tooltip `?` mô tả cả hai chế độ, cùng kiểu tooltip "Ngẫu nhiên (Cùng Tier)".
- **Tộc/Hệ ở Summary**: khối riêng với label + tooltip chi tiết, 2 lựa chọn:
  - `Host chọn` (`HOST_REROLL`): host quay 3 đợt × 3 Tộc/Hệ như `ClanRerollView` hiện tại.
  - `Đội trưởng chọn` (`CAPTAIN_PICK`): host quay pool, đội trưởng chọn (3 đợt, mỗi đội 1 Tộc/Hệ/đợt).
- Mặc định: Snake Draft + Host chọn Tộc/Hệ để không đổi hành vi hiện tại.
- Nếu tắt minigame: giữ `firstPickCaptainIndex` host chọn tay như hiện tại.
- Nếu chọn Tộc/Hệ bởi host: Summary tiếp tục dùng `ClanRerollView` cũ.
- Field nằm trong `RoomConfig`, gửi qua `UPDATE_CONFIG`, validate ở `RoomConfigPatchSchema` + `Room.model`, chỉ cho sửa khi phòng `WAITING`; khóa sau khi phase tương ứng bắt đầu.

## 4. Chọn Tộc/Hệ ở Summary

### 4.1 Config đề xuất

Thêm vào `RoomConfig`:

```ts
clanPickMode?: 'HOST_REROLL' | 'CAPTAIN_PICK'; // mặc định HOST_REROLL
```

`CAPTAIN_PICK` dùng quy tắc cố định: 3 đợt, mỗi đợt host roll 3 clan, mỗi đội chọn 1 clan; không trùng giữa các đợt/lượt. Không cần thêm field nâng cao trong MVP.

**Quy tắc không trùng (đã chốt):**

- Clan đã xuất hiện trong pool một đợt không được host roll lại ở các đợt sau.
- Clan đã được một đội chọn không được đội khác chọn lại; server loại khỏi pool và chặn request chọn lại.
- Tổng clan cần dùng = `rounds × poolSize`. Nếu catalogue không đủ, chặn bật cấu hình và báo lỗi rõ.
- Roll không hoàn lại: server thực hiện draw-without-replacement từ pool toàn cục.

### 4.2 Quy tắc không trùng (đã chốt)

- **Host roll**: mỗi clan chỉ xuất hiện tối đa một lần trong toàn bộ các đợt của trận.
- **Captain pick**: mỗi clan chỉ được chọn tối đa một lần; clan đã chọn bị loại khỏi pool của các đợt sau.
- Server roll bằng draw-without-replacement; nếu catalogue không đủ `rounds × poolSize`, chặn bật tính năng và báo lỗi.
- Không cần cờ cấu hình trùng; quy tắc này cố định để đơn giản và dễ hiểu.

### 4.3 Thứ tự lượt

- Đội có **tổng MMR thấp hơn** (tổng score các thành viên trong `matchSummary.teams`) được chọn trước ở đợt 1.
- Hòa tổng MMR: server random có seed, công bố đội đi trước.
- Trong một đợt, các đội chọn xen kẽ; mỗi đội chọn `picksPerTeam` clan.
- Các đợt sau: đề xuất đảo lượt mỗi đợt (đợt 1 đội MMR thấp, đợt 2 đội còn lại, đợt 3 đội MMR thấp); cần chốt.

### 4.4 State đề xuất

Thêm `RoomState.clanDraft` (sub-state của Summary):

```ts
clanDraft?: {
  status: 'ROLLING' | 'PICKING' | 'DONE';
  rounds: {
    round: number;
    clanIds: string[];
    picks: { teamIndex: number; clanId: string; at: number }[];
  }[];
  currentRound: number;
  currentTurnTeamIndex: number;
  turnDeadlineMs: number;
  firstTeamIndex: number;
};
```

- Server roll bằng seed/RNG server; không nhận kết quả random từ client.
- Mỗi clan chỉ được chọn tối đa một lần; clan đã chọn không xuất hiện lại trong pool các đợt sau.
- Khi xong, `matchSummary.clanDraft` lưu kết quả để xem lại; `clanResults` cũ có thể map sang để tương thích lịch sử.

### 4.5 UI

- Thay `ClanRerollView` bằng `ClanPickView` trong Summary:
  - Host thấy nút roll/mở từng đợt; captain thấy nút chọn.
  - Hiển thị pool, lượt hiện tại, clan đã chọn, đội được chọn trước và lý do “Tổng MMR thấp hơn”.
  - Người không phải captain/host theo dõi realtime.
- Sau khi xong, hiển thị clan từng đội nhận, giống phần kết quả hiện tại.
- Vẫn yêu cầu chốt kèo trước khi mở clan pick như `ClanRerollView` hiện tại.

### 4.6 Thay thế ClanRerollView

- Khi `clanPickMode='CAPTAIN_PICK'`, Summary render `ClanPickView` thay vì `ClanRerollView`; `HOST_REROLL` giữ nguyên flow cũ.
- Khi tắt, giữ `ClanRerollView` cũ để không phá dữ liệu/luồng hiện tại.
- Không chạy song song hai flow trong cùng một trận.

## 5. Chọn người cho đội đối phương

**Không triển khai** theo quyết định của user. Bỏ khỏi phạm vi, không thêm config/UI/server target. Giữ nguyên hành vi hiện tại: captain luôn chọn người cho đội mình.

## 6. Minigame giành quyền pick

### 6.1 Config

```ts
minigame?: {
  enabled: boolean; // bật/tắt trong cấu hình phòng
};
```

UI phòng: toggle “Minigame trước Ban/Pick”. Khi bật hiện lựa chọn chế độ `Chỉ đầu draft` / `Mỗi lượt pick`. Loại game, đối tượng và thời lượng do definition quy định. Nếu tắt, host tiếp tục chọn `firstPickCaptainIndex` như hiện tại.

Định nghĩa minigame (server/shared), ví dụ:

```ts
interface MiniGameDefinition {
  id: 'REACTION' | 'MEMORY' | 'MATH' | 'TIMING' | 'COLOR_MATCH';
  participants: 'CAPTAINS' | 'TEAM';
  durationMs: number;
  rulesVersion: number;
}
```

### 6.2 Kiến trúc server-authoritative, client-render

Đây là phần quan trọng để đồng bộ dù mạng chậm:

1. Server chọn một `MiniGameDefinition` từ catalogue (seed/global setting), rồi tạo `MiniGameSession`:
   - `id`, `definitionId`, `participants`, `seed`, `startAtMs = now + 1.5s`, `durationMs`, `status` — các field này lấy từ definition, không lấy từ room config.
   - Ghi session vào `RoomState.minigame` để reconnect/spectator đọc được.
2. Server broadcast **một event nhỏ** `MINIGAME_STARTED` kèm seed/startAtMs/luật; không gửi full RoomState liên tục.
3. Client:
   - Đồng bộ offset bằng `serverTimeMs` (hoặc PING/PONG median RTT).
   - Chờ đến `startAtMs`, chạy game local deterministic từ seed bằng `performance.now()`.
   - Không gửi từng input/frame lên server. Chỉ gửi `MINIGAME_SUBMIT` khi xong: `{ sessionId, elapsedMs, score, answerHash? }`.
4. Server:
   - Xác thực session/participant/thời gian hợp lệ; lưu kết quả đầu tiên.
   - Xếp hạng theo `elapsedMs` (đã bù theo startAt server) hoặc score rồi elapsed.
   - Với team mode, điểm đội = **trung bình điểm các thành viên đã hoàn thành**; thành viên offline/không hoàn thành bị loại khỏi mẫu (nếu không còn ai, lấy kết quả captain).
   - Broadcast `MINIGAME_RESULT`, set `firstPickCaptainIndex` hoặc quyền pick trước; sau đó chuyển draft.
5. Reconnect: client vào lại đọc `RoomState.minigame`, nếu đang chạy thì resume theo thời gian còn lại; nếu đã xong thì xem kết quả.

### 6.3 Công bằng khi mạng lệch

- Dùng `startAtMs` trong tương lai (1–1.5s) để mọi client nhận kịp.
- Xếp hạng theo **thời gian chơi thực tế client** (từ startAt) thay vì thời điểm server nhận submit, tránh phạt người mạng chậm.
- Server chặn `elapsedMs` bất thường (âm, nhỏ hơn thời gian tối thiểu, lớn hơn duration + grace).
- Với game có đáp án (memory/math/color), client gửi chuỗi đáp án/hash để server kiểm tra; reaction/timing chỉ kiểm tra biên độ.
- Nếu cần công bằng tuyệt đối, dùng game “cùng puzzle, chấm điểm + thời gian” thay vì race thuần.

### 6.4 Minigame đề xuất

Ưu tiên 2 game đầu vì đơn giản, không cần asset, chạy tốt mobile:

1. **Reaction Gate (đội trưởng)** — màn hình chờ đèn xanh rồi bấm; ai phản xạ nhanh hơn thắng. Dễ hiểu, nhưng nhạy với mạng nên phải dùng elapsed client.
2. **Memory Sequence (đội trưởng hoặc cả đội)** — lặp lại chuỗi 4–6 màu; đúng và nhanh nhất thắng.
3. **Quick Math (cả đội)** — giải 5 phép tính; tổng điểm đúng + thời gian.
4. **Timing Stop (đội trưởng)** — dừng thanh chạy gần tâm nhất.
5. **Color Match / Odd One Out (cả đội)** — tìm ô khác màu/hình trong 5 vòng.
6. **Rhythm Tap (cả đội)** — gõ đúng nhịp trong cửa sổ thời gian; tổng điểm.

Team mode:
- **Chưa triển khai ở MVP**: trước Ban/Pick mỗi đội chỉ có captain nên chưa có thành viên để chơi team mode. Cần chốt một pha sau khi đã có thành viên (ví dụ sau draft hoặc ở Summary) trước khi bổ sung.
- Khi triển khai: mỗi thành viên chơi một lượt ngắn 10–15s.
- Điểm đội = trung bình điểm của các thành viên đã hoàn thành; loại offline/không hoàn thành khỏi mẫu.
- Nếu không thành viên nào hoàn thành, dùng kết quả captain; nếu captain cũng không có, đội xếp cuối.
- Hòa điểm trung bình: so tổng thời gian hoàn thành, sau đó random có seed.

### 6.5 Mỗi lượt pick chơi một minigame (`EACH_PICK`)

- Chỉ hỗ trợ 2 đội. Mục tiêu đội hình = chia đều Top N (lệch tối đa 1; đội 1 nhận phần dư).
- Trước mỗi lượt pick, server random một minigame captain-only; đội thắng được chọn 1 người cho đội mình.
- Lặp lại đến khi một đội đủ target; toàn bộ người còn lại tự động vào đội còn lại, ghi `isAutoPick` trong lịch sử.
- Game mỗi lượt random lại từ catalogue; `draftPattern` không dùng trong chế độ này.
- UI draft hiển thị mục tiêu đội hình thay cho thanh Snake Pattern.

## 7. Kiến trúc realtime và giảm độ trễ 1–2 giây

### 7.1 Đo trước khi tối ưu

- Thêm log thời gian xử lý server cho từng socket handler (`performance.now()` trước/sau).
- Client đo `performance.mark` từ lúc bấm đến ack và đến `ROOM_STATE_UPDATE`.
- Tách RTT mạng (ping/pong) khỏi thời gian xử lý/payload.

### 7.2 Nguyên nhân tiềm năng trong code hiện tại

- `MAKE_PICK`/`START_DRAFT` phát cả event nghiệp vụ (`PICK_SUCCESS`, `TURN_STARTED`, `ROOM_STATE_UPDATE`) với **toàn bộ RoomState** (players, teams, chat, bets, tier...), làm payload lớn và xử lý client nặng.
- `finishClanReroll` đang `await mongoStore.saveRoomWhenFinished` trước khi ack → chậm 1–2s nếu Mongo xa.
- `SAVE_RANKING`/`LOCK_RANKING` await Mongo + sync MMR + invalidate cache trước khi trả ack.
- `startSpin` await đọc lịch sử Mongo; có thể chậm tùy Atlas.
- Global tier cập nhật đang broadcast lại toàn bộ state cho mọi phòng khi dữ liệu xếp hạng đổi.
- Client giữ nút “ĐANG CHỌN” đến khi ack, nên cảm giác chờ dù board đã cập nhật.

### 7.3 Đề xuất tối ưu

1. **Ack sớm sau mutation trong RAM**, đẩy Mongo/MMR/badge sang background; không để ack phụ thuộc DB.
2. **Bỏ full `ROOM_STATE_UPDATE` sau mỗi pick**; dùng event delta:
   - `PICK_SUCCESS` + `TURN_STARTED` đã đủ.
   - Full state chỉ gửi khi join/reconnect hoặc đổi pha.
3. **Giảm payload**: không kèm chat/bets vào mọi room state; chat đã có `CHAT_MESSAGE`. Có thể thêm `stateVersion` và delta sau này.
4. **Optimistic UI** cho captain: highlight người vừa chọn ngay, khóa nút; reconcile khi server trả.
5. **Minigame không gửi input/frame**: chỉ start/submit/result; client local render.
6. **Clock sync**: PING/PONG hoặc dùng `serverTimeMs`; startAt tương lai cho minigame.
7. **Hạ tầng**: WebSocket-only, bật compression hợp lý, server gần người chơi, kiểm tra proxy/HTTP idle timeout; tránh payload quá lớn.
8. **Tier global**: chỉ broadcast khi tier thực sự đổi; không phát toàn bộ phòng nếu không cần.

Mục tiêu: thao tác draft < 300ms trong cùng khu vực; minigame bắt đầu đồng bộ ±100ms; không phụ thuộc ack cho animation.

## 8. Lộ trình triển khai đề xuất

- **P0 — Đo và tối ưu nền**: instrument latency; ack sớm; bỏ full state sau pick; kiểm tra Mongo await. **(chưa làm trong MVP)**
- **P1 — Minigame khung**: đã làm MVP captain-only, random `REACTION`/`MATH`, server-authoritative startAt/seed/submit/result, timeout, winner first pick.
- **P2 — Clan pick ở Summary**: đã làm MVP toggle phòng, server roll không trùng, captain pick, thay `ClanRerollView` khi bật.
- **P3 — Team minigame & mở rộng**: chưa làm; cần chốt thời điểm có thành viên đội.

## 9. Kiểm thử

- Đã thêm test server cho minigame (random game, submit, winner first pick) và clan pick (roll không trùng, đúng lượt đội MMR thấp).
- Config/UI đã kiểm tra toggle trong Lobby; minigame UI đã chạy end-to-end với 2 đội trưởng (toán nhanh, hết giờ, random winner, chuyển draft đúng first pick).
- Còn cần test UI clan pick end-to-end trên một trận QA hoàn tất (server test đã phủ logic).
- Hồi quy: toàn bộ draft hiện tại, ClanRerollView khi tắt tính năng mới, history, bets.

## 10. Quyết định đã chốt và còn mở

Đã chốt:

- Minigame bật/tắt ở cấu hình phòng; loại game/đối tượng/thời lượng theo definition; server random game.
- Không cho trùng clan ở cả host roll và captain pick.
- Minigame đội (khi làm) tính điểm trung bình, loại offline khỏi mẫu.

Còn mở:

1. **Thứ tự các đợt clan**: đội MMR thấp luôn chọn trước cả 3 đợt, hay đảo lượt mỗi đợt?
2. **Minigame team mode**: chạy ở pha nào để có thành viên đội?
3. **Chống gian lận**: chỉ validate biên độ thời gian/đáp án (MVP hiện tại), hay server mô phỏng lại game?

## 11. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Clan pick thay đổi dữ liệu lịch sử cũ | Giữ `clanResults` cũ; chỉ bật flow mới khi config `enabled` |
| Captain offline khi tới lượt chọn | Timeout + auto-pick ngẫu nhiên/ưu tiên clan còn lại; host có thể bỏ qua |
| Minigame không công bằng do mạng | startAt tương lai + xếp hạng theo elapsed client + validate server |
| Payload/full state gây trễ | Delta event, bỏ full state sau pick, ack sớm, đo trước/sau |
| Reconnect giữa minigame | Lưu session trong RoomState, resume theo startAt/duration |
| Admin đổi config giữa trận | Khóa config sau khi phase bắt đầu; validate server |

## 12. MVP đã triển khai

- Config phòng: `minigameEnabled`, `minigameMode` (`FIRST_PICK`/`EACH_PICK`), `clanPickMode` (`HOST_REROLL`/`CAPTAIN_PICK`), có radio/select trong `LobbyConfigPanel`; lưu qua `UPDATE_CONFIG` và Room schema.
- Minigame: `MINIGAME_DEFINITIONS` gồm `REACTION` và `MATH`, server random; session `startAtMs`/`seed`, client render local, submit `MINIGAME_SUBMIT`, server chấm và set first pick hoặc turn pick; UI `MinigameView`.
- `EACH_PICK`: mỗi lượt chọn random minigame, winner pick 1 người; chia đều Top N; đội đủ target trước thì auto-fill đội còn lại.
- Clan pick: server roll pool 3 clan/đợt, không trùng; đội tổng MMR thấp chọn trước; 3 đợt, mỗi đội 1 clan/đợt; UI `ClanPickView` thay `ClanRerollView` khi bật.
- Giới hạn MVP: minigame chỉ captain tham gia; team mode chưa làm vì trước draft đội chỉ có captain.
- Kiểm chứng: build web thành công, 178 test pass, lint 0 error (16 warning cũ); minigame UI chạy end-to-end với 2 captain.
- Kiểm chứng config UI trên trình duyệt: Cách Ban/Pick nằm trên Thời gian đếm ngược; chọn Minigame hiện 2 lựa chọn; `EACH_PICK` ẩn đếm ngược/Pick trước/Snake Pattern; đổi sang 3 đội ẩn nút Minigame kèm ghi chú và server trả `minigameEnabled=false`, `minigameMode=FIRST_PICK`; chọn lại 2 đội + `EACH_PICK` thì server lưu đúng `EACH_PICK`.
- Clan pick UI đã build và server test phủ logic roll/không trùng/thứ tự chọn; chưa chạy hết một trận QA thật để tránh tạo dữ liệu lịch sử.

## Cập nhật sau feedback (2026-10-31)

- **Đội trưởng chọn Tộc/Hệ**: bỏ pool host quay. Host chỉ bấm bắt đầu một lần; mỗi đội trưởng chọn từ **toàn bộ danh sách Tộc/Hệ còn lại** (không trùng clan đã chọn). Sau khi cả 2 đội chọn xong một đợt, server tự mở đợt tiếp theo với danh sách còn lại; đủ 3 đợt thì chốt.
- **Thứ tự chọn**: đội có **tổng MMR cao hơn (yếu hơn)** được chọn trước; áp dụng cho cả 3 đợt.
- **Minigame**: màn kết quả hiển thị khung avatar đang trang bị của đội trưởng; hỗ trợ nhấn **Enter** để gửi kết quả (phản xạ và toán nhanh).
- **Modal trong header**: dropdown Hồ sơ và modal Chữ chạy được render qua portal ra `document.body`, không còn bị header `backdrop-blur` cắt/che layout.

## Cập nhật sau feedback 2 (2026-10-31)

- Bỏ hoàn toàn nút/dropdown **Hồ sơ** trong header phòng; chỉnh ảnh đại diện thực hiện ở màn Tài khoản.
- Gom **Âm thanh + Nhạc nền + Chữ chạy** vào một modal **Cài đặt** với tab nhỏ. Header ngoài chỉ có Âm thanh/Nhạc nền; header trong phòng có thêm tab Chữ chạy.
- Thêm config **Quy tắc trùng Tộc/Hệ giữa các đợt** cho chế độ đội trưởng chọn:
  - `Không trùng` (mặc định): clan đã chọn bị loại khỏi các đợt sau.
  - `Cho phép trùng`: được chọn lại clan ở đợt sau; trong cùng một đợt hai đội vẫn không được chọn cùng clan.
- Khi bật Minigame, ẩn hoàn toàn lựa chọn “Đội trưởng nào được quyền Pick trước lượt đầu” (cả FIRST_PICK và EACH_PICK); quy tắc Snake Draft vẫn hiện cho FIRST_PICK.
- Màn chọn Tộc/Hệ hiển thị icon clan rút gọn trong danh sách và trong card kết quả; card kết quả từng đợt xuất hiện ngay sau khi đợt đó hoàn tất, không đợi hết 3 đợt.
- Minigame: màn kết quả có khung avatar; Enter gửi kết quả. Modal Hồ sơ/Chữ chạy dùng portal nên không còn bị header cắt layout.

## Cập nhật sau feedback 3 (2026-10-31)

- Modal Cài đặt chỉ còn một lớp: tab Nhạc nền render trực tiếp nội dung, bỏ header/footer/nested modal của BgmSettingsModal khi nhúng.
- Chọn Tộc/Hệ:
  - Danh sách chọn thu gọn còn 4–5 thẻ/hàng, icon nhỏ, mô tả 1 dòng.
  - Kết quả 3 đợt hiển thị thành 3 thẻ trên một hàng; mỗi thẻ gom các clan đã chọn trong đợt (không phân biệt đội), hiển thị dọc kèm icon.
- Bổ sung quy tắc trùng giữa các đợt (không trùng mặc định / cho phép trùng) như mục trước.
- Ẩn lựa chọn đội Pick trước khi bật Minigame.

## Cập nhật sau feedback 4 (2026-10-31)

- Card thành viên đội ở Draft xếp lại: avatar/rank cố định, tên co giãn và truncate, tier/info/CPT nằm cùng hàng; điểm chuyển xuống dòng phụ bên trong card nên không còn bị đẩy ra ngoài trên màn hẹp.
- Modal Cài đặt chỉ còn 1 lớp (tab Nhạc nền không còn modal lồng).
- Kết quả chọn Tộc/Hệ: 3 thẻ/hàng, mỗi thẻ gom clan đã chọn (không phân biệt đội) hiển thị dọc kèm icon.
- Danh sách chọn clan thu gọn 4–5 thẻ/hàng, icon nhỏ, mô tả 1 dòng.

## Cập nhật sau feedback 5 (2026-10-31)

- Kết quả chọn Tộc/Hệ dùng lại style card của Host pick: header đợt + badge “Đã công bố/Đang chọn/Chưa tới”, các clan xếp dọc dạng icon + tên + mô tả căn giữa, footer ghi chú; 3 đợt vẫn nằm trên 3 cột.
- Bỏ dải chip phân biệt đội ở lượt đang chọn để phần kết quả chỉ gom clan, không tách theo đội.

## Cập nhật 2026-11-04 (sửa theo feedback vận hành)

- **Xếp hạng mở theo từng đợt khi đội trưởng chọn Tộc/Hệ.** `pickClan` trước đây chỉ ghi `matchSummary.clanResults` một lần khi `clanDraft.status = DONE` (đủ 3 đợt), nên `RankingPanel` báo "Hãy công bố ít nhất một đợt Tộc/Hệ" và `requireClanReveal` từ chối lưu khóa cả ba tab tới khi sang Summary đợt 3. Server giờ ghi `clanResults` **ngay khi một đợt đủ pick** (buildClanResults chỉ chứa các đợt đã đủ pick vì ghi trước khi push đợt trống). Không đổi `requireClanReveal`: nó tự mở đúng đợt vừa công bố.
- **Minigame "chỉ đầu draft": thắng nhường pick trước.** `finishMinigame` với context `FIRST_PICK` đặt `firstPickCaptainIndex = (winnerIndex + 1) % captainCount` — đội thua pick lượt đầu, đội thắng pick sau. `EACH_PICK` (context `PICK`) giữ nguyên: đội thắng lượt đó chọn 1 người.
- **`startDraft` không còn để client ghi đè thứ tự do minigame quyết.** `CaptainAssignView` vẫn gửi `firstPickCaptainIndex` địa phương khi bấm "Vào Ban/Pick"; `startDraft` nhận và ghi thẳng nên từng xóa kết quả minigame. Nay bỏ qua giá trị này khi `minigameEnabled && minigameMode !== 'EACH_PICK' && room.minigame.status === 'FINISHED'`.
- **Nhãn UI Minigame**: heading "Đấu trí: đội thua Pick trước", mô tả "Đội thua sẽ chọn người trước, đội thắng pick sau." và badge "THẮNG · PICK SAU" (chỉ cho `FIRST_PICK`; `EACH_PICK` là "THẮNG · ĐƯỢC PICK").
- **Spin V2: model trong công viên không dùng ngoại trang chữ.** `ParkNameTag` trước đây chỉ xóa `nameplateId` nên `PlayerName` vẫn áp màu chữ và font chữ lên figure; giờ xóa thêm `nameColorId` + `nameFontId` (accessory sau tên vẫn giữ). Head của `ParkFigure` vẽ bằng SVG (`circle` da + tai + tóc + mắt + miệng + kính) nay thay bằng **avatar tròn** của người chơi khi có `avatarUrl` (`<image>` clip theo `clipPath`, `preserveAspectRatio="xMidYMid slice"`), không kèm khung avatar; người chơi chưa có avatar vẫn dùng đầu vẽ như cũ.
- **Thẻ chốt Tộc/Hệ có nút copy ảnh.** Mỗi thẻ đợt đã công bố trong `ClanPickView` thêm nút "Copy ảnh": `html-to-image` render đúng thẻ đó (`pixelRatio 2`, nền `#020617`, `skipFonts`) rồi `navigator.clipboard.write([ClipboardItem])`; khi API không khả dụng (PROD HTTP, trang không focus) thì tải `toc-he-dot-<n>-<roomCode>.png` và báo rõ bằng toast. Không có confirm dialog. Helper `copyImage` mới trong `apps/web/src/lib/browser.ts`.
- Kiểm chứng: `npm test` **216/216** (thêm test "công bố Tộc/Hệ ngay mỗi đợt", test FIRST_PICK đổi thành `firstPickCaptainIndex = 1` và chặn client ghi đè, TUG thành `0`); lint 0 error; QA thật trên `http://localhost:4000` phòng `SZZH7D` (4 tài khoản `qa.badge01..04`): spin V2 có 2 avatar `<image>` + 2 `clipPath`, tag tên màu `rgb(30,27,46)` và font `Plus Jakarta Sans` (không phải `nc_gold`/`font_montserrat` đang trang bị); minigame TUG `winnerTeam=1 → firstPickCaptainIndex=0`, badge "THẮNG · PICK SAU", draft mở màn bằng "LƯỢT CỦA BẠN!" đúng đội thua; Đợt 1 clan xong thì log `clanResults=1 ... clanDraftStatus=PICKING` và tab "Đợt 1 Chưa xếp" bật trong khi "Đợt 2/3 Chưa mở" vẫn tắt; bấm "Copy ảnh" sinh ảnh hợp lệ (harness không focus nên rơi vào nhánh tải PNG).
- Ghi chú harness: console QA có 1 lỗi CSP `script-src 'self'` chặn blob worker của `canvas-confetti` (đường confetti toàn cục ở `RankingPanel`/`SpinEventView`, không phải code gacha mới; vẫn chạy fallback 2D).

## Cập nhật 2026-11-04 (lượt 2): đội thắng tự chọn quyền pick

- Bỏ quy tắc cứng "thắng là pick sau". `finishMinigame` vẫn đặt mặc định **nhường** (đội thua pick
  trước) nhưng đội thắng được đổi bất cứ lúc nào trước khi host bấm "Vào Ban/Pick".
- Event mới `CHOOSE_PICK_ORDER { roomCode, winnerPicksFirst }` → `roomService.choosePickOrder`:
  chỉ chạy khi `status = CAPTAIN_PICK`, minigame `FIRST_PICK` đã `FINISHED`, và **đúng đội trưởng
  đội thắng** gọi (xác định qua `winnerTeamIndex` → captain có `teamIndex - 1 === winnerTeamIndex`,
  so với playerId của socket). Không có cờ "đã chọn" mới: kết quả vẫn ghi thẳng vào
  `config.firstPickCaptainIndex` (trước = index của đội thắng, sau = index kế tiếp).
- `startDraft` tiếp tục bỏ qua `firstPickCaptainIndex` do client gửi lên khi minigame đã kết thúc,
  nên lựa chọn của đội thắng không bị giá trị cũ của host ghi đè.
- UI `MinigameView` (chỉ `FIRST_PICK`): bảng kết quả thêm khối "Đội X thắng — quyền pick thuộc về
  đội này" + hai nút **Tôi pick trước / Nhường pick trước** cho riêng captain đội thắng; các tài
  khoản khác chỉ thấy dòng mô tả thứ tự hiện tại và ghi chú "Chỉ đội trưởng đội thắng mới đổi được
  lựa chọn này.". Badge đổi thành "THẮNG · QUYỀN CHỌN PICK", heading "Đấu trí: đội thắng chọn quyền Pick".
- Không chặn luồng: nếu đội thắng không bấm gì (AFK), host vẫn vào draft bình thường với mặc định nhường.
- Kiểm chứng: `npm test` **223/223** (thêm 2 test: đội thắng đổi trước/sau và người không thắng bị
  từ chối; chưa xong minigame thì bị từ chối), build web đạt, lint 0 error. QA live phòng `EZY7GZ`
  (minigame KÉO CO, không ai bấm → auto-complete): badge "THẮNG · QUYỀN CHỌN PICK", khối kết quả
  ghi "QA Thua (Đội 2) thắng — quyền pick thuộc về đội này / QA Thắng (Đội 1) pick trước, QA Thua
  (Đội 2) pick sau", và tài khoản không phải captain đội thắng (host QA Thắng) **không** thấy hai
  nút chọn. Hai nút dành cho đội thắng chưa bấm trực tiếp trong phiên QA vì tài khoản trình duyệt
  không trúng quay captain; đường đó đã phủ bằng test server (bao gồm chặn người không thắng).
- Tiếp theo (cùng ngày): thêm tag **PICK TRƯỚC** màu hổ phách ngay trên dòng của captain sẽ pick đầu
  trong bảng kết quả minigame (`entry.playerId === roomState.captains[config.firstPickCaptainIndex].playerId`),
  chỉ áp dụng `FIRST_PICK` vì `EACH_PICK` đổi quyền pick sau từng lượt. Tag ăn theo `firstPickCaptainIndex`
  nên đổi vị trí ngay khi đội thắng bấm chọn. QA live phòng `6W94LG`: ban đầu tag ở QA Thắng (Đội 2,
  đội thua pick trước theo mặc định); sau khi đội thắng QA Á Quân gửi `CHOOSE_PICK_ORDER(true)` thì tag
  chuyển sang dòng QA Á Quân và dòng mô tả thành "QA Á Quân (Đội 1) pick trước, QA Thắng (Đội 2) pick sau".
