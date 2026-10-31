# Harness quay & sửa video demo

Bộ công cụ cục bộ trong `tools/video/`, dùng Playwright (Chromium) để thao tác và quay lại trang web, rồi sửa video bằng ffmpeg. Mọi thứ nằm trong `node_modules`, không cài gì vào hệ thống.

## Đã cài

| Gói | Vai trò |
| --- | --- |
| `playwright` (devDep) | Điều khiển Chromium, `recordVideo` xuất `.webm` |
| `ffmpeg-static` (devDep) | Nhị phân `ffmpeg.exe` trong `node_modules/ffmpeg-static/` để đổi mã, cắt, ghép |
| Chromium | `C:\Users\<you>\AppData\Local\ms-playwright\` (tải bằng `npx playwright install chromium`) |

Video quay ra **không có âm thanh**; output mặc định ghi vào `recordings/` (đã gitignore).

## Quay

```bash
npm run dev                                   # hoặc npm run dev:web (http://localhost:5000)
npm run video:record -- http://localhost:5000 --name demo --steps tools/video/example-steps.json
```

Cờ: `--name`, `--out <dir>`, `--size 1280x720`, `--hold <ms>`, `--timeout <ms>`, `--headed`, `--no-mp4`, `--help`.
Kịch bản là mảng JSON, mỗi phần tử một hành động: `goto`, `label`, `click`, `dblclick`, `hover`, `fill` (+`text`), `press`, `waitFor` (+`state`), `wait`, `scroll`, `eval`. Chạy `--help` để xem đầy đủ.

Trang React cần vài giây để render sau khi vite tối ưu dependency; nếu frame đầu trắng, tăng `wait` bước đầu hoặc dùng `--hold`.

## Sửa

```bash
# cắt 4s→22s, fade 0.3s, hạ về 720p
npm run video:edit -- --in recordings/demo.mp4 --start 0:04 --end 0:22 --cover 0.3 --height 720 --out clips/demo.mp4

# tua nhanh 1.5x và ghép nhiều clip (khác độ phân giải sẽ tự chuẩn hoá theo clip đầu)
npm run video:edit -- --in clips/a.mp4 --in clips/b.mp4 --rate 1.5 --out recordings/merged.mp4

# cắt nhanh không đổi mã
npm run video:edit -- --in recordings/demo.webm --start 3 --end 12 --copy --out clips/trim.mp4
```

Cờ: `--start` `--end` `--duration` `--rate` `--fps` `--width` `--height` `--size` `--cover` `--color warm|cool|pop|flat` `--audio` `--copy` `--help`.

## Dựng trailer

`tools/video/trailer.cjs` quay một luồng đầy đủ bằng nhiều tài khoản thật: tài khoản đầu là camera (được ghi hình, làm host + đội trưởng 1), các tài khoản còn lại chạy nền không quay.

```bash
npm start                                                     # server + web trên cùng origin :4000
node tools/video/trailer.cjs --mode each --name take-a        # EACH_PICK, minigame mỗi lượt
node tools/video/trailer.cjs --mode first --name take-c       # FIRST_PICK, 1 minigame rồi snake draft
node tools/video/cards.cjs --file tools/video/trailer-cards.json --out recordings/clips
node tools/video/edit.cjs --in recordings/clips/card-intro.mp4 --in recordings/clips/seg-a-login.mp4 \
  --in recordings/clips/card-outro.mp4 --cover 0.35 --out recordings/trailer.mp4
```

Script tự chơi cả 5 minigame (đọc câu đố Toán nhanh, gõ cụm từ Đua gõ, giữ–thả đúng mốc, bấm Kéo co, chờ đèn Phản xạ), bấm pick khi tới lượt, chốt kèo và chọn Tộc/Hệ ở cả 3 đợt. Mỗi lần chạy ghi `recordings/<name>-timeline.json` gồm giây bắt đầu từng cảnh — dùng làm điểm cắt cho `edit.cjs`.

Cần bật "Ngẫu nhiên đồng đều" ở mục Cân bằng lượt chơi, nếu không các tài khoản QA đã vào Top gần đây bị tính là phải nghỉ và nút quay danh sách bị khoá.

Lưu ý:

- Draft chạy tới cùng sẽ tạo một trận FINISHED trong DB mà `apps/server/.env` trỏ tới (hiện là DB kiểm thử). Mã phòng nằm trong log để dọn nếu cần.
- `/api/auth/login` giới hạn 20 lần/15 phút theo IP; một take 6 người tốn 6 lần. Khởi động lại server là xoá được bộ đếm (nó nằm trong RAM).
- Nút chính của app có `animate-start-pulse` nên Playwright không coi là "stable"; script bấm qua DOM khi cần.

Cờ: `--start` `--end` `--duration` `--rate` `--fps` `--width` `--height` `--cover` `--color warm|cool|pop|flat` `--audio` `--copy` `--help`.

### Nhạc nền

Video Playwright không có tiếng, nên trộn BGM ở bước dựng:

```bash
node tools/video/edit.cjs --in recordings/trailer.mp4 \
  --music tmp/bgm/<file>.mp3 --music-fade-out 3.5 --out recordings/trailer-bgm.mp4
```

`--music` tự đo LUFS của bản nhạc rồi cân về -16 (đổi bằng `--music-target`), lặp vô hạn nếu ngắn hơn video, fade mở 1s / fade kết 2s (`--music-fade-in`, `--music-fade-out`), và giới hạn peak -0.05 dBFS nên không vỡ tiếng. `--music-start <giây>` bỏ qua đoạn intro tĩnh. Nếu bản nhạc ngắn hơn video, chỉnh `--music-fade-out` dài hơn phần chênh để không nghe thấy điểm lặp.

## Ghi chú

- `--audio` chỉ dùng cho footage có tiếng; áp vào video Playwright sẽ lỗi vì không có stream audio.
- `--copy` bỏ qua mọi tuỳ chọn đổi mã; chỉ cắt theo keyframe nên điểm cắt có thể lệch chút.
- Muốn GIF/ảnh động: `node_modules/ffmpeg-static/ffmpeg.exe -ss 3 -t 6 -i recordings/demo.mp4 -vf "fps=12,scale=480:-1:flags=lanczos" out.gif`.
