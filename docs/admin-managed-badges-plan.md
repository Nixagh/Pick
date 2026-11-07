# Kế hoạch quản lý huy hiệu bởi Admin

- Ngày lập: 2026-10-29
- Nhánh: `feat/admin-managed-badges`
- Trạng thái: **Đã triển khai Phase 1 + 2 trên nhánh `feat/admin-managed-badges`**
- Phạm vi: danh mục huy hiệu do admin quản lý, trao tự động theo điều kiện, trao/thu hồi thủ công, icon glyph/emoji/ảnh upload
- Mục tiêu: admin tự cấu hình thông tin, số lượng và điều kiện huy hiệu mà không cần sửa code hay deploy lại

## 1. Hiện trạng

Hệ thống hiện có 5 huy hiệu cố định:

| Code | Tên | Điều kiện hiện tại | Nguồn |
|---|---|---|---|
| `MOST_WINS` | Thắng nhiều nhất | Số trận thắng cao nhất, toàn bộ lịch sử | `packages/shared/src/achievements.ts` |
| `MOST_LOSSES` | Thua nhiều nhất | Số trận thua cao nhất, toàn bộ lịch sử | nt |
| `MOST_DRAWS` | Vua cầu hòa | Số trận hòa cao nhất, toàn bộ lịch sử | nt |
| `LOWEST_AVG` | Điểm thấp nhất | Điểm TB thấp nhất trong cửa sổ 5 trận gần nhất (điểm thấp là tốt) | nt |
| `MOST_MATCHES` | Chiến binh bền bỉ | Số trận tham gia cao nhất | nt |

Cách hoạt động hiện tại:

1. `packages/shared/src/achievements.ts` khai báo type union `AchievementBadgeId` và metadata cố định (title/description/basis).
2. `apps/server/src/services/leaderboard/badges.ts` tính lại toàn bộ huy hiệu mỗi lần dựng bảng xếp hạng, dựa trên thống kê tài khoản trong bộ nhớ.
3. Người đồng hạng đều nhận huy hiệu; không có giới hạn số người nhận.
4. `apps/web/src/components/AchievementBadge.tsx` hardcode 5 glyph SVG và 5 bộ màu.
5. Huy hiệu chỉ hiển thị ở cột "Huy hiệu" của bảng xếp hạng; API trả thêm `badges` summary nhưng UI không còn hiển thị box tổng hợp.

Hạn chế:

- Không có lưu trữ: huy hiệu biến mất/đổi người khi dữ liệu thay đổi hoặc khi cửa sổ 5 trận dịch chuyển.
- Không có lịch sử trao, không biết ai nhận lúc nào, không thu hồi được.
- Không giới hạn số người nhận, không có tie-break.
- Admin không sửa được tên/mô tả/icon/màu, không thêm được loại huy hiệu mới.
- Muốn thêm huy hiệu đặc biệt phải sửa code + build + deploy.

## 2. Mục tiêu và phạm vi

### 2.1 Trong phạm vi (Phase 1 + 2)

- Admin CRUD danh mục huy hiệu: tên, mô tả, icon, màu, độ hiếm, trạng thái bật/tắt, thứ tự hiển thị.
- Quy định số lượng người nhận tối đa cho từng huy hiệu và hiển thị số đã trao / giới hạn.
- Trao tự động khi người chơi đạt điều kiện (rule preset do admin cấu hình).
- Trao thủ công và thu hồi thủ công.
- Huy hiệu đã trao là vĩnh viễn, không tự mất khi thống kê thay đổi.
- Phạm vi all-time; chừa sẵn `seasonId` cho mùa giải sau này.
- Icon hỗ trợ cả 3 dạng: glyph SVG có sẵn, emoji, ảnh upload.
- Hiển thị động ở bảng xếp hạng và thống kê tài khoản mà không cần deploy lại khi admin đổi thông tin.
- Cột huy hiệu ở bảng xếp hạng chỉ hiển thị tối đa 3 huy hiệu; nhiều hơn thì hiển thị `+n`, click mở modal xem toàn bộ.
- Trang Tài khoản của người dùng có mục hiển thị toàn bộ huy hiệu của chính người đó.

### 2.2 Ngoài phạm vi (để Phase 3)

- Chia mùa giải và reset/trao lại theo mùa.
- Huy hiệu dựa trên thống kê kèo (thắng kèo, chuỗi thắng kèo) — cần bảng thống kê tổng hợp mới.
- Trang "Bộ sưu tập huy hiệu" công khai cho toàn bộ người chơi.
- Hiệu ứng đặc biệt theo độ hiếm, animation khi nhận huy hiệu.
- Biểu thức điều kiện tự do; chỉ hỗ trợ rule preset để tránh lỗi cấu hình và lỗ hổng thực thi.

## 3. Quyết định đã chốt

