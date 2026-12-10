# Bản chia tiền tham khảo — đợt tinh chỉnh UI

Ngày tạo: 2026-12-10. Nối tiếp `docs/format-stats-bet-payment-plan.md` (mục payment đã merge vào `feat/format-stats-bet-payment`, commit `425bc5b`→`6cbd669`). Branch hiện tại vẫn chưa push/merge nên làm tiếp trên branch này, không mở branch mới.

## 1. Sáu yêu cầu

1. Danh sách trận → **dropdown** sắp xếp mới nhất, có ô tìm kiếm.
2. **Bet đầu người (B)** nhập theo **% của T** thay vì nhập tiền, mặc định **10%**; vẫn thấy số tiền tương ứng.
3. B đầu người: **liệt kê đầy đủ người bet** — bet thua hiện % tương ứng, bet thắng/hòa hiện **0%**.
4. Thêm khối **ngoại lệ**: tên + % hoặc tiền, **chọn hướng** (nộp thêm / nhận ra); **cấu hình tính toán đổi thành chip kéo thả** — thứ tự trái→phải là **thứ tự các bước tính**, bỏ select `paymentOrder`.
5. **Dán ảnh QR** và ảnh đi theo link chia sẻ.
6. ** Highlight sáng** hàng mà người xem hiện tại nằm trong nhóm đó.

## 2. Quyết định đã chốt (hỏi trực tiếp 2026-12-10)

| Câu | Trả lời |
|---|---|
| Chip kéo thả áp dụng cho phần nào | **Thứ tự các bước tính**: `[Bet] [Hạng] [Ngoại lệ]` — kéo đổi vị trí là đổi thứ tự trích tiền, thay luôn select 3 chế độ |
| % B tính trên gì, mặc định bao nhiêu | **% của T, mặc định 5%** và **chỉnh được trong cấu hình Chia tiền** (theo từng thể thức) |
| Ngoại lệ một chiều hay hai chiều | **Cả hai chiều**, từng dòng tự chọn nộp thêm / nhận ra |
| Tiến độ | **Chia 2 đợt, duyệt từng đợt** — Đợt A = mục 1·2·3, Đợt B = mục 4·5·6 |

## 3. Đợt A — dropdown trận, B theo %, danh sách người bet

### 3.1 Payload (đã làm theo hướng gọn hơn kế hoạch ban đầu)

Không thêm trường `betUnitPercent` riêng vào payload. % bet đầu người là **một phần của luật chia tiền**: `PaymentFormatRules.betUnitPercent: number` (0–100, một chữ số thập phân, mặc định `BET_UNIT_PERCENT_DEFAULT = 5`). Hệ quả:

- Cấu hình admin theo thể thức (`spinConfigService` → `paymentRules.<FORMAT>.betUnitPercent`), preset phòng (`dtos/roomPreset.ts`), schema Mongo (`PaymentRules.schema.ts`) và snapshot trận đều mang % này mà không cần migration — dữ liệu cũ thiếu trường thì `normalizePaymentRules` điền 5.
- `betUnit` **vẫn là nguồn sự thật** cho engine; `buildPaymentBreakdown` không đổi đầu vào. UI tính `betUnit = round(pot × rules.betUnitPercent / 100)` mỗi lần đổi % hoặc đổi T.
- `sanitizePaymentSheetPayload` chỉ suy tiền từ % khi request thực sự gửi kèm `%`; sheet cũ có `betUnit = 0` (chưa có kèo) giữ nguyên 0, không bị biến thành 5% của T.
- `betUnitPercentOf(payload)` dùng cho hiển thị: ưu tiên suy từ tiền khi `pot > 0 && betUnit > 0` (link cũ vẫn hiện đúng % thật đã dùng), T trống thì lấy `rules.betUnitPercent`.

### 3.2 Dropdown trận

- Nguồn dữ liệu: `/api/rooms/history?page=1&limit=100` — server đã sort theo `matchSummary.finishedAt` giảm sẵn, không cần đổi API; UI vẫn sort lại một lần nữa cho chắc.
- Combobox tự dựng trong `PaymentCalculatorView` (`MatchDropdown`, không có component dùng chung nào trong app): nút trigger + panel `absolute` `z-30`, ô tìm kiếm trên đầu panel, đóng theo click-outside và `Escape`, điều hướng phím lên/xuống/Enter, dòng đang trỏ được `scrollIntoView`.
- Lọc theo: mã trận, tên đội, ngày `dd/mm/yyyy`; so khớp **bỏ dấu tiếng Việt** (`foldText` hạ chữ hoa trước rồi mới thay `đ → d`, nên gõ "doi" vẫn ra "Đội A").
- Panel cao tối đa `max-h-72` rồi scroll trong danh sách.
- **Giữ** ô nhập mã trận thủ công bên trên dropdown làm lối tắt cho trận cũ nằm ngoài 100 trận gần nhất.

### 3.3 Khối B theo %

- `PercentField` (step 0.5, kẹp 0–100) thay ô nhập tiền; dòng hint in số tiền tương ứng và ghi rõ % mặc định lấy từ cấu hình Chia tiền.
- Đổi % → tính lại `betUnit`; đổi T → giữ nguyên % và tính lại `betUnit`.

### 3.4 Danh sách người bet

Engine trả thêm `breakdown.bettorRows` — **mọi** người bet (không chỉ người thua), người phải nộp xếp trước, cùng mức nộp thì theo hạng:

| Cột | Nội dung |
|---|---|
| Người bet | tên |
| Đặt vào | đội nào + hạng |
| Kèo | thắng / thua / hòa (từ `betOutcome` của đội đó) |
| % | thua → % của T đang áp dụng; thắng/hòa → `0%` |
| Nộp | thua → `betUnit`; thắng/hòa → `0` |

Kèo thắng/hòa render xám nhạt, kèo thua nền hổ phách; không thêm hover làm dịch nội dung.

