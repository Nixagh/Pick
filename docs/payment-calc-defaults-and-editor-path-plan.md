# Plan: default "Thứ tự bước tính" trong admin, tách màn hình edit chia tiền, sửa lỗi % bet

Ngày: 2026-12-11
Nhánh: `feat/payment-calc-defaults-and-editor-path` (đứng trên `fix/bet-series-rank-and-admin-override`)

## Bối cảnh

Bản chia tiền tham khảo (`PaymentCalculatorView`) hiện là **một màn hình duy nhất**: khối chọn trận + kho link + bảng đang soạn + khối kết quả, tất cả render nối nhau. Người dùng phản ánh bốn việc:

1. "Thứ tự bước tính" (chip Bet → Chia theo hạng → Ngoại lệ, kèm cờ bet trong T / ngoài T) chỉ chỉnh được tạm thời trên từng bảng, chưa có default theo thể thức trong admin.
2. Bấm tab **Chia tiền** luôn nhảy thẳng vào màn hình soạn, kho link bị đẩy xuống cuối nên khó quay lại danh sách link đã chia.
3. Kho link vẫn hiện bên trong màn hình edit, "Chọn trận khác" nằm kẹt ở cuối khối soạn.
4. Nhập xong Tổng tiền (T) thì **Bet đầu người (B) tự đổi %** — 5% thành 10%.

## 4. Nguyên nhân lỗi % (đã tái hiện bằng số)

Ô T là `NumberField` nên `onChange` bắn theo **từng phím**: gõ `100000` đi qua `1 → 10 → 100 → 1000 → 10000 → 100000`.

`patchPot` hiện tại (PaymentCalculatorView.tsx:1490):

```ts
betUnit: betUnitFromPercent(value, betUnitPercentOf(prev))
```

và `betUnitPercentOf` (paymentRules.ts:817) **suy % ngược từ tiền** bất cứ khi nào `pot > 0 && betUnit > 0`:

```ts
clampBetUnitPercent((payload.betUnit / payload.pot) * 100, payload.rules.betUnitPercent)
```

Nên ở bước trung gian `T = 10`, `Math.round(10 × 5 / 100) = 1` đồng → % "hiện tại" bị đọc lại thành `1/10 = 10%` và bám luôn tới khi gõ xong. Mô phỏng đúng chuỗi phím (`packages/shared` logic copy):

| Gõ | % hiển thị cuối | B |
| --- | --- | --- |
| 100000 | **10%** | 10.000 |
| 500000 | **6%** | 30.000 |
| 1500000 | **6,7%** | 100.500 |
| 200000 | 5% | 10.000 |

### Quyết định

`rules.betUnitPercent` là **ý định duy nhất** của %; số tiền B luôn dẫn xuất từ T và %. Chỉ suy % từ tiền khi **đọc bảng cũ** (link chia sẻ của sheet đời trước không lưu %).

Thêm hai helper vào `packages/shared/src/paymentRules.ts` để test được ở tầng engine:

- `betUnitPercentIntent(payload)` — % đã lưu, `clampBetUnitPercent` với mặc định 5.
- `potChangeOf(payload, nextPot)` — `{ pot, betUnit }` tính từ % ý định.

`patchPot` dùng `potChangeOf`; ô % hiển thị `betUnitPercentIntent(payload)`; `betUnitPercentOf` giữ nguyên cho bản chia sẻ chỉ xem.

## 1. Default "Thứ tự bước tính" trong admin

Toàn bộ đường truyền dữ liệu **đã có sẵn**, chỉ thiếu UI:

| Tầng | Hiện trạng |
| --- | --- |
| `PaymentFormatRules.calcSteps` / `betInPot` | đã khai báo trong shared |
| `normalizePaymentRules` (paymentRules.ts:199-214) | luôn chuẩn hóa và trả về đủ hai trường |
| `PaymentRules.schema.ts:20-21` | Mongoose đã lưu `calcSteps` (enum), `betInPot` |
| `spinConfigService.ts:305-326` | admin PATCH đã kiểm tra và ghi `paymentOrder` suy từ chip |
| `resolvePaymentRuleSettings` → `roomPaymentRules` → `ranking.paymentRules` | snapshot phòng và snapshot trận mang theo chip |
| `buildSheetFromRoom` (PaymentCalculatorView.tsx:116) | đọc `ranking.paymentRules` rồi mới tới config phòng |

