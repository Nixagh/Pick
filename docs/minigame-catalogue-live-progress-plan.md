# Kế hoạch: catalogue minigame, đồng bộ tiến độ 2 đội trưởng và bốc trò theo chế độ

- Nhánh: `feat/minigame-catalogue-live`
- Ngày: 2026-10-31
- Phạm vi: mở rộng minigame trước Ban/Pick (và minigame mỗi lượt pick) từ 2 trò lên 5 trò, hiển thị tiến độ trực tiếp của cả 2 đội trưởng; server bốc ngẫu nhiên trò phù hợp chế độ dựa trên thời lượng/độ khó, không lộ danh sách trò trong config.

## 1. Mục tiêu

1. Thêm 3 trò mới: **Đua gõ** (`TYPING`), **Kéo co** (`TUG`), **Giữ thả** (`STOP_BAR`) bên cạnh **Phản xạ** (`REACTION`) và **Toán nhanh** (`MATH`).
2. Mỗi trò có metadata dùng chung: tên, mô tả, thời lượng, độ khó, chế độ hỗ trợ (`FIRST_PICK`/`PICK`), cách xếp hạng, điểm tối đa.
3. Server bốc ngẫu nhiên trò phù hợp với từng chế độ: **Chỉ đầu draft** (`FIRST_PICK`) và **Mỗi lượt pick** (`EACH_PICK`). Không hiển thị danh sách trò trong config phòng để giữ bất ngờ; metadata thời lượng/độ khó quyết định một trò có dùng được cho cả hai chế độ hay không.
4. Hiển thị **quá trình chơi của cả 2 đội trưởng cùng lúc** (2 làn), gồm cả người xem; tiến độ gửi thoi thóp ~5 Hz, không gửi từng input.
5. Giữ nguyên nguyên tắc: nội dung sinh từ `seed`, client mô phỏng local, server trọng tài kết quả. Giai đoạn nội bộ chấp nhận client-authoritative cho điểm; server vẫn kẹp biên, chống gửi trùng và kiểm tra đáp án khi rẻ (TYPING).

## 2. Quyết định chính

- **Catalogue 5 trò**, tất cả dành cho đội trưởng (captain-only). Không mở team mode ở giai đoạn này.
- **Chế độ hỗ trợ theo thời lượng**: `TYPING` (20 giây) chỉ dùng cho `FIRST_PICK`; các trò còn lại dùng được cả `FIRST_PICK` và `PICK`. Lý do: mỗi lượt pick chơi 20 giây sẽ kéo dài draft quá mức.
- **Bốc trò theo chế độ, ẩn khỏi config**: server chọn ngẫu nhiên trong `gamesForContext(context)`; UI config chỉ có bật/tắt và chọn `FIRST_PICK`/`EACH_PICK`, không liệt kê trò để người chơi bất ngờ. Một trò có thể nằm trong cả hai danh sách nếu metadata cho phép.
- **Đồng bộ tiến độ**: client gửi `MINIGAME_PROGRESS` tối đa ~5 Hz (chỉ khi giá trị đổi), server kẹp biên, lưu vào `RoomState.minigame.progress` (RAM) và phát lại cho cả phòng; **không** ghi Mongo mỗi tick.
- **Chấm điểm theo metadata** thay vì if/else từng trò:
  - `ELAPSED_ASC`: thời gian hoàn thành tăng dần (REACTION, TYPING).
  - `SCORE_DESC`: điểm cao thắng, hòa so thời gian (MATH, TUG).
  - `SCORE_ASC`: điểm thấp thắng (STOP_BAR, điểm = sai số %).
- **Auto-submit khi hết giờ** cho TUG/STOP_BAR để trò không cần nút gửi vẫn có kết quả kể cả khi tab đóng: TUG lấy số lần bấm gần nhất, STOP_BAR lấy sai số tại giá trị gần nhất (chưa chơi = 100).
- **TYPING server kiểm tra cụm từ** sinh từ seed; các trò còn lại chấp nhận điểm client (nội bộ).

## 3. Catalogue

| ID | Tên | Thời lượng | Độ khó | Chế độ | Xếp hạng | Điểm tối đa |
|---|---|---|---|---|---|---|
| `REACTION` | Phản xạ | 8s | Dễ | Cả hai | `ELAPSED_ASC` | 1 |
| `MATH` | Toán nhanh | 15s | Trung bình | Cả hai | `SCORE_DESC` | 20 |
| `TYPING` | Đua gõ | 20s | Trung bình | `FIRST_PICK` | `ELAPSED_ASC` | 1 |
| `TUG` | Kéo co | 12s | Dễ | Cả hai | `SCORE_DESC` | 500 |
| `STOP_BAR` | Giữ thả | 10s | Trung bình | Cả hai | `SCORE_ASC` | 100 |

Metadata nằm ở `packages/shared/src/minigame.ts` để web và server dùng chung; server không còn định nghĩa riêng.