1. **Số lượng**: `grantLimit` là số người nhận tối đa của một huy hiệu (`null` = không giới hạn); admin thấy `đã trao / giới hạn` (ví dụ `3/5`). Trao thủ công cũng bị chặn khi vượt giới hạn.
2. **Vĩnh viễn**: mọi award được lưu DB. Đã đạt là giữ, không tự thu hồi khi bảng xếp hạng hay dữ liệu thay đổi. Nút "Tính lại" mặc định chỉ thêm người mới đạt; muốn thu hồi phải do admin thao tác tay (hoặc chạy chế độ đồng bộ có xác nhận).
3. **All-time**: mặc định `seasonId = 'ALL'`; schema vẫn có `seasonId` để sau này tách mùa mà không phải migrate lại. Lưu ý: "all-time" là phạm vi trao giải, không cấm rule dùng cửa sổ N trận (ví dụ `LOWEST_AVG` vẫn dùng 5 trận gần nhất như hiện tại).
4. **Icon**: hỗ trợ `GLYPH`, `EMOJI`, `IMAGE`. Ảnh upload giới hạn dung lượng, chỉ nhận định dạng an toàn, không nhận SVG.
5. **Cột huy hiệu trên bảng xếp hạng**: hiển thị tối đa 3 huy hiệu; nếu nhiều hơn hiển thị thêm chip `+n` (n = số còn lại). Click vào khu vực huy hiệu mở modal liệt kê toàn bộ huy hiệu của người chơi đó.
6. **Trang Tài khoản**: có mục "Huy hiệu của tôi" hiển thị toàn bộ huy hiệu của người dùng, không giới hạn 3 như bảng xếp hạng; dữ liệu lấy chung từ API thống kê tài khoản để không phát sinh request riêng.

## 4. Kiến trúc dữ liệu

Hai tầng tách biệt:

- `BadgeDefinition`: admin quản lý thông tin và điều kiện.
- `BadgeAward`: lịch sử trao, bất biến theo thời gian (trừ khi admin thu hồi).

### 4.1 BadgeDefinition

Collection: `badgedefinitions`

```ts
interface BadgeDefinitionDoc {
  _id: Types.ObjectId;
  code: string;                 // unique, slug cố định: [A-Z0-9_]{3,40}
  name: string;                 // 2..60 ký tự
  description: string;          // tối đa 200 ký tự
  iconType: 'GLYPH' | 'EMOJI' | 'IMAGE';
  iconValue: string;            // glyph key | emoji | đường dẫn /uploads/badges/...
  color: string;                // mã hex, dùng cho viền/nền nhẹ
  rarity: 'COMMON' | 'RARE' | 'EPIC' | 'LEGENDARY' | 'MYTHIC' | 'UNIQUE';
  awardMode: 'AUTO' | 'MANUAL' | 'BOTH';
  rule: BadgeRule | null;       // null nếu chỉ trao tay
  grantLimit: number | null;    // số người nhận tối đa, null = không giới hạn
  tiePolicy: 'ALL_TIED' | 'CUT_AT_N';
  tieBreak?: 'DISPLAY_NAME' | 'USER_ID';
  active: boolean;
  sortOrder: number;
  seasonId: string;             // mặc định 'ALL'
  createdBy: string;            // admin id/token label
  createdAt: Date;
  updatedAt: Date;
}
```

Index:

- `{ code: 1 }` unique.
- `{ active: 1, sortOrder: 1 }` cho danh sách public/admin.

### 4.2 BadgeAward

Collection: `badgeawards`

```ts
interface BadgeAwardDoc {
  _id: Types.ObjectId;
  badgeCode: string;
  userId: string;
  seasonId: string;             // 'ALL' ở Phase 1
  source: 'AUTO' | 'MANUAL';
  metricValue?: number;         // giá trị tại thời điểm trao, để đối chiếu
  note?: string;                // lý do trao tay
  awardedAt: Date;
  awardedBy?: string;           // admin id/token label nếu trao tay
  revokedAt?: Date | null;
  revokedBy?: string;
  revokeReason?: string;
}
```

Index:

- `{ badgeCode: 1, userId: 1, seasonId: 1 }` unique — chống trao trùng.
- `{ userId: 1, revokedAt: 1 }` — lấy huy hiệu của một người.
- `{ badgeCode: 1, awardedAt: -1 }` — lịch sử trao và đếm số lượng.

Quy ước:

- Award đã thu hồi vẫn giữ bản ghi (revokedAt khác null) để có lịch sử; API public lọc `revokedAt == null`.
- Trao lại sau khi thu hồi: cập nhật `awardedAt` mới và xóa `revokedAt` (upsert theo unique index), hoặc tạo bản ghi mới nếu muốn lưu nhiều lần; Phase 1 chọn cách cập nhật bản ghi duy nhất.

### 4.3 Shared types

Bổ sung `packages/shared/src/badges.ts` (hoặc mở rộng `achievements.ts`):

- `BadgeCode = string` (bỏ dần union cố định; giữ alias cho 5 code cũ trong giai đoạn chuyển tiếp).
- `BadgeRule` discriminated union (mục 5).
- `BadgeDefinitionView`, `BadgeAwardView`, `BadgeCatalogItem`.
- Helper type cho icon/glyph key.

Web nhận definition từ API thay vì import metadata cố định.

### 4.4 Seed và migration

- Script idempotent `apps/server/scripts/seed-badge-definitions.cjs`: upsert 5 definition cũ theo `code`, giữ nguyên tên/mô tả hiện tại.
- Giữ nguyên code cũ (`MOST_WINS`, ...) để không vỡ dữ liệu hiển thị và test hiện có.
- Map icon ban đầu:
  - `MOST_WINS`: glyph `trophy`, màu amber.
  - `MOST_LOSSES`: glyph `skull`, màu rose.
  - `MOST_DRAWS`: glyph `handshake`, màu sky.
  - `LOWEST_AVG`: glyph `shield`, màu emerald.
  - `MOST_MATCHES`: glyph `flame`, màu violet.
