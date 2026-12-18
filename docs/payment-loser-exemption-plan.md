# Plan: Miễn nộp cho người bet thua ở màn Chia tiền

Nhánh: `feat/payment-loser-exemption` · Ngày: 2026-12-19 · Base: `master` = `6a9b6c5`

## 1. Vấn đề

Bảng chia tiền hiện tính phần bet theo công thức tập trung, không có ngoại lệ cho từng người:

```
betPool = (số người bet đội LOSS) × betUnit        // paymentRules.ts:555
mỗi người thua nộp đúng betUnit                     // paymentRules.ts:717, 733
```

Trong bàn thật có người bet thua nhưng **không nộp**: đưa tiền mặt riêng rồi, là khách quen nên bỏ qua, hoặc bet cho vui. Muốn trừ họ thì hôm nay chỉ còn cách sửa `%` thủ công hoặc xóa khỏi danh sách bet — cả hai đều làm sai cột "ai bet đội nào" mà mọi người đang đọc trên link chia sẻ.

## 2. Quyết định đã chốt với user

- **Miễn nộp, giữ dòng**: người được miễn vẫn xuất hiện trong danh sách bet với đội và hạng của họ, số tiền gạch ngang, nhãn `đã miễn`, và **không** bị đếm vào số người phải nộp.
- **Bỏ hẳn suất đó** (user sửa 2026-12-19, thay cho "bù cho người thua còn lại"): người còn lại vẫn nộp **đúng** `betUnit`, tổng tiền bet **giảm** theo số người được miễn. Suất bị miễn không dồn cho ai — bảng tự san phần thiếu qua chia hạng (hoặc mất luôn ở chế độ bet ngoài T).
- **Khóa miễn là tên người, không phải từng lượt bet** (user chốt 2026-12-19): bấm miễn cho "Nguyễn Văn A" là mọi dòng bet thua mang tên đó khỏi nộp.
- **Nút bấm nằm ngay trong danh sách bet** chứ không dời sang cột cấu hình, nên `capturePng` phải lọc phần tử `data-export-skip` — ảnh xuất ra không được mang nút.

## 3. Bất biến phải giữ

| # | Bất biến | Vì sao |
|---|----------|--------|
| I1 | `betPool = betPayers × betUnit` — miễn K người thì phần bet giảm đúng K suất | người bị miễn không nộp và phần đó không dồn cho ai |
| I2 | `Σ bettorRows[ LOSS ].amount === betPool` | `checks.betTotal` và màn đối soát đang so đúng chỗ này |
| I3 | Miễn **toàn bộ** người thua ⇒ `betPool = 0`, các đội nộp như trận không có kèo | không được tự sinh tiền từ khoảng không |
| I4 | Không có dòng exempt thì mọi output giống hệt hiện tại (kể cả chuỗi công thức) | tránh đỏ các test cũ và ảnh hưởng link đã gửi |
| I5 | Mỗi người còn nộp luôn nhận đúng `betUnit`, bất kể ai bị miễn | số đã hứa trong kèo không đổi khi bàn quyết định miễn cho người khác |

## 4. Khóa danh tính của người được miễn

Payload bảng chia sẻ **cố ý không chứa user id** (`stripSheetExceptionIds`, comment ở `paymentRules.ts:907`). Nên khóa exempt phải suy từ tên:

```ts
key = foldSheetName(displayName)   // đã có sẵn: bỏ dấu, hạ hoa, gom khoảng trắng
```

- `buildSheetFromRoom` (`PaymentCalculatorView.tsx:128-137`) đã dedupe bettor theo `userId || playerId || displayName` **ngay lúc dựng**, nên mỗi người vốn đã là một dòng.
- Lưu folded name giúp quyền miễn **sống sót** khi nạp lại dữ liệu trận từ lịch sử (nếu lưu index dòng thì đổi trận là lệch).
- Hệ quả cần biết: hai người trùng tên cùng bet một đội thua sẽ bị miễn cả hai. Đây cũng chính là cách dedupe hiện tại đang cư xử, nên không phải rủi ro mới.

## 5. Thay đổi theo tệp

### 5.1 `packages/shared/src/paymentRules.ts` (lõi)

**Kiểu mới / mở rộng:**
```ts
// PaymentBreakdownInput
betExemptions?: string[];              // tên đã fold hoặc chưa fold, engine tự fold

// PaymentBettorRow
exempt?: boolean;                      // true = bet thua nhưng được miễn nộp

// PaymentBreakdown
betPayers: number;                     // người bet thua còn phải nộp
betExempted: number;                   // người bet thua đã miễn

// PaymentSheetPayload
betExemptions?: string[];
```

**Trong `buildPaymentBreakdown`:**
```ts
const exemptNames = new Set((input.betExemptions ?? []).map(foldSheetName).filter(Boolean));
const payingBettors = losingBettors.filter((b) => !exemptNames.has(foldSheetName(b.displayName)));
const betPayers = payingBettors.length;
const betExempted = betLosers - betPayers;
const betPool = betPayers * betUnit;   // I1 + I3 + I5
```
- `betLosers` **giữ nguyên** nghĩa "số người bet đội LOSS" để mọi nhãn cũ còn đúng; thêm `betPayers`/`betExempted` cho phần mới.
- Không còn bài toán chia dư: mỗi người nộp đúng `betUnit` nên `bettorShares` và `bettorRows` map phẳng từ `payingBettors`.
- `bettorRows`: thêm `exempt`; dòng exempt có `amount = 0`, `percent = 0`; giữ nguyên `betOutcome: 'LOSS'` để UI nhận ra và vẫn bấm được "Bỏ miễn".
- `loserPercent` giữ công thức cũ (`betUnit / pot`) vì tiền đầu người không đổi.
- `betSharePerPerson` = `betPayers > 0 ? betUnit : 0`.
- `pushBetStep`: đếm theo **người còn nộp** và nói rõ B không đổi —
  `B = 4 người × 50.000 = 200.000 · miễn 1 người, mỗi người vẫn 50.000`. Không có exempt thì chuỗi y hệt cũ.