Helper deterministic dùng chung:
- `buildMathQuestions(seed, count)` — 3 phép cộng.
- `buildTypingPhrase(seed)` — 3 từ tiếng Anh viết hoa (tránh IME tiếng Việt).
- `normalizeTypingText`, `checkTypingAnswer(seed, answer)`.
- `buildStopTarget(seed)` — mục tiêu 55–85; `stopBarError(seed, value)`.
- `gamesForContext(context)`, `getMiniGameDefinition(id)`, `MINIGAME_DIFFICULTY_LABELS`, `formatMiniGameDuration`.

## 4. Config phòng

- **Không thêm field chọn trò** và **không hiển thị danh sách trò** trong config phòng; chỉ giữ `minigameEnabled` và `minigameMode` hiện có.
- Server tự bốc trò ngẫu nhiên trong danh sách phù hợp context mỗi lần bắt đầu minigame; `EACH_PICK` bốc lại mỗi lượt (có thể trùng trò).
- Metadata `durationMs`/`difficulty` được hiển thị khi trò bắt đầu (header minigame) và trong kết quả, không lộ trước ở Lobby.
- `mergeConfig` giữ nguyên hành vi: đổi sang 3-4 đội thì tắt minigame và đưa mode về `FIRST_PICK`.

## 5. Luồng server

### 5.1 Bắt đầu

- `startMinigame` (FIRST_PICK): bốc ngẫu nhiên trong `gamesForContext('FIRST_PICK')`.
- `startPickMinigame` (EACH_PICK): bốc ngẫu nhiên trong `gamesForContext('PICK')`; mỗi lượt bốc lại (có thể trùng trò).
- `createMiniGameState` thêm `progress: []`; giữ `seed`, `startAtMs = now + 1.5s`, `durationMs` theo definition.

### 5.2 Tiến độ trực tiếp

- Event mới `MINIGAME_PROGRESS` (client → server): `{ roomCode, sessionId, value }`.
- Server:
  - Xác thực phòng, session, đội trưởng, chưa submit.
  - Kẹp `value`: TYPING 0–1, TUG 0–500 (làm tròn), STOP_BAR 0–100, MATH 0–3; REACTION bỏ qua.
  - Cập nhật `game.progress` (mỗi người 1 entry mới nhất), **không** `saveRoom` mỗi tick.
  - Phát `MINIGAME_PROGRESS` (server → phòng, volatile) kèm toàn bộ entries để client vẽ 2 làn.
- Client giới hạn tần suất gửi ~180 ms/lần và chỉ gửi khi giá trị đổi; giá trị cuối cùng luôn nằm trong `MINIGAME_SUBMIT`.

### 5.3 Submit

- `MINIGAME_SUBMIT` thêm `answer?: string` (TYPING) và `value?: number` (STOP_BAR, giá trị lúc thả).
- Server kẹp điểm theo `maxScore` của definition; TYPING bắt buộc `checkTypingAnswer(seed, answer)`.
- Cập nhật progress entry của người gửi thành `DONE` trước khi phát lại.
- Đủ cả 2 đội trưởng → `finishMinigame` ngay.

### 5.4 Kết thúc và xếp hạng

- Trước khi sort, auto-submit các captain còn thiếu cho TUG/STOP_BAR:
  - TUG: `score = value` gần nhất (0 nếu chưa bấm).
  - STOP_BAR: `score = round(|value - target|)`; chưa có progress = 100.
  - Đánh dấu `autoCompleted: true` để UI hiện "hết giờ".
- Sort theo `definition.ranking`, hòa thì `elapsedMs` nhỏ hơn thắng.
- Không có ai submit → random captain như hiện tại.
- `PICK`: gán lượt cho đội thắng; `FIRST_PICK`: set `firstPickCaptainIndex`.

### 5.5 Timeout

Giữ timer `durationMs + 2.5s`. Client TUG/STOP_BAR tự submit khi hết giờ; nếu tab đóng, timer server auto-submit như trên.

## 6. Socket events

```ts
// client → server
MINIGAME_SUBMIT: { roomCode, sessionId, elapsedMs, score, answer?, value? }
MINIGAME_PROGRESS: { roomCode, sessionId, value }

// server → client
MINIGAME_PROGRESS: { sessionId, entries: MiniGameProgressEntry[] }
```

`MiniGameProgressEntry`: `{ playerId, teamIndex, value, status: 'PLAYING' | 'DONE', updatedAt }`.

Reconnect: `RoomState.minigame.progress` cho biết trạng thái gần nhất; client tự resume theo `startAtMs`/`durationMs` như hiện tại.

## 7. UI

### 7.1 Bố cục 2 làn

- Header: tên trò, độ khó, thời lượng, chế độ; đếm ngược 1.5 giây trước khi bắt đầu.
- Khi chạy: grid 2 làn (mobile xếp dọc), mỗi làn gồm avatar + tên + trạng thái (`Đang chơi`/`Đã chốt`/`Chờ`) và tiến độ.
- Đội trưởng: làn của mình chứa điều khiển trò chơi; làn đối thủ chỉ hiển thị tiến độ nhận qua socket.
- Người xem/host: cả 2 làn đều là chế độ xem tiến độ.
- TUG có thêm sợi dây chung phía trên: vị trí dây theo chênh lệch số lần bấm 2 bên.