- Sau khi seed, chạy đánh giá `ADD_ONLY` để backfill award cho người đang đạt.
- Ghi chú dữ liệu test: dùng QA DB hiện tại, seed theo manifest `tmp/seed-feature-manifest.json`, không xóa dữ liệu ngoài phạm vi.

## 5. Rule engine

### 5.1 Metric khả dụng ở Phase 2

| Metric | Ý nghĩa | Nguồn dữ liệu |
|---|---|---|
| `wins` | Tổng trận thắng | Lịch sử ranking đã khóa |
| `losses` | Tổng trận thua | nt |
| `draws` | Tổng trận hòa | nt |
| `matches` | Tổng trận tham gia | nt |
| `avgPoints` | Điểm TB cửa sổ N trận | nt |
| `top1Count` | Số lần đứng nhất một trận | `teamResults`/`playerResults` của ranking |
| `bestWinStreak` | Chuỗi thắng dài nhất | Chuỗi kết quả theo thời gian |
| `mmr` | MMR hiện tại của tài khoản | `users.score` (điểm thấp là mạnh hơn) |

Quy tắc chung:

- `minSample`: số trận tối thiểu để đủ điều kiện (mặc định 1; `LOWEST_AVG` nên đặt 5).
- `excludeProvisional`: loại người chưa đủ cửa sổ trận (mặc định bật cho rule điểm TB).
- `includeManualMatches`: có tính trận nhập tay hay không (mặc định có, admin tắt được).
- Cửa sổ: `ALL_TIME` hoặc `LAST_N(n)`; Phase 2 hỗ trợ cả hai cho các metric đếm được theo trận.

### 5.2 Loại rule v1

```ts
type BadgeRule =
  | {
      type: 'TOP_METRIC';
      metric: BadgeMetric;
      order: 'ASC' | 'DESC';
      window: { kind: 'ALL_TIME' } | { kind: 'LAST_N'; size: number };
      minSample?: number;
      excludeProvisional?: boolean;
      includeManualMatches?: boolean;
    }
  | {
      type: 'THRESHOLD';
      metric: BadgeMetric;
      comparator: 'GTE' | 'LTE' | 'EQ';
      value: number;
      window?: { kind: 'ALL_TIME' } | { kind: 'LAST_N'; size: number };
      minSample?: number;
      includeManualMatches?: boolean;
    }
  | {
      type: 'STREAK';
      result: 'WIN' | 'LOSS' | 'DRAW';
      count: number;
      window?: { kind: 'ALL_TIME' } | { kind: 'LAST_N'; size: number };
      includeManualMatches?: boolean;
    }
  | {
      type: 'TOP1_COUNT';
      count: number;
      window: { kind: 'ALL_TIME' } | { kind: 'LAST_N'; size: number };
      includeManualMatches?: boolean;
    };
```

| Rule | Mô tả | Ví dụ |
|---|---|---|
| `TOP_METRIC` | Lấy top N theo metric, có thể thay bằng huy hiệu "cao nhất/thấp nhất" | Thắng nhiều nhất (top 1), Top 3 điểm thấp |
| `THRESHOLD` | Đạt ngưỡng tuyệt đối | Tham gia ≥ 50 trận, điểm TB ≤ 40 |
| `STREAK` | Chuỗi kết quả liên tiếp | Chuỗi 5 trận thắng |
| `TOP1_COUNT` | Số lần đứng nhất trận | Vô địch 10 trận |

### 5.3 Số lượng, đồng hạng và tie-break

- `grantLimit` áp dụng cho cả auto và manual.
- Với `TOP_METRIC`/`TOP1_COUNT`:
  - `tiePolicy = ALL_TIED`: lấy toàn bộ người đồng hạng tại ngưỡng; có thể vượt `grantLimit` (UI cảnh báo rõ "vượt suất do đồng hạng").
  - `tiePolicy = CUT_AT_N`: cắt đúng `grantLimit`, sắp phụ theo `tieBreak` (mặc định `DISPLAY_NAME` rồi `USER_ID` để kết quả ổn định).
- Với `THRESHOLD`/`STREAK`: nếu số người đạt vượt `grantLimit`, áp dụng `tiePolicy` tương tự; mặc định `ALL_TIED` để không phạt người cùng đạt điều kiện.
- Hiển thị cho admin: `đã trao / giới hạn`, cảnh báo khi đã chạm trần.
- Khi admin giảm `grantLimit` sau khi đã trao: không tự thu hồi; hiển thị trạng thái "vượt giới hạn hiện tại" và gợi ý thu hồi/SYNC.

### 5.4 Thuật toán đánh giá

1. Chỉ lấy definition `active = true` và `awardMode` có AUTO.
2. Dựng snapshot thống kê tài khoản một lần (dùng lại logic lịch sử ranking hiện có; bổ sung `top1Count`/streak nếu chưa có).
3. Với mỗi definition, tính danh sách ứng viên theo rule + tie policy + limit.
4. Đọc các award hiện có của definition trong mùa hiện tại.
5. Chèn award còn thiếu bằng upsert `$setOnInsert` (idempotent), lưu `metricValue` tại thời điểm trao.
6. Trả về `{ added, skipped, candidates }` để admin xem trước/kết quả.
7. Chế độ `SYNC`: đánh dấu `revokedAt` cho award AUTO không còn đạt rule; chỉ chạy khi admin xác nhận, không tự động.