**Cập nhật 2026-12-11 (docs/bet-series-rank-and-admin-override-plan.md):** hạng để áp % của đội là
`seriesRank` — hạng chung cuộc theo điểm series, **không** cộng điểm chấp; điểm chấp và
`betOverride` của admin chỉ còn quyết định cột `betOutcome` dành cho người bet. Dòng "đội nào + hạng"
ở bảng người bet vẫn là hạng kèo vì nó giải thích vì sao kèo đó thắng/thua.

### 3.5 Test đợt A

`paymentRules.test.cjs` thêm 7 case: mặc định 5% cho cả ba thể thức, % rác (120 / -3 / 'nope') quay về mặc định và 7.55 → 7.6, sanitize chỉ suy tiền khi có %, suy % hiển thị từ tiền đã lưu, `bettorRows` đủ người thắng kèo 0% và đúng thứ tự, config admin lưu % một chữ số + từ chối ngoài 0–100, `buildInitialConfig` thừa kế % từ admin.

## 4. Đợt B — chip bước tính, ngoại lệ, QR, highlight

### 4.1 Mô hình tính mới (đã ship)

`PaymentFormatRules` thêm `calcSteps: CalcStep[]` với `CalcStep = 'BET' | 'RANK' | 'EXCEPTION'` và cờ `betInPot: boolean`. Vì `RANK_FIRST` và `SEPARATE` khác nhau ở **cách bet hòa vào T** chứ không chỉ ở thứ tự, bộ trạng thái là (thứ tự chip, `betInPot`), còn `paymentOrder` chỉ còn là nhãn suy ra (`paymentOrderFromPlan`) cho dữ liệu cũ.

| Cũ | Chip mặc định | `betInPot` |
|---|---|---|
| `BET_FIRST` | `['BET', 'EXCEPTION', 'RANK']` | `true` |
| `RANK_FIRST` | `['EXCEPTION', 'RANK', 'BET']` | `true` (trừ ngược bet vào đội đang nộp) |
| `SEPARATE` | `['EXCEPTION', 'RANK', 'BET']` | `false` (bet cộng ngoài T) |

Chip `EXCEPTION` đứng trước `RANK` ở cả ba mẫu để tiền nộp thêm/nhận bù trừ straight vào phần đang chia; dữ liệu cũ không có ngoại lệ nên số tiền không đổi. Engine: `rankPool = T − (BET trước RANK && betInPot ? betPool : 0) − (EXCEPTION trước RANK ? net : 0)`, `collected = teamTotal + betPool + net`.

Ba trường phải đi cùng nhau, nên `withPaymentOrder()` ghi cả ba, `normalizePaymentRules()` tự vá bộ chip/cờ bet rồi suy lại `paymentOrder`, và `spinConfigService.parsePaymentRules` từ chối chip thiếu bước hoặc trùng bước (`Thứ tự bước tính <FORMAT> không hợp lệ`). Sheet cũ không có `calcSteps` → engine suy từ `paymentOrder`, không migrate DB.

UI: `CalcStepChips` kéo thả HTML5 + phím ArrowLeft/ArrowRight, bấm chip Bet để đổi `trong T ⇄ cộng ngoài T` (chip chuyển hổ phách khi ở ngoài T).

### 4.2 Ngoại lệ (đã ship)

`PaymentSheetPayload.exceptions?: { displayName, mode: 'PERCENT' | 'AMOUNT', value, direction: 'IN' | 'OUT' }[]`, trần `SHEET_EXCEPTION_LIMIT = 20` dòng; `PERCENT` tính trên `pot`, `AMOUNT` là tiền tuyệt đối; `IN` cộng vào tổng thu, `OUT` trừ ra. `normalizeExceptions` bỏ dòng rác (thiếu tên, tiền ≤ 0, hướng/mode sai) thay vì làm hỏng cả bảng, và kẹp theo `SHEET_AMOUNT_LIMIT`.

Vị trí chip quyết định cách tiền ngoại lệ hòa vào T: trước `RANK` thì đội nhẹ gánh (IN) hoặc gánh thêm (OUT) và bảng vẫn khớp T; sau `RANK` thì số dư nằm ngoài T, thể hiện bằng dòng "Dư ngoài T" (trước đây chỉ có "Chưa phân bổ" cho chiều dương).

### 4.3 QR

- Dán (Ctrl+V vào ô), kéo thả tệp hoặc bấm "Chọn tệp ảnh" → `FileReader` thành data URL, chỉ chấp nhận `image/png|jpeg|webp`, trần **400KB** (`SHEET_QR_LIMIT`) vì body Express giới hạn 1MB.
- Lưu trong payload (`qr`), sanitize whitelist (`SHEET_QR_PATTERN`), chỉ hiện trong bản chia sẻ (`showQr={!!shareCode}`) kèm "Copy ảnh" và "Tải ảnh"; chú thích nội dung chuyển khoản = `Chia <mã trận>`.
- Ảnh quá trần hoặc sai định dạng → toast báo lỗi rõ, không im lặng cắt.

### 4.4 Highlight người xem (đã ship)

- **Không thêm `userId` vào payload**: test whitelist khóa rằng bản chia sẻ không chứa `userId`/`email`/`token`, nên client chỉ so khớp theo tên đã bỏ dấu + gom khoảng trắng (`viewerKeysOf` từ `user.displayName` và `user.username`) với tên hiển thị trong bảng.
- Hàng khớp: nền `brand-500/10` + vạch trái 3px màu brand (khai rgba tường minh vì Tailwind dự án chỉ định nghĩa `brand-50/500/600/700`), kèm nhãn `bạn`; khối "Cách tính chi tiết" có mục "Bạn trong bảng này" liệt kê từng dòng (Theo hạng · đội, Bet thua · đội, Ngoại lệ) và chênh lệch cuối.
- Khách lạ hoặc người không có trong bảng → không sáng dòng nào.
- Hạn chế ghi ngay trong UI: trùng tên thì cả hai dòng cùng sáng.