### 7.2 Từng trò

- **REACTION**: giữ nguyên; làn đối thủ hiện "Chờ đèn xanh"/"Đã bấm".
- **MATH**: 3 phép tính; gửi progress = số ô đã điền; Enter để gửi.
- **TYPING**: hiện cụm từ, input tự chuyển chữ hoa; ký tự đúng tô xanh, sai tô đỏ; gõ xong tự submit; chặn paste; gửi progress = tỷ lệ ký tự đúng.
- **TUG**: nút/bàn phím bấm liên tục trong 12 giây; gửi progress = số lần bấm; hết giờ tự submit điểm.
- **STOP_BAR**: giữ chuột/phím để nạp 0→100 (lặp vòng), thả để chốt; gửi progress = giá trị đang nạp; thả xong gửi sai số; hết giờ tự chốt.

### 7.3 Kết quả

- Danh sách 2 đội trưởng như hiện tại, thêm chỉ số theo trò:
  - REACTION/TYPING: thời gian hoàn thành.
  - MATH: số câu đúng/3.
  - TUG: số lần bấm.
  - STOP_BAR: độ lệch %.
  - Auto-submit hiện thêm "· hết giờ".
- Host bấm "Vào chọn người"/"Vào Ban/Pick" như hiện tại.

## 8. Công bằng và độ trễ

- Cùng một `seed` → cùng đề cho cả 2 người, dễ so sánh trực quan.
- Thắng thua chốt theo `elapsedMs`/điểm client báo (kẹp biên server), không theo thứ tự gói tin đến, nên mạng chậm không bị phạt oan.
- Làn đối thủ luôn trễ khoảng một chiều latency; chỉ để xem, không ảnh hưởng kết quả.
- Không phản chiếu input của đối thủ (tránh lộ đáp án TYPING); chỉ hiện tiến độ/số bước.

## 9. Kiểm thử

- Server:
  - `gamesForContext` lọc đúng: `TYPING` chỉ xuất hiện ở `FIRST_PICK`; các trò còn lại ở cả hai.
  - Ranking: REACTION theo thời gian, MATH/TUG theo điểm, STOP_BAR theo sai số thấp, TYPING theo thời gian + chặn cụm từ sai.
  - Progress clamp (TUG 500, STOP_BAR 100, TYPING 1), chống submit trùng, không phải captain bị chặn.
  - Auto-submit TUG/STOP_BAR khi hết giờ; winner đúng.
  - Hồi quy clan pick, minigame FIRST_PICK/EACH_PICK hiện có.
- Web: build TypeScript, lint, `npm test` toàn bộ.
- Verify trình duyệt nếu dựng được phòng 2 đội: đếm ngược, 2 làn cập nhật, mỗi trò submit được, spectator thấy tiến độ.

## 10. Ngoài phạm vi

- Team mode (nhiều thành viên chơi cùng).
- Chống gian lận tuyệt đối/server-authoritative từng frame.
- Lưu lịch sử tiến độ vào Mongo (chỉ giữ trong RAM của phòng).
- Chỉnh thời lượng/chọn trò trong config phòng (thời lượng cố định theo definition; server bốc ngẫu nhiên, config không hiện danh sách trò).

## 11. File dự kiến

- `packages/shared/src/minigame.ts` (mới), `types.ts`, `events.ts`, `draftEngine.ts`, `index.ts`.
- `apps/server/src/services/room/minigame.ts`, `services/roomService.ts`, `socket/socketHandler.ts`, `dtos/room.ts`, `models/Room.model.ts`.
- `apps/server/test/clanMinigame.test.cjs`.
- `apps/web/src/components/MinigameView.tsx` + `components/minigame/*` (mới).
- `docs/README.md`.

## 12. Kiểm chứng thực tế (2026-10-31)

- Build shared/server/web OK; lint 0 error (16 warning cũ); `npm test` 197/197 pass.
- Lobby: bật Minigame + `Chỉ đầu draft` không hiển thị tên trò nào trong config; server bốc trò khi bắt đầu.
- Trình duyệt (2 tài khoản, 1 làn mỗi đội trưởng):
  - **Giữ thả**: thấy cả 2 làn, mốc 63%, đối thủ cập nhật 43% → 66%, kết quả "Lệch 3%" thắng và "Lệch 100% · hết giờ" cho người không chơi; auto-submit hoạt động.
  - **Toán nhanh**: làn đối thủ cập nhật "Đã điền 1/3", kết quả "2/3 câu đúng" và winner đúng.
  - **Đua gõ**: hiện cụm từ, làn đối thủ cập nhật "Tiến độ gõ 35%", kết quả theo thời gian.
- **Kéo co** chưa chơi trực tiếp trên trình duyệt; logic chấm điểm, clamp 500, auto-submit và kết quả đã được test server + build UI.