Đánh giá chạy ở:

- Sau khi chốt ranking một trận (`lockRankedMatch` của host/admin).
- Sau khi admin sửa ranking trận đã lưu.
- Sau khi admin nhập trận offline.
- Khi admin bấm "Tính lại" hoặc "Xem trước ứng viên".
- Không tính lại mỗi lần tải leaderboard (khác với cơ chế hiện tại).

### 5.5 Ví dụ huy hiệu đặc biệt

| Tên | Rule | Số lượng |
|---|---|---|
| Chuỗi bất bại | `STREAK WIN count=5` | Không giới hạn |
| Vô địch | `TOP1_COUNT count=10` | Không giới hạn |
| Chiến binh 50 trận | `THRESHOLD matches GTE 50` | Không giới hạn |
| Top 3 điểm thấp | `TOP_METRIC avgPoints ASC` | `grantLimit=3`, `CUT_AT_N` |
| Cúp đặc biệt | `MANUAL`, rule `null` | 1, admin trao tay |

## 6. API

### 6.1 Public

- `GET /api/badges` — danh mục huy hiệu đang bật (code, tên, mô tả, icon, màu, rarity, số người giữ).
- Bảng xếp hạng trả kèm:
  - `players[].badges: BadgeView[]` — **toàn bộ** huy hiệu của người chơi, đã sắp xếp sẵn để UI chỉ cần cắt 3 và tính `+n`. Mỗi phần tử gồm `code, name, iconType, iconValue, color, rarity, awardedAt?`.
  - `badgeCatalog` (map code → definition) để web render icon/màu mà không hardcode.
- API thống kê tài khoản trả thêm `badges: BadgeView[]` (toàn bộ, kèm `awardedAt` và `metricValue`):
  - `GET /api/accounts/me/stats` — dùng cho mục "Huy hiệu của tôi" ở trang Tài khoản.
  - `GET /api/accounts/:id/stats` — dùng cho `AccountStatsModal` khi xem người chơi khác.
  - Mở rộng hàm `buildAccountStatsView` hiện có, không thêm endpoint/query riêng.
- Modal xem toàn bộ huy hiệu ở bảng xếp hạng dùng dữ liệu `players[].badges` đã có sẵn trong response, không gọi API thêm.

### 6.2 Admin (yêu cầu `requireAdmin`)

| Method | Endpoint | Mô tả |
|---|---|---|
| GET | `/api/admin/badges?page=&limit=` | Danh sách có phân trang + số người giữ, số đã trao, trạng thái |
| POST | `/api/admin/badges` | Tạo definition |
| PATCH | `/api/admin/badges/:id` | Sửa thông tin/rule/limit/trạng thái |
| DELETE | `/api/admin/badges/:id` | Xóa nếu chưa có award; nếu có → 409, gợi ý tắt |
| GET | `/api/admin/badges/:id/preview` | Dry-run: danh sách ứng viên hiện tại |
| POST | `/api/admin/badges/:id/recalculate` | `{ mode: 'ADD_ONLY' \| 'SYNC' }` |
| GET | `/api/admin/badges/:id/awards?page=&limit=` | Lịch sử trao |
| POST | `/api/admin/badges/:id/grant` | `{ userId, note? }` — trao tay |
| DELETE | `/api/admin/badges/:id/awards/:userId` | Thu hồi (set revokedAt, ghi lý do) |
| POST | `/api/admin/badges/icon` | Upload ảnh icon (raw body), trả URL để gắn vào definition |

Validation zod:

- `code`: `[A-Z0-9_]{3,40}`, unique, không đổi sau khi tạo (hoặc cho đổi nếu chưa có award).
- `name` 2..60; `description` ≤ 200; `color` hex; enum rarity/awardMode/tiePolicy/iconType.
- Rule là discriminated union `.strict()`; số người nhận dùng chung `grantLimit` (TOP_METRIC bắt buộc có), `THRESHOLD` bắt buộc comparator + value, `STREAK` chỉ nhận result hợp lệ.
- `grantLimit`: `null` hoặc số nguyên 1..1000.
- Không cho bật `AUTO` khi `rule = null`.

### 6.3 Upload icon

- Endpoint admin, multipart một file.
- Cho phép PNG/JPEG/WebP; từ chối SVG (tránh XSS) và file > 1MB.
- Lưu `apps/server/uploads/badges/<uuid>.<ext>` (cùng cơ chế thư mục upload của BGM).
- Trả `{ url: '/uploads/badges/<file>' }`; lưu URL vào `iconValue`.
- Khi thay/xóa icon ảnh: xóa file cũ nếu không còn definition nào tham chiếu.
- Nếu file mất khi hiển thị: fallback glyph `medal` + màu mặc định.

## 7. Admin UI

Thêm tab **Huy hiệu** vào `AdminView` (cạnh Người dùng / Lịch sử / Tộc-Hệ / Spin / BGM).

### 7.1 Danh sách

- Bộ lọc: tất cả / đang bật / tắt / tự động / thủ công.
- Cột: icon + tên (code), kiểu trao, điều kiện rút gọn, số người giữ / giới hạn, trạng thái, thao tác.
- Nút "Tạo huy hiệu"; tìm kiếm theo tên/code.
- Phân trang server-side, 10 huy hiệu/trang; tự lùi về trang cuối nếu trang hiện tại vượt quá sau khi xóa.
- Badge đã tắt vẫn hiển thị (mờ) để admin bật lại.