Việc cần làm: tách `CalcStepChips` (đang là component cục bộ, PaymentCalculatorView.tsx:314) ra `apps/web/src/components/CalcStepChips.tsx` và dùng lại trong `AdminPaymentTab`, đặt dưới khối "% bet đầu người mặc định". Radio "Thứ tự tính tiền" giữ nguyên vai trò lối tắt: chọn chế độ là ghi bộ ba `paymentOrder` + `calcSteps` + `betInPot` qua `withPaymentOrder`, kéo chip thì ghi ngược `paymentOrder` bằng `paymentOrderFromPlan`.

Cần gửi cả `calcSteps` lẫn `betInPot` khi lưu (server lấy `paymentOrder` làm fallback cho `betInPot` nếu thiếu một trong hai).

## 2 + 3. Đường dẫn mới cho màn hình edit

Quy ước URL (server đã có SPA fallback `app.get("*")` ở index.ts:165 nên không phải sửa route):

| Đường dẫn | Màn hình |
| --- | --- |
| `/payment` | **Danh sách link** — kho link chia sẻ, nút vào bảng, nút "tiếp tục bảng đang soạn" nếu còn nháp |
| `/payment/new` | **Edit** — khối chọn trận ở đầu, không có kho link |
| `/payment/<CODE>` | Bản chia sẻ chỉ xem (giữ nguyên hành vi cũ) |

`App.tsx`: thêm `PAYMENT_NEW_PATTERN`, state `paymentEditing`, dẫn xuất mode `'list' | 'edit' | 'share'` và truyền xuống view; `navigateTab('PAYMENT')` xóa cả shareCode lẫn editing rồi push `/payment`; `popstate` đọc lại cả hai. `getInitialTab` không đổi vì mọi `/payment*` đều là tab PAYMENT.

Layout màn hình edit, trên xuống dưới: **(1)** thanh chọn trận (input mã + dropdown trận gần đây + nút "Đổi trận" + "← Danh sách link"), **(2)** T & B + % hạng + chip thứ tự, **(3)** ngoại lệ, **(4)** QR, **(5)** kết quả & export, **(6)** link chia sẻ. `libraryBlock` chỉ render ở mode `list`; `sheetSections` rail bỏ mục "Kho link" khi đang edit.

Nháp được giữ bằng cache mức module (`draftCache`) vì `App.tsx:467` unmount view mỗi lần đổi tab — nếu không, bấm sang tab khác rồi quay lại là mất bảng đang soạn.

## Kiểm thử

- `apps/server/test/paymentSheetRules.test.cjs` (bổ sung) hoặc tệp mới cho helper: gõ từng chữ số vẫn giữ 5%; đổi % rồi đổi T thì B theo % mới; sheet cũ không có % vẫn đọc `betUnitPercentOf` như trước.
- Admin: gửi `paymentRules` có `calcSteps` → đọc lại `spin-config` giữ nguyên thứ tự và `betInPot`; `paymentOrder` suy đúng.
- Browser QA thật tại `localhost:4000`: tab Chia tiền → danh sách; vào bảng; nạp trận; gõ T dài quan sát % đứng yên; kéo chip ở admin rồi lập bảng mới xem thứ tự có theo default.

## Chưa làm (ghi chú)

- Không thêm `/payment/edit/<CODE>` để sửa lại một link đã lưu: mở link vẫn là bản chỉ xem, muốn đổi nội dung thì nạp lại mã trận và lưu (mỗi trận một link nên nội dung ghi đè). Đề xuất này để riêng nếu cần.
- Không đổi engine `buildPaymentBreakdown`: % trong dòng bettor vẫn suy từ tiền thật để bản chia sẻ trung với số tiền đã ghi.