## 5. Rủi ro

- Đổi payload (`rules.betUnitPercent`, `exceptions`, `calcSteps`, `betInPot`, `qr`) làm **link cũ vẫn phải đọc được** — mọi trường mới đều tùy chọn hoặc có giá trị mặc định suy từ `paymentOrder`; không migrate. Test khóa bằng cách so số tiền, các dòng giải thích và `checks` giữa luật không chip và luật có chip tường minh cho cả ba chế độ.
- `qr` data URL làm payload phình to: trần 400KB + doc Mongo 16MB vẫn an toàn, nhưng `/api/payment-sheets` public đọc sẽ trả ảnh mỗi lượt xem → đã có `no-store`, cân nhắc gzip.
- Kéo thả chip phải giữ được kết quả tiền không đổi khi chỉ đổi thứ tự hiển thị, nên test khóa từng tổ hợp `calcSteps` với số tiền cụ thể.
- Highlight chỉ dựa vào tên nên dễ dương tính giả với tên trùng; chấp nhận vì payload không được phép chứa `userId`.
- Bộ ba (`paymentOrder`, `calcSteps`, `betInPot`) lệch nhau là đổi tiền thật — `normalizePaymentRules` tự vá, `spinConfigService` chặn khi admin gửi chip rác, và UI admin chỉ gửi `paymentOrder` nên luôn đi qua `withPaymentOrder`.

## 6. Trạng thái

**Đợt A (mục 1·2·3) đã xong.** `npm test` 403 pass / 0 fail, `npm run lint` 0 lỗi (16 cảnh báo `react-hooks/exhaustive-deps` cũ).

Kiểm chứng bằng Playwright trên server local (`tmp/harness/qa-payment-sheet-a.cjs`, `tmp/harness/qa-bettor-shot.cjs`, ảnh trong `tmp/harness/`):

- Dropdown hiện 56 trận, dòng đầu là `QASOLO1 9/12/2026` (mới nhất trước), lọc "doi" ra đúng 7 trận có đội "Đội A/B/C/D".
- Chọn `QASOLO1` → ô B hiện `5` (mặc định từ cấu hình), nhập T = 1.000.000 → B = 50.000; đổi B sang 12% → 120.000 và "4 người bet thua × 120.000 = 480.000", T vẫn giữ 1.000.000.
- Bảng người bet của `QADUO1`: 3 dòng thua kèo nền hổ phách `5% / 100.000`, 1 dòng thắng kèo xám `0% / 0`.

**Đợt B (mục 4·5·6) đã xong.** `npm test` 418 pass / 0 fail (riêng `paymentRules.test.cjs` 50 case), `npm run lint` 0 lỗi (16 cảnh báo `react-hooks/exhaustive-deps` cũ).

Kiểm chứng bằng Playwright trên server local (`tmp/harness/qa-payment-sheet-b.cjs`, `qa-payment-sheet-b-close2.cjs`, `qa-payment-sheet-b-share.cjs`; ảnh `10-…`→`17-…`, `b*`, `c*`, `d*` và nhật ký `qb-b-checks.json`):

- `QADUO1` (RANK_FIRST) hiện chip `1. Ngoại lệ › 2. Chia theo hạng › 3. Bet thua [trong T]`; bấm chip Bet → nhãn đổi thành `ngoài T`, chip chuyển hổ phách và dòng tính thành "B = 4 người × 50.000 = 200.000 (cộng ngoài T)".
- Kéo chip Bet ra sau "Chia theo hạng" và đẩy "Ngoại lệ" bằng phím mũi tên đều đổi đúng thứ tự; `T = 2.000.000` vẫn cân: `Đội nhận 1.750.000 + Bet thua 300.000 − Ngoại lệ 50.000 = Tổng thu thực tế 2.000.000`.
- Hai dòng ngoại lệ (Mạnh 5% IN, Xoăn 150.000 OUT) → ô "NGOẠI LỆ RÒNG −50.000", bảng ngoại lệ `+100.000 / −150.000`, và lời giải thích đổi vị trí theo chip (đứng trước thì là bước 1–2, đứng sau thì là bước cuối).
- Ảnh QR nạp từ tệp hiện ô preview 348×348 trong trình soạn, đi qua sanitize, và hiện trong link chia sẻ kèm "Copy ảnh"/"Tải ảnh" + nội dung `Chia QADUO1`; khách lạ vẫn thấy QR nhưng không thấy khối "Bạn trong bảng này".
- Đăng nhập `qa.fmt05` (QA Nova): trận `QADUO1` sáng đúng hàng "Đội C · bạn" với `Theo hạng · Đội C nộp 102.500`; trận `QASOLO1` sau khi đổi chip và thêm ngoại lệ sáng 2 hàng (đội + người bet) và khối "Bạn trong bảng này" tổng hợp `Chênh lệch: nộp 237.775`. Console không có lỗi.

**Đợt C (ô % ⇄ tiền + gợi ý tài khoản + highlight theo id) đã xong.** `npm test` 431 pass / 0 fail (thêm `userSuggest.test.cjs` và 8 case trong `paymentRules.test.cjs`), `npm run lint` 0 lỗi (17 cảnh báo `react-hooks/exhaustive-deps` cũ, trong đó 1 case chủ đích ở `PaymentCalculatorView.tsx:1159` vì whoami chỉ gọi lại khi đổi `shareCode`/`user?.id`).

Kiểm chứng bằng Playwright (`tmp/harness/qa-payment-sheet-c.cjs` → `qc-checks.json` 14/14 OK, `qa-payment-sheet-c-close.cjs` → ảnh `cc1`–`cc5`), tài khoản `qa.fmt05`/`qa.fmt06`, mã chia sẻ `K59ZRASSMWHWTRQP9U5H8BXZ`:

- `T = 1.000.000`: gõ `% = 12,5` → ô `₫` ra `125.000`; gõ `₫ = 300.000` → ô `%` ra `30`. `% = 120` bị kẹp về `100`. Chưa nhập T thì ô `%` mờ và có dòng "Chưa nhập tổng tiền T nên ô % chưa ra tiền".
- Gõ `meName` vào ô tên → danh sách gợi ý nổi đè khối kế tiếp, chọn xong hiện nhãn "đã gắn tài khoản" (icon `UserCheck`); sửa tên thì mất gắn, chọn lại thì gắn lại; dòng gõ tay không có id.
- `GET /:shareCode` (khách lạ) không chứa chuỗi `userId` lẫn id hex; `GET /me` của chủ bảng thì trả `userId` cho dòng đã gắn (`6b19dbf992a0f7e0c22faf69`).
- Dòng ngoại lệ tên `Khách lạ T100` **mang id của qa.fmt05** nhưng không trùng tên nào: qa.fmt05 vào link thì dòng đó sáng, qa.fmt06 vào thì tối — điều ghép tên không làm được.

**Đợt D (dải chip cuộn) đã xong.** `npm test` 431 pass / 0 fail (không đổi — thuần UI), `npm run lint` 0 lỗi / 17 warning cũ, harness `qa-payment-sheet-d.cjs` 14/14 OK, console sạch.

- Dải 6 chip portal ra `body`, `fixed left-3 top-1/2 -translate-y-1/2 z-40 hidden xl:block`; icon-only 46px từ 1280px, có nhãn 155px từ 1440px. Khe hở tới cột nội dung: 103px @1280, 104px @1500.
- Ảnh thật: `dr1-1280-icon-only.png` (dải mảnh, không che gì), `dr2-1500-labels.png` (chip đầu sáng brand), `dr3-active-exceptions.png` (cuộn tới giữa, chip "Ngoại lệ" sáng và tiêu đề khối nằm ngay dưới header sticky).
- Đã bắt và sửa hai lỗi thật trước khi chốt: dòng dò 25% viewport nhảy cóc qua khối ngắn, và `rootMargin: '-110px 0px -110px 0px'` tạo dải cao chứ không phải đường nên khối cuối không bao giờ sáng.

**Đợt E (kho link chia sẻ + admin) đã xong.** `npm test` 443 pass / 0 fail (thêm `paymentSheetList.test.cjs` 12 case), `npm run lint` 0 lỗi / 17 warning cũ. Harness `tmp/harness/qa-payment-sheet-e.cjs` → **49/49 PASS, 0 lỗi console** (`qe-checks.json`), ảnh `e1-owner-update.png`, `e2-rename-open.png`, `e2b-library-user.png`, `e3-copy-only.png`, `e4-admin-library.png`.

- Chủ bảng lưu lần nữa trên cùng trận: POST trả **200** chứ không 201, `reused true`, **vẫn đúng một mã chia sẻ** (`MUQ4E699GLT8CY2AYNPQ6P56`), `pot` ghi đè 0 → 3.500.000 và đọc lại link public ra đúng số mới. Nút "Cập nhật link" cạnh ô link để luồng này nhìn thấy được.
- Người khác (`qa.fmt06`) lưu cùng trận: nhận lại link của chủ với `canEdit false`, nội dung chủ **không bị đụng**, bản trả không có `userId`; PUT/DELETE → **403**. UI chỉ hiện dòng "chỉ copy được" và ẩn hẳn nút cập nhật.
- Kho link: tìm `QAVAR09` ra đúng 1 dòng của mình; đổi tên tại chỗ bằng icon bút → server lưu "Bảng QA đổi tên"; `limit=1` trả 1 dòng và `totalPages = ceil(total/limit)`; tìm theo `12/2026` có kết quả, `01/2030` ra 0, chuỗi regex rác `(abc` vẫn 200.
- Quyền riêng tư giữ nguyên: dòng danh sách **không mang payload**; body public không chứa `userId`, không có id hex 24 ký tự, không có `ownerId`.
- Admin: thấy bảng của người khác kèm tên chủ ("QA Nova", "Nghĩa Nhỏ") và `canEdit true` (cờ `adminActor` vì actor admin không có id); đổi tên hộ không sửa payload; đổi link ra mã mới thì **link cũ chết ngay (404)**; xóa xong biến khỏi danh sách.
- Số liệu cũ trong QA DB: còn 8 link cùng mã `QADUO1` do seed và các lần lưu trước khi có luật "mỗi trận một link". Luật chỉ ràng buộc lượt lưu mới, và `findOne({ roomCode }).sort({ updatedAt: -1 })` nên bản mới nhất thắng — không cần dọn.

**Bổ sung sau Đợt E (yêu cầu ngày 10/12): kho link hiện cả khi chưa chọn trận.** `libraryBlock`
một instance duy nhất, render ở trạng thái "Chọn trận đã kết thúc" lẫn cuối bảng đang soạn;
`Pagination` tự ẩn khi `totalPages <= 1` nên 10 bảng đầu không hiện dải trang. Harness
`tmp/harness/qa-payment-sheet-f.cjs` → **10/10 PASS, 0 lỗi console**, ảnh `f2-empty-full.png`
(kho 10 bảng ngay dưới ô chọn trận), `f3-empty-search.png` (tìm rác → "Không có bảng nào khớp"),
`f4-after-open-share.png` (bấm "Mở" từ trạng thái chưa chọn trận vẫn vào đúng link chia sẻ và kho link ẩn).