### 7.2 Form tạo/sửa

Các nhóm:

1. **Thông tin**: code (khóa sau khi tạo nếu đã có award), tên, mô tả, màu, độ hiếm, thứ tự, bật/tắt.
2. **Icon**: 3 tab
   - Glyph: lưới glyph có sẵn (trophy, crown, shield, flame, star, sword, target, medal, bolt, heart, skull, handshake).
   - Emoji: input 1 emoji + preview.
   - Ảnh: upload + preview + nút xóa.
3. **Cách trao**: Tự động / Thủ công / Cả hai.
4. **Điều kiện** (khi có AUTO): rule builder
   - Chọn loại rule → hiện field tương ứng.
   - Metric, cửa sổ (all-time / N trận), comparator/order, ngưỡng, giới hạn người nhận, minSample, includeManualMatches.
   - Nút "Xem trước": gọi API preview, hiện số ứng viên + danh sách rút gọn.
5. **Số lượng**: `grantLimit` + `tiePolicy`; hiển thị cảnh báo nếu giới hạn thấp hơn số ứng viên đồng hạng.
6. **Người nhận** (chỉ khi sửa): danh sách đang giữ, nút thu hồi, form trao tay tìm user theo username/displayName, ghi chú; hiển thị `đã trao / giới hạn`.

### 7.3 Hành động nguy hiểm

- Xóa definition: nếu đã có award → chặn và gợi ý tắt.
- Chạy `SYNC`: hiện confirm nêu rõ có thể thu hồi huy hiệu tự động của người không còn đạt.
- Thu hồi: confirm + lý do.

### 7.4 Trạng thái UI

- Loading skeleton, empty state "Chưa có huy hiệu nào", lỗi có nút thử lại.
- Dùng toast hiện có cho kết quả thao tác.

## 8. Hiển thị phía người chơi

### 8.1 Cột huy hiệu ở bảng xếp hạng

- Render từ definition (glyph/emoji/ảnh); tooltip mỗi huy hiệu gồm tên + mô tả + ngày đạt (nếu có) + giá trị metric.
- Thứ tự hiển thị trước khi cắt: `sortOrder` (admin đặt) → rarity giảm dần → `awardedAt` mới nhất trước.
- **Chỉ hiển thị tối đa 3 huy hiệu**. Nếu người chơi có nhiều hơn:
  - Hiển thị thêm chip `+n` (n = tổng số huy hiệu − 3), cùng style nhẹ với các badge.
  - Chip `+n` là button, có `aria-label="Xem toàn bộ N huy hiệu của {tên}"`.
- Click vào cụm huy hiệu hoặc chip `+n` mở **modal toàn bộ huy hiệu**; phải `stopPropagation` để không mở nhầm `AccountStatsModal` của hàng (hàng hiện đang click để xem thống kê).
- Không có huy hiệu: giữ ô `—` như hiện tại.

### 8.2 Modal toàn bộ huy hiệu (`PlayerBadgesModal`)

- Tiêu đề: "Huy hiệu của {displayName}".
- Liệt kê **toàn bộ** huy hiệu: icon, tên, mô tả, ngày đạt, giá trị metric (nếu có), nhãn rarity.
- Sắp xếp cùng thứ tự với mục 8.1; cuộn được khi danh sách dài; đóng bằng nút X, phím Esc hoặc click backdrop.
- `role="dialog"`, `aria-modal="true"`, focus trap và trả focus về nút `+n` khi đóng.
- Dùng chung component `BadgeCollection` với trang Tài khoản để đồng nhất giao diện.
- Dữ liệu lấy từ `players[].badges` của response bảng xếp hạng — không gọi API thêm.

### 8.3 Trang Tài khoản của người dùng

- Thêm mục **"Huy hiệu của tôi"** trong `AccountView`, đặt dưới khối thống kê cá nhân.
- Hiển thị **toàn bộ** huy hiệu (không giới hạn 3), dạng lưới card: icon, tên, mô tả ngắn, ngày đạt, rarity; responsive 1–3 cột.
- Dữ liệu lấy từ `myStats.badges` (API `/api/accounts/me/stats`) — dùng chung request thống kê hiện có.
- Trạng thái:
  - Đang tải: skeleton cùng khối thống kê.
  - Chưa có huy hiệu: empty state "Chưa có huy hiệu nào. Hãy thi đấu để nhận huy hiệu đầu tiên."
  - Lỗi tải thống kê: giữ hành vi hiện tại (toast), mục huy hiệu ẩn hoặc hiện empty state có nút thử lại.
- `AccountStatsModal` (xem người chơi khác) cũng thêm khối huy hiệu tương tự, dùng `badges` từ `/api/accounts/:id/stats`.

### 8.4 Responsive và accessibility

- Cột huy hiệu vẫn ẩn ở màn nhỏ như hiện tại; người dùng xem đầy đủ trong trang Tài khoản hoặc `AccountStatsModal`.
- Container huy hiệu có `role="img"`/`aria-label`; ảnh có `alt`; tooltip không phải cách duy nhất để đọc thông tin (modal/trang tài khoản có text đầy đủ).
- Không phụ thuộc màu đơn thuần: mỗi badge luôn có icon + tên trong modal/trang tài khoản.
- Tương thích ngược: 5 code cũ hiển thị giống hiện tại sau seed.

## 9. Hook đánh giá tự động