- Hệ quả cần biết: ở chế độ bet nằm trong T, `rankPool = T − betPool` tăng lên đúng phần bị miễn, tức **cả bàn gánh** suất đó qua chia hạng; ở chế độ bet cộng ngoài T thì khoản đó mất hẳn (`checks.collected` giảm).

**Sanitizer (bắt buộc, không có là field biến mất khi lưu):**
- Thêm `betExemptions` vào whitelist `sanitizePaymentSheetPayload` (dòng 990): là array, mỗi phần tử là string, fold + trim, loại rỗng, dedupe, cắt theo `SHEET_BETTOR_LIMIT = 40`, tên không khớp bettor nào vẫn **giữ** (để không mất quyền miễn khi đổi lại dữ liệu trận).
- `paymentSheetToBreakdown` (1061) truyền `betExemptions` xuống engine.
- `paymentSheetToText`: dòng tóm tắt thành `… {n} người bet thua · miễn {k}, còn {payers} nộp` và thêm khối `đã miễn nộp: <tên>`.

### 5.2 `apps/web/src/views/PaymentCalculatorView.tsx` (UI)

- Khối danh sách bet (dòng 1242-1248): mỗi dòng LOSS thêm nút icon-only **Miễn nộp / Bỏ miễn** — chỉ render khi `editing`, theo đúng gate điều chỉnh bảng hiện có.
- Dòng exempt: tên thường, số tiền `text-decoration: line-through`, chip `đã miễn` màu slate; **không ẩn dòng**.
- Tiêu đề khối: `{n} người đặt kèo · {m} người bet thua` + ` · {k} đã miễn` khi k > 0.
- Hint của ô B: nói luôn "bấm Miễn để bỏ người không nộp — phần đó không cộng thêm cho ai khác".
- Dòng tổng trong bảng đội: `{n} người bet thua · miễn {k} → {payers} người nộp`; tiêu đề khối bet ghi `{payers} người nộp = {betPool}` khi có exempt.
- Màn đọc-link (không `editing`) render trạng thái exempt giống hệt, chỉ thiếu nút.

### 5.3 Server

Không đụng schema: `PaymentSheet.payload` là JSON đã qua whitelist ở shared. Chỉ cần chắc `paymentSheetRoutes` / `adminPaymentSheetRoutes` gọi `sanitizePaymentSheetPayload` cho mọi đường ghi (kiểm lại lúc code).

### 5.4 Test — `apps/server/test/paymentRules.test.cjs`

1. Miễn 1/5 người: `betPool` giảm còn `4 × betUnit`; mỗi người còn lại vẫn `betUnit`; `Σ amount === betPool`. (I1, I2, I5)
2. Miễn hết: `betPool = 0`, `checks.betTotal = 0`, không dòng nào `amount > 0`. (I3)
3. B lẻ (`10.001`) và miễn 1/3: hai dòng còn lại đều `10.001`, không dòng nào bị làm tròn lên. (I5)
4. Trùng tên: một khóa miễn phủ mọi dòng LOSS cùng tên (kể cả viết khác dấu).
5. Người bet đội WIN/DRAW nằm trong danh sách exempt: không đổi `betPayers`, không đổi `betPool`.
6. Cả ba `plan` (BET_FIRST / RANK_FIRST / SEPARATE) đều bớt đúng một suất và không tăng tiền ai. (I1, I5)
7. `sanitizePaymentSheetPayload` giữ `betExemptions`, chấp rác (`null`, số, mảng > 40) mà không ném.
8. `paymentSheetToBreakdown(payload)` cho ra đúng `betExempted` ⇒ link chia sẻ và màn soạn khớp nhau.
9. Không exempt ⇒ snapshot giống hệt test cũ (I4).

### 5.5 Changelog

**Không thêm mục changelog** (user chốt 2026-12-19). Hệ quả quan trọng: **không được bump `version`** trong `apps/web/package.json`, vì `changelog.test.cjs` bắt version mới nhất trong `index.json` (`v1.6.0`) phải khớp `v${package.json.version}` — bump mà không thêm mốc là test đỏ.

## 6. Ngoài phạm vi

- Không đổi logic kèo/thắng-thua (`describeBetRules`, điểm chấp).
- Không cho miễn từng phần (ví dụ nộp 1 nửa) — đã có khối **Ngoại lệ** lo việc đó; thêm cơ chế thứ hai sẽ thành hai đường cùng sửa một con số.
- Không thêm quyền cho khách chưa đăng nhập; nút miễn nằm trong gate `editing` hiện hành.

## 7. Rủi ro còn lại

- **Trùng tên** là rủi ro thiết kế của khóa exempt (mục 4) — chấp nhận vì dedupe hiện tại đã vậy.
- Người đọc link có thể hỏi "vậy ai gánh suất bị miễn". Trả lời sẵn tại chỗ: dòng tổng hiện `{payers} người nộp = {betPool}`, dòng công thức hiện `miễn K người, mỗi người vẫn B`.