**Kho link thành của chung (chốt 2026-12-10): mọi người dùng đã đăng nhập thấy link của tất cả,
kèm tên chủ, mặc định "Tất cả" + chip "Của tôi".** Harness `qa-payment-sheet-f.cjs` chạy lại →
**25/25 PASS, 0 lỗi console** (`qf-checks.json`), ảnh `f5-scope-all.png` (dòng `QAVAR01 · Nghĩa Nhỏ`
chỉ có Mở/Copy, không có bút chì/Đổi link/Xóa) và `f6-scope-mine.png` (10 bảng, mất dòng người khác).
Ràng buộc còn giữ: `requireAuth` (khách lạ không liệt kê được), dòng không mang `payload`/`ownerId`,
`canEdit` chỉ chủ, nên "xem được" ở đây là xem danh sách chứ không sửa được link của nhau.

**Đợt F (ẩn nav Quản trị, limiter kho link, nhãn, xuất bảng) đã xong.** `npm test` **452 pass / 0 fail**
(thêm 9 case `paymentSheetToText` trong `paymentRules.test.cjs`), `npm run lint` 0 lỗi / 17 warning cũ.
Harness `tmp/harness/qa-payment-sheet-g.cjs` → **28/28 PASS, 0 lỗi console** (`qg-checks.json`), ảnh
`fg1-guest-nav.png`, `fg2-user-nav.png`, `fg3-editor-export.png`, `fg4-export.png` (chính file PNG tải về),
`fg5-share-view.png`.

- F1: khách chưa đăng nhập còn **5** mục điều hướng và không có nút "Quản trị"; `qa.fmt05` đăng nhập vẫn đủ **6**.
- F2: 75 lượt gọi `GET /api/payment-sheets` liên tục → **429 từ lượt 59**, kèm `Retry-After: 35` và
  thông báo tiếng Việt; `GET /api/admin/payment-sheets` vẫn **200** trong cùng cửa sổ (route admin cố ý không gắn).
- F3: dòng "Bản tính tham khảo — không phải giao dịch, chỉ để cả bàn đối chiếu số." hiện đầu khối kết quả
  ở cả trình soạn lẫn link chia sẻ, và nằm **trong** ảnh xuất ra.
- F4: `paymentSheetToText` → clipboard bắt đầu bằng `BẢNG CHIA TIỀN THAM KHẢO · QASOLO1`, có `CÁCH TÍNH`,
  dòng `Đội nhận … tổng thu …`, không chứa `userId`. "Tải ảnh PNG" sinh file `chia-QASOLO1.png`
  **450.510 bytes**, đúng magic `89504e470d0a1a0a`, `pixelRatio: 2` nên chữ nét; "Copy ảnh" vào clipboard
  dạng `image/png` thật (Chromium local). PROD chạy HTTP nên cả ba nút đều kiểm tra
  `navigator.clipboard`/`ClipboardItem` trước và báo toast hướng dẫn thay vì ném lỗi.
- Khối chụp là `#sheet-result-body` (con của `#sheet-result`): hàng nút nằm ngoài ảnh nhưng vẫn thuộc
  mục cuộn "Kết quả & cách tính" của dải chip, nên bấm chip không bị header che mất nút.

## 7. Đợt C/D/E — ngoại lệ hai chiều, dải chip cuộn, kho link chia sẻ

Ba yêu cầu mới (2026-12-10), tách theo mức rủi ro vì Đợt C/D chỉ đụng UI còn Đợt E đụng DB + API + admin.

### 7.1 Quyết định đã chốt

- Dòng ngoại lệ: **hai ô `%` ⇄ `Số tiền`**, ô gõ cuối là chuẩn; đổi T thì ô còn lại tính lại theo ô chuẩn.
- Gợi ý người cho dòng ngoại lệ: tìm trong **tài khoản hệ thống**, không giới hạn người của trận đang mở.
- Dải chip cuộn bên trái: **ẩn hẳn** dưới breakpoint `xl`.
- Link chia sẻ: **vĩnh viễn** (UI chưa từng gửi `expiresInDays`, nên giữ nguyên và bỏ hẳn khái niệm hạn), **mỗi trận đúng 1 link**; người khác bấm "Lưu & lấy link" thì **dùng lại link đã có**, chỉ **chủ link hoặc admin** sửa được payload; admin **xem/sửa/xóa** mọi bảng; danh sách trong trang Chia tiền hiển thị **mọi bảng public**; link cũ trùng trận **giữ nguyên**, ràng buộc 1-link chỉ áp dụng cho link tạo mới.

### 7.2 Đợt C — ô ngoại lệ hai chiều + combobox người (đã ship 2026-12-10)

- Bỏ `select` mode. Mỗi dòng: tên (combobox) · `%` · `₫` · hướng · preview = tiền · xóa.
  - Ô nào vừa gõ là chuẩn (`mode` chuyển theo ô đó), ô kia chỉ hiển thị suy ra → không round-trip nên không lệch làm tròn.
  - Helper mới trong `paymentRules.ts`: `percentFromPotAmount(pot, amount)` (kẹp 0–100, `pot = 0` trả 0 để ô % không nhảy lung tung) và `exceptionAmountOf(row, pot)` (% thì quy theo T, tiền thì giữ nguyên).
- Engine tính **không đổi**: `normalizeExceptions` vẫn đọc `{mode, value}`; payload cũ giữ nguyên → link cũ an toàn.
- Combobox: `GET /api/users/suggest?q=` — `requireAuth` + `suggestLimiter` 60/phút, `q` tối thiểu 2 ký tự, trả **tối đa 10** `{ userId, displayName }` (không email, không điểm, không liệt kê toàn bộ). Khớp **không phân biệt dấu** và chấp cả `username`: `userSuggestService.buildFoldedRegex` nở mỗi chữ cái thành lớp ký tự có dấu, nối token bằng `\s+`, escape mọi metacharacter.
- `UnitCell` dùng class `.no-spin` (thêm ở `index.css`): mũi tên tăng/giảm của Chromium đè lên chữ số phải trong ô hẹp.
- Gợi ý nổi bằng `absolute z-30` trên khối kế tiếp; điều hướng bàn phím ArrowUp/Down + Enter/Escape, chọn bằng `onMouseDown` + `preventDefault` để không mất blur trước.