Các điểm cần gắn (theo codebase hiện tại):

- `apps/server/src/services/roomService.ts` — sau `lockRankedMatch`/`persistRanking`.
- `apps/server/src/services/adminService.ts` — sau cập nhật ranking trận đã lưu và sau tạo trận offline.
- Đánh giá theo user bị ảnh hưởng hoặc toàn bộ (tùy quy mô); chạy async, lỗi không được làm hỏng thao tác chính (log + retry thủ công bằng nút Tính lại).
- Không đánh giá trong request đọc leaderboard.
- Idempotent nhờ unique index + upsert; có thể chạy lại nhiều lần an toàn.

## 10. Edge cases

| Tình huống | Xử lý |
|---|---|
| Đồng hạng vượt `grantLimit` | Theo `tiePolicy`; UI cảnh báo; không tự cắt nếu `ALL_TIED` |
| Admin sửa rule sau khi đã trao | Không tự thu hồi; chỉ thêm khi Tính lại; SYNC là hành động chủ động |
| Giảm `grantLimit` | Giữ award cũ; hiển thị "vượt giới hạn"; admin tự thu hồi |
| Xóa trận làm thống kê thay đổi | Award vẫn giữ (quyết định "vĩnh viễn"); metricValue là snapshot |
| Tài khoản đổi tên/avatar | Award theo `userId`; hiển thị tên hiện tại |
| Tài khoản bị xóa | Award còn trong DB nhưng không hiển thị ở public |
| Badge bị tắt | Không hiển thị public; award vẫn còn |
| Ảnh icon lỗi/mất file | Fallback glyph `medal` |
| Trùng award | Unique index chặn; upsert idempotent |
| Rule không có ứng viên | Không tạo award; preview hiện 0 người |
| Người chưa đủ mẫu | `minSample`/`excludeProvisional` loại khỏi ứng viên |

## 11. Bảo mật và hiệu năng

- Toàn bộ API admin dùng `requireAdmin`; không lộ token/DB.
- Upload: admin-only, giới hạn 1MB, allowlist MIME, đổi tên file bằng UUID, không nhận SVG.
- Zod validation cho mọi payload; rule `.strict()` để tránh field lạ.
- Award đọc theo danh sách `userId` của trang leaderboard hiện tại, không tải toàn bộ lịch sử.
- Index đã nêu ở mục 4; tránh N+1 bằng query `badgeCode in [...]` + `userId in [...]`.
- Nếu sau này có cache leaderboard: xóa cache khi trao/thu hồi/tính lại/sửa definition.

## 12. Kế hoạch triển khai

### Phase 1 — Nền tảng danh mục và trao tay

- Shared types + zod DTO.
- Model `BadgeDefinition`, `BadgeAward` + repository.
- Seed 5 definition cũ + backfill (ADD_ONLY).
- Admin API CRUD + trao/thu hồi tay + upload icon (glyph/emoji/ảnh).
- Admin tab "Huy hiệu" (danh sách + form + tab icon + người nhận).
- Extension `players[].badges` và `buildAccountStatsView().badges` (toàn bộ huy hiệu, kèm ngày đạt/metric).
- Bảng xếp hạng: tối đa 3 huy hiệu + chip `+n` + `PlayerBadgesModal`; tạm thời 5 huy hiệu cũ vẫn dùng logic tính hiện tại qua adapter definition → rule cũ.
- Trang Tài khoản: mục "Huy hiệu của tôi" hiển thị toàn bộ; `AccountStatsModal` có khối huy hiệu tương tự.
- Test: CRUD, grant/revoke, limit, upload validation, render fallback, cắt 3/`+n`/modal, empty state trang tài khoản.

### Phase 2 — Rule engine và trao tự động

- Stats snapshot bổ sung `top1Count`, `bestWinStreak`.
- Evaluator `TOP_METRIC`, `THRESHOLD`, `STREAK`, `TOP1_COUNT` + tie/limit.
- Preview + recalculate (ADD_ONLY/SYNC) + hook sau khi chốt/sửa ranking và nhập trận offline.
- Chuyển 5 huy hiệu cũ sang rule mới; bỏ dần logic hardcode.
- Test: từng rule, đồng hạng, giới hạn, idempotent, sync, hồi quy leaderboard.

### Phase 3 — Mở rộng (sau)

- Season, trao lại theo mùa.
- Metric kèo (thắng kèo, chuỗi kèo).
- Trang bộ sưu tập huy hiệu công khai.
- Hiệu ứng rarity/animation, audit log UI.

## 13. Kiểm thử

- Unit (node:test): evaluator từng rule, tie policy, grantLimit, minSample, idempotency, grant/revoke, validation DTO.
- API: admin auth bắt buộc, CRUD, 409 khi xóa badge có award, upload từ chối SVG/quá size, public chỉ trả badge active.
- UI: seed account `qa.badge01..08`, kiểm tra danh sách admin, tạo badge emoji/glyph/ảnh, trao tay, fallback ảnh lỗi.
- UI bảng xếp hạng: người có 3 huy hiệu hiển thị đủ 3; người có ≥4 hiển thị 3 + `+n`; click `+n` mở đúng modal toàn bộ, không mở nhầm `AccountStatsModal`; đóng bằng Esc/backdrop; kiểm tra cả bàn phím.
- UI trang Tài khoản: mục "Huy hiệu của tôi" hiển thị toàn bộ (nhiều hơn 3), có ngày đạt; trạng thái chưa có huy hiệu; responsive.
- `AccountStatsModal` của người chơi khác hiển thị đầy đủ huy hiệu.
- Hồi quy: sort/badge ở leaderboard, modal lịch sử trận, account stats.
- Build + lint + `npm test`.