### 7.3 Đợt D — dải chip cuộn (`SheetSectionRail`) (đã ship 2026-12-10)

- `createPortal` vào `document.body`, `fixed left-3 top-1/2 -translate-y-1/2 z-40 hidden xl:block`
  — **không** thêm padding cho nội dung. Đã kiểm chứng: ẩn `nav` đi thì `#sheet-pot` vẫn
  `{x:271, w:958}` y hệt.
- 6 mục: Tổng tiền & bet · Thứ tự bước tính · Ngoại lệ · Ảnh QR · Kết quả & cách tính · Link chia sẻ.
  Chỉ hiện khi đang soạn (`payload && !shareCode`) và có ≥ 3 mục, nên bản chia sẻ không có dải.
- Neo = `id` + `scroll-mt-24` (96px) đặt trên khối có sẵn; `ExceptionsEditor`, `QrUploader`,
  `BreakdownPanel` được bọc bằng `div` vì không muốn thêm prop vào component.
- **Dải dò là một dòng cố định ở 110px**, không phải tỷ lệ viewport: dòng phải lớn hơn
  `scroll-mt-24` để khối vừa nhảy tới đã được tính là "đang đọc", và không được sâu tới mức
  khối ngắn (chip thứ tự ~90px) bị nhảy cóc. Bản 25% viewport ban đầu dính đúng lỗi này.
- `IntersectionObserver` (`rootMargin: '-110px 0px -110px 0px'`) **không đủ một mình**: dải đó cao
  chứ không phải đường nên khối dừng ở 111–890px không bắn callback. Giữ IO làm trigger cho
  đổi layout (thêm dòng ngoại lệ, nạp QR) và thêm scroll listener rAF-throttle để chọn khối.
- Khối cuối không bao giờ chạm dòng dò vì trang hết chỗ cuộn → khi ở đáy trang, sáng mục cuối.
- Nhãn chỉ hiện từ **1440px** (`min-[1440px]:inline`), dưới mức đó dải icon-only 46px + tooltip
  `title`. Lý do: ở 1280 cột nội dung `max-w-5xl` chỉ chừa 128px lề, dải có nhãn (155px) sẽ đè.
- Harness `tmp/harness/qa-payment-sheet-d.cjs` → `qd-checks.json` 14/14 OK, ảnh
  `dr1-1280-icon-only`, `dr2-1500-labels`, `dr3-active-exceptions`, `dr4-after-click`,
  `dr5-share-no-rail`; console sạch.

### 7.4 Đợt E — kho link chia sẻ + admin (đã ship 2026-12-10)

- **DB**: thêm cột `roomCode` (uppercase, `default: undefined`, `index: true` nhưng **không unique**)
  suy từ `payload.roomCode` lúc create/update — khai ở **cả interface lẫn schema** như bài học
  `exceptionUserIds`. Không bật unique vì dữ liệu cũ đã có trận nhiều link nên `createIndex` sẽ fail.
- **1 trận = 1 link (tầng service, `create`)**: nếu `payload.roomCode` đã có link còn sống thì
  **không tạo link thứ hai**. Chủ cũ lưu lại → **ghi đè payload/title lên đúng link đó**
  (`reused: true, canEdit: true`) nên link vĩnh viễn luôn phản ánh bản tính mới nhất; người khác lưu
  → trả link của chủ (`reused: true, canEdit: false`), **không ghi đè** và không nhận id ngoại lệ.
  Trần `MAX_SHEETS_PER_OWNER = 50` kiểm tra **sau** bước dùng lại để không chặn oan.
- **API user**: `GET /api/payment-sheets?page&limit&q&scope` — phân trang server-side, `updatedAt` mới
  nhất trước, `limit` kẹp 1–100 (mặc định 20). `q` khớp mã trận / tiêu đề, hoặc khoảng `createdAt`
  khi chuỗi ra ngày (`10/12/2026`, `2026-12-10`, `1/2/26`, `12/2026` = cả tháng; chuỗi trần
  `2026`/`12` cố ý **không** nhận vì trùng mã trận). **Mặc định là kho chung của mọi người dùng đã
  đăng nhập** (chốt 2026-12-10: "mình muốn ai cũng xem được"), `scope=mine` để lọc về bảng của mình;
  vẫn `requireAuth` nên khách lạ không liệt kê được. Mỗi dòng chỉ siêu dữ liệu (`toListItem` không
  phát ra `payload`, `ownerId`, `exceptionUserIds` — có test chặn) và mang `ownerName` để phân biệt
  link của ai; `canEdit` vẫn chỉ bật cho chủ nên dòng của người khác chỉ có Mở/Copy.
- **PUT/rotate/delete**: `findForActor(shareCode, actor)` → 404 nếu không có, 403
  "Chỉ chủ link hoặc admin sửa được bảng này". `Actor = { id, isAdmin? }`; route user truyền
  `{ id: user.id }`, route admin truyền hằng số `{ id: '', isAdmin: true }`.
- **API admin** (`/api/admin/payment-sheets`, nối vào `adminRouter` nên thừa hưởng `requireAdmin`):
  `GET` (mọi bảng + `ownerName` qua `ownerNamesOf`, `asAdmin: true` để `canEdit` bật cho dòng của
  người khác — thiếu cờ này là khối quản trị ẩn hết nút sửa), `PUT` (title và/hoặc payload),
  `POST /:shareCode/rotate`, `DELETE`.
- **UI**: `components/SheetsLibrary.tsx` dùng chung cho hai nơi — search debounce 300ms, phân trang
  bằng `Pagination`, mỗi dòng `Mở · Copy · đổi tên (bút chì) · Đổi link · Xóa`, chỉ hiện nút ghi khi
  `canEdit`. Khối `#sheet-library` ("Kho link chia sẻ") nằm cuối trang Chia tiền **và cả khi chưa chọn
  trận** — cùng một `libraryBlock` nên hai vị trí không thể lệch nhau; người chơi mở lại tab là thấy
  link cũ mà chưa cần nạp trận. `scopeToggle` thêm hai chip **Tất cả / Của tôi** (mặc định Tất cả) và
  hiện tên chủ ngay trên dòng của người khác; bản chia sẻ (`shareCode`) vẫn ẩn kho link. Admin nằm ở
  **khối 2 của tab "Chia tiền"** (`AdminPaymentTab`) với `showOwner` hiện tên chủ trên **mọi** dòng.
- **Sửa link từ danh sách**: bút chì đổi `title` tại chỗ (PUT chỉ gửi `{ title }`, payload giữ
  nguyên). Nội dung tiền thì chủ bảng sửa ở màn hình tính rồi bấm **"Cập nhật link"** — nút mới
  cạnh Copy, gọi lại `POST` để gặp nhánh ghi đè.
- Mốc thời gian trong bảng tự dựng chuỗi `dd/MM/yyyy HH:mm` vì `toLocaleString('vi-VN')` nối giờ
  và ngày dính liền (`20:4310/12/2026`), khó đọc.
- **Chưa làm (có chủ đích)**: backfill `roomCode` cho doc cũ (route `update` và fallback
  `deriveRoomCode(payload)` trong `toListItem` đã đủ để danh sách/Admin hiện mã; doc cũ không có
  `roomCode` thì không bị ràng buộc 1-link chặn khi tạo mới). Script backfill chỉ cần khi muốn
  tìm doc cũ theo cột `roomCode`.
- Checklist PROD sau deploy: thử tạo link cho trận đã có link (mong `reused: true`), thử chủ bảng
  bấm "Cập nhật link" rồi mở lại public xem số mới, thử admin đổi tên/đổi link/xóa bảng của người
  khác, xác nhận Mongo **không** có unique index mới trên `roomCode`.

### 7.5 Đợt C bổ sung — id người dùng để highlight chính xác (đã ship, chốt: đối chiếu phía server)

Không đưa `userId` vào payload chia sẻ (link public không đăng nhập vẫn sạch id, test whitelist ở `paymentRules.test.cjs` giữ nguyên). Thay vào đó server tự trả "bạn là ai trong bảng này":

- `PaymentExceptionInput.userId?` — id ObjectId 24 hex, chỉ sống ở phía nhập liệu. `sanitizePaymentSheetPayload` vẫn qua `stripSheetExceptionIds`, còn `sanitizeSheetExceptionIds` trả mảng id **thẳng hàng** với `payload.exceptions` (phần tử `null` = dòng gõ tay), chịu cùng trần 20 dòng.
- `PaymentSheetModel.exceptionUserIds: { type: [String], default: undefined }` — **phải khai ở cả interface lẫn schema**: Missing schema path làm Mongoose âm thầm bỏ field, `/me` trả `hasUserId: false` dù service đã ghi.
- `toView(doc, { revealExceptionIds })`: chỉ `create`/`update`/`rotate`/`GET /me` bật reveal (chủ bảng nhìn thấy id của chính mình); `GET /:shareCode` **không** bao giờ bật.
- `POST /api/payment-sheets/:code/whoami` (`requireAuth`, `whoamiLimiter` 60/phút, `Cache-Control: no-store`) trả `{ names: string[] }` — **tên đã fold**, không phải id hay index. Lý do index không dùng được: `normalizeExceptions` có thể bỏ dòng nên index của breakdown ≠ index của payload; tên fold thì client ghép thẳng vào `isMe(name)` sẵn có.
  - `names` gom từ: dòng ngoại lệ có `exceptionUserIds[i] === viewer.id`; `matchSummary.ranking.playerResults` (khớp `userId` **hoặc** `playerId` của `room.players`); `room.bets` (khớp `userId`/`playerId`); và chính `displayName` của viewer.
  - Trận không còn doc Room (bảng nhập tay, trận offline, dữ liệu cũ) → chỉ còn tên ngoại lệ + displayName, client quay về ghép tên như cũ.
- `viewerKeys = [...viewerKeysOf(user), ...confirmedNames]`; ghi chú trong khối me nói rõ "trùng tên sẽ sáng cả hai dòng".
- Sửa tên trong ô gắn gợi ý sẽ **xóa** `userId` (`patchRow({ displayName, userId: undefined })`) để tránh id cũ dính tên mới; chọn lại gợi ý thì gắn lại.
- Test đã thêm: tách mảng id thẳng hàng, payload public không có `userId`/chuỗi hex, id chịu trần 20 dòng, `percentFromPotAmount` ⇄ `exceptionAmountOf` vòng lặp trên bội số 1000, `buildFoldedRegex` không phân biệt dấu + escape metacharacter.
- Harness: `tmp/harness/qa-payment-sheet-c.cjs` (14 check) và `qa-payment-sheet-c-close.cjs` (ảnh cận `cc1`–`cc5`). QA DB còn **9 bảng** của `qa.fmt05` (6 × QADUO1, 3 × QASOLO1) — giữ lại làm fixture cho Đợt E vì đúng tình huống "một trận nhiều link" mà ràng buộc mới phải xử lý.

### 7.6 Thứ tự thực hiện

1. ~~**Đợt C**~~ — xong 2026-12-10 (mục 7.2 + 7.5).
2. ~~**Đợt D**~~ — xong 2026-12-10 (mục 7.3).
3. ~~**Đợt E**~~ — xong 2026-12-10 (mục 7.4): model + service + 2 nhóm route + `SheetsLibrary` cho
   cả màn người chơi lẫn khối admin, nghiệm thu bằng `tmp/harness/qa-payment-sheet-e.cjs`.

## 8. Đợt F — ẩn nav Quản trị cho khách, limiter kho link, nhãn & xuất bảng