## 14. Rủi ro và giảm thiểu

| Rủi ro | Giảm thiểu |
|---|---|
| Rule cấu hình sai trao nhầm | Preview bắt buộc trước khi lưu/bật; ADD_ONLY mặc định; test evaluator |
| Lạm phát huy hiệu | `grantLimit`, rarity, tắt badge, báo cáo số lượng |
| Upload độc hại | Admin-only, allowlist, giới hạn size, UUID filename, không SVG |
| Chậm leaderboard | Query theo trang + index; không đánh giá trong read path |
| Mất tính nhất quán khi xóa trận | Award vĩnh viễn theo thiết kế; lưu `metricValue` snapshot |
| Vỡ UI cũ | Giữ code 5 huy hiệu, adapter chuyển tiếp, test hồi quy |

## 15. Việc cần làm ngay khi bắt đầu code

1. Tạo model + DTO + shared types, seed 5 definition.
2. Làm admin CRUD + upload icon + trao tay trước (giá trị thấy được ngay).
3. Chuyển render leaderboard sang definition, thêm cắt 3 + `+n` + modal toàn bộ.
4. Thêm mục "Huy hiệu của tôi" ở `AccountView` và khối huy hiệu trong `AccountStatsModal` (dùng chung `buildAccountStatsView().badges`).
5. Làm evaluator Phase 2 và hook sau khi chốt ranking.
6. Kiểm thử với dữ liệu seed và xác nhận UI trên server thật.

## 16. Hiện trạng triển khai (Phase 1 + 2)

Đã triển khai trên nhánh `feat/admin-managed-badges`:

- Shared: `packages/shared/src/badges.ts` (type rule/view, glyph key, nhãn metric/rarity).
- Server:
  - Model `BadgeDefinition`, `BadgeAward` + `BadgeRepository`.
  - `services/badges/stats.ts` (snapshot thống kê, top1Count, bestWinStreak), `evaluator.ts`, `badgeService.ts`, `iconStorage.ts`.
  - Admin API mount tại `/api/admin/badges`; public `GET /api/badges`; media `/media/badges`.
  - Hook tính lại ADD_ONLY sau khi chốt/sửa ranking và nhập trận offline.
  - Leaderboard trả `players[].badges` đầy đủ + `badgeCatalog`; `/api/accounts/me/stats` và `/:id/stats` trả `badges`.
- Web:
  - Tab Admin "Huy hiệu": danh sách phân trang (10/trang), tạo/sửa, 3 kiểu icon (glyph/emoji/upload), rule builder, giới hạn, trao/thu hồi, tính lại/đồng bộ.
  - Leaderboard: tối đa 3 huy hiệu + `+n`, modal toàn bộ; `AccountView` có mục "Huy hiệu của tôi"; `AccountStatsModal` có khối huy hiệu.
- Seed/backfill:
  ```bash
  node apps/server/scripts/seed-badge-definitions.cjs          # dry-run
  node apps/server/scripts/seed-badge-definitions.cjs --apply  # ghi DB + backfill ADD_ONLY
  ```
- Cấu hình môi trường tuỳ chọn: `BADGE_UPLOAD_DIR` (mặc định `apps/server/uploads/badges`), `BADGE_MAX_FILE_MB` (mặc định 1).
- Điều chỉnh so với kế hoạch ban đầu:
  - `TOP_METRIC` dùng chung `grantLimit` của definition thay vì thêm `topN` riêng.
  - Upload icon là endpoint độc lập `POST /api/admin/badges/icon` (upload trước, gắn URL khi tạo/sửa).
  - Mô tả rỗng được phép (mặc định chuỗi rỗng) để admin tạo huy hiệu nhanh.
  - Xóa definition bị chặn nếu đã từng có award (kể cả đã thu hồi) để giữ lịch sử; dùng tắt thay thế.
- Kiểm chứng: build shared/server/web OK; 159 test pass; lint 0 error; đã thử API và UI thật với huy hiệu tạm (glyph/ảnh, `+n`, modal, trao tay, giới hạn, preview, tab admin) rồi dọn dữ liệu test.

## 17. Seed catalogue huy hiệu cho production

Script: `apps/server/scripts/seed-badge-catalog.cjs` (catalogue tách riêng tại `apps/server/scripts/badge-catalog.cjs`).

```bash
# Chỉ xem trước, không ghi DB
node apps/server/scripts/seed-badge-catalog.cjs

# Thêm các definition còn thiếu (idempotent, không ghi đè definition admin đã sửa)
node apps/server/scripts/seed-badge-catalog.cjs --apply

# Thêm definition + trao ngay cho người đang đạt (ADD_ONLY)
node apps/server/scripts/seed-badge-catalog.cjs --apply --backfill

# Chỉ seed một vài mã
node apps/server/scripts/seed-badge-catalog.cjs --apply --only=STREAK_WIN_5,TOP1_10
```

Lưu ý production:

- Script cần `dist` mới: chạy `npm run build` trước.
- Mặc định **không backfill** để tránh tự trao hàng loạt ngoài ý muốn; bật `--backfill` nếu muốn.
- Chỉ dùng `$setOnInsert` theo `code`, không sửa/xóa definition hay award hiện có.
- Không seed icon `IMAGE` vì script không upload file; dùng glyph/emoji và admin có thể đổi sang ảnh sau.
- 5 huy hiệu mặc định vẫn dùng script cũ `seed-badge-definitions.cjs`.

Catalogue gồm 15 huy hiệu:

| Code | Tên | Điều kiện | Độ hiếm |
|---|---|---|---|
| `MATCHES_10` | Khởi động | 10 trận | COMMON |
| `MATCHES_25` | Bền bỉ 25 trận | 25 trận | COMMON |
| `STREAK_WIN_5` | Chuỗi bất bại | Thắng 5 liên tiếp | RARE |
| `STREAK_WIN_10` | Bất bại tuyệt đối | Thắng 10 liên tiếp | EPIC |
| `STREAK_LOSS_3` | Chuỗi xui | Thua 3 liên tiếp | COMMON |
| `TOP1_10` | Vô địch 10 trận | Đứng nhất 10 trận | EPIC |
| `TOP1_25` | Bá chủ đấu trường | Đứng nhất 25 trận | LEGENDARY |
| `MATCHES_50` | Chiến binh 50 trận | 50 trận | RARE |
| `MATCHES_100` | Bách chiến | 100 trận | EPIC |
| `WINS_25` | 25 trận thắng | 25 trận thắng | RARE |
| `AVG_TOP3` | Top 3 điểm thấp | Top 3 điểm TB thấp nhất (5 trận) | EPIC |
| `AVG_UNDER_6` | Điểm TB ≤ 6 | Điểm TB 5 trận ≤ 6 | RARE |
| `MMR_ELITE_10` | Cao thủ MMR | MMR ≤ 10 | EPIC |
| `DRAWS_5` | Vua hòa | Hòa 5 trận | COMMON |
| `SPECIAL_CUP` | Cúp đặc biệt | Admin trao tay | LEGENDARY |

Có thể chỉnh catalogue trong `badge-catalog.cjs`; test `badgeCatalog.test.cjs` sẽ kiểm tra DTO, code duy nhất và không lẫn 5 huy hiệu legacy.

Thứ tự độ hiếm dùng khi sắp xếp: `COMMON` < `RARE` < `EPIC` < `LEGENDARY` < `MYTHIC` (Thần thoại) < `UNIQUE` (Độc nhất).

## Cập nhật 2026-11-07 — chỉ số mở rộng, bộ lọc chiều, preview

- **Sửa lỗi cửa sổ thời gian:** trước đây `LAST_N` chỉ áp cho metric suy từ trận; `avgPlacement`/`betCount`/`minigameWins`… vẫn tính toàn thời gian. Nay `placementTotals` và `activityTotals` nhận `windowKeys` (mốc N trận gần nhất của chính người đó, gộp trận + hạng + hoạt động), nên mọi metric tôn trọng "N trận gần nhất".
- **Hoạt động lưu chi tiết theo trận:** `BadgeActivityRecord` gồm kèo, minigame (game/context/thắng/score/elapsedMs), tộc đã chọn, vai trò đội trưởng/chủ phòng, số đội. Tổng hợp vẫn giữ nguyên field cũ để fixture không vỡ.
- **26 chỉ số mới:** `winRate`, `top1Rate`, `totalPoints`, `bestPoints`, `worstPoints`, `pointsSpread`, `currentWinStreak`, `bestLossStreak`, `bestDrawStreak`, `roundsPlayed`, `betDraws`, `minigameWinRate`, 5 kỷ lục minigame (`reactionBestMs`, `mathBestScore`, `typingBestMs`, `tugBestScore`, `stopBarBestError`), `captainCount`, `hostCount`, `clanRepeatMax`, `tokenBalance`, `tokenEarned`, `gachaLegendaryCount`, `gachaMythicCount`.
  - Kỷ lục minigame mặc định cần mẫu ≥ 1 (`isBadgeMinigameBestMetric`) để người chưa chơi không thắng nhờ giá trị 0.
- **Bộ lọc chiều** (`filters` trong `TOP_METRIC`/`THRESHOLD`): vai trò (đội trưởng/không đội trưởng/chủ phòng), số đội 2–4, trò minigame, bối cảnh minigame, tộc/hệ, kết quả kèo. `RecentMatchRecord`/`SeriesRecord` thêm `isCaptain`/`isHost`/`teamCount`; trận cũ thiếu dữ liệu bị loại khi bật bộ lọc tương ứng. Trận nhập tay bị loại khi có bộ lọc.
- **Preview trong form admin:** dải icon 14/18/20/32px, chip kèm mốc, chip kèm tên, thẻ bộ sưu tập, hàng ngữ cảnh (avatar + tên + 3 chip) và dòng mô tả rule — tất cả dùng lại component hiển thị thật. Thêm ghi chú "SVG dựng sẵn giữ màu gốc" ở ô màu.
- **Dry-run ứng viên trước khi lưu:** `POST /api/admin/badges/preview-rule` dựng definition tạm trong RAM, chạy đúng evaluator, không ghi DB; giới hạn 20 lần/phút/admin, trả tối đa 50 ứng viên + tổng.
- **Test:** `activityBadges.test.cjs` thêm ca cửa sổ `LAST_N`, kỷ lục minigame, vai trò và tộc lặp lại, bộ lọc chiều. Tổng 242 test pass.