Bốn việc nhỏ chốt ngày 2026-12-10 (hướng "a" user duyệt), không đụng engine tiền.

- **F1 · `SiteHeader`**: `NAV_ITEMS` render vô điều kiện nên khách lạ vẫn thấy nút **"Quản trị"** và
  bấm vào là trang không tải được dữ liệu. Sửa: lọc item `ADMIN` khi `!user`. **Không** lọc theo
  `banpick_admin_token` vì chính `/admin` là màn có ô nhập token (`AdminView.tsx:105`) — ẩn nav theo
  token sẽ chặn luôn đường vào để nhập token.
- **F2 · limiter**: `GET /api/payment-sheets` từ khi thành kho chung là endpoint dữ liệu toàn hệ
  thống mà chỉ có `requireAuth`, chưa từng giới hạn lượt → thêm `listLimiter` 60 lượt/phút/IP
  (`keyPrefix: 'payment-sheet-list:'`), cùng mức với route đọc link. Route admin **không** gắn vì đã
  chặn bằng `requireAdmin` và một người quản lý bấm lọc liên tục là chuyện bình thường.
- **F3 · nhãn "Bản tính tham khảo — không phải giao dịch"** đặt ở đầu khối kết quả, hiện cả khi soạn
  lẫn khi mở link chia sẻ (đây là chỗ người ngoài đọc số tiền).
- **F4 · xuất bảng** (quyết định qua AskUserQuestion): chụp khối `#sheet-result-body` bằng
  `html-to-image` đã có sẵn trong dự án (`RecapModal.tsx:3`, `ClanPickView.tsx:2`) — **không thêm
  dependency**; tách node chụp khỏi `#sheet-result` để hàng nút không bị dính vào ảnh. Options theo
  đúng recap: `cacheBust`, `skipFonts` (CSP PROD chặn fetch Google Fonts),
  `backgroundColor: '#020617'`, `pixelRatio: 2` cho nét. Hai hành động: **Tải xuống**
  (`chia-<mã trận>.png`) và **Copy ảnh** vào clipboard. Ngoài ra **Copy bảng** dạng **văn bản thuần**
  để dán Zalo/Discord: header mã trận + T, mỗi đội một dòng (hạng · % · tổng ·/người), danh sách
  người bet nộp, ngoại lệ ±, phần dư, và các bước tính.
- Hàm dựng văn bản đặt ở **`packages/shared/src/paymentRules.ts`** (`paymentSheetToText`) chứ không
  nằm trong web: repo này không có test runner cho frontend, để shared thì có unit test thật.
- **Kiểm thử (đã chạy, xem §6)**: unit test `paymentSheetToText` (đủ đội/bet/ngoại lệ, hạng gộp,
  `ok: false` → chuỗi báo lỗi, không rò rỉ `userId`); harness `tmp/harness/qa-payment-sheet-g.cjs`
  28/28 — khách lạ không thấy nav Quản trị, `GET /api/payment-sheets` trả 429 sau 60 lượt, nhãn hiện
  trên cả hai màn, Copy bảng ra văn bản có `QASOLO1`, Tải ảnh sinh PNG thật; ảnh `fg1`–`fg5`.


## 9. Tab "Cập nhật" (change log) cho người chơi

Yêu cầu ngày 2026-12-10: ghi lại các thay đổi của đợt này và để người dùng tự xem được.

**Quyết định đã chốt (hỏi trực tiếp):**

- **Không hardcode nội dung trong code.** Mỗi mốc phát hành là một tệp markdown tĩnh; vào tab mới
  tải các tệp đó.
- **Công khai**, thêm nav **"Cập nhật"**, khách chưa đăng nhập vẫn đọc được (nên không đi qua API
  có `requireAuth`).
- Bố cục **theo mốc phát hành, gập/mở được**; mốc mới nhất mở sẵn, mốc cũ hơn nằm sau nút
  "Xem tất cả".

**Hiện thực**

- `apps/web/public/changelog/index.json` là danh mục `{ entries: [{ id, title, date, file, summary }] }`;
  mỗi `file` là markdown cùng thư mục. Vite sao chép nguyên vẹn `public/` vào `apps/web/dist`,
  `express.static` phục vụ trực tiếp và `tools/deploy.cjs` đã đẩy cả `apps/web/dist` ⇒ **không cần
  API, không cần DB, không đổi server**.
- Bộ phân tích markdown đặt ở `packages/shared/src/changelog.ts` (cùng lý do với `paymentSheetToText`:
  repo không có test runner frontend). Hỗ trợ đúng tập ký hiệu dùng trong tệp: `## nhóm`, `- gạch`,
  `1. bước`, `> ghi chú`, `**đậm**`, `` `code` ``; tiêu đề `#` bị bỏ vì đã có tiêu đề trên thẻ.
  **Không render HTML** — thẻ lạ nằm nguyên trong chữ, nên không cần DOMPurify.
- `ChangelogView.tsx`: danh mục qua `useCachedQuery` (TTL 10 phút), nội dung từng tệp nạp **lười**
  khi thẻ mở và cache theo `changelog:file:<tên>`; nút Làm mới xóa cả hai loại key rồi dựng lại thẻ.
  `file` phải khớp `^[\w.-]+\.md$` để danh mục lỗi không kéo fetch ra ngoài thư mục.
- Route `/changelog` qua SPA catch-all sẵn có. **Bẫy thật**: `express.static` thấy thư mục
  `dist/changelog` nên đổi hướng `/changelog` → `/changelog/`, và `getInitialTab()` so sánh đường dẫn
  bằng `===` ⇒ vào thẳng URL rơi về trang chủ. Đã sửa bằng cách cắt dấu `/` cuối trước khi so khớp.

**Thêm mốc mới** (việc của người soạn, không cần đụng code): đặt tệp `YYYY-MM-tên.md` vào
`apps/web/public/changelog/`, thêm một mục vào `index.json` rồi build lại web.
