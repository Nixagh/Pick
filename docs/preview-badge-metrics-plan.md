# Kế hoạch: Preview nhận diện/huy hiệu · Chỉ số tùy chỉnh · Tính năng mới

- Ngày: 2026-11-07
- Nhánh: `feat/preview-badge-metrics`
- Trạng thái: **ĐÃ TRIỂN KHAI Batch 1 (2026-11-07)** — chi tiết ở mục 8.
- Phạm vi: (1) preview avatar/ngoại trang/huy hiệu, (2) mở rộng "Chỉ số" khi tạo huy hiệu, (3) đề xuất tính năng mới.

---

## 0. Hiện trạng (đã kiểm chứng bằng code)

| Hạng mục | Hiện trạng | Bằng chứng |
| --- | --- | --- |
| Preview ảnh avatar nháp ở Tài khoản | **Đã có** — `AvatarPicker` nhận `avatarInput`, lưu khi bấm "Lưu thay đổi" | `apps/web/src/views/AccountView.tsx:299-303` |
| Khung ngoại trang trong `AvatarPicker` | **Cố ý KHÔNG có** (rule người dùng đã chốt) | memory `feedback-cosmetics-gacha-ui`; `AccountView.tsx:299-303` không truyền `cosmetics` |
| Preview nhận diện ghép (avatar + khung + tên) trước khi lưu | **Chưa có** | `AccountView.tsx:185,193` chỉ dùng dữ liệu đã lưu |
| Đổi avatar trong phòng | **Lưu ngay**, không có bước nháp | `apps/web/src/components/RoomProfileManager.tsx:58-96,163-173` |
| Preview ngoại trang trước khi trang bị | **Chưa có** — bấm card là equip; chỉ có thanh "bộ đang dùng" | `apps/web/src/components/cosmetics/CosmeticCollectionSection.tsx:98-130,178-198,249-264` |
| Thumbnail từng món ngoại trang | **Đã có** (56px) | `apps/web/src/components/cosmetics/CosmeticPreview.tsx:15-62` |
| Xem pool/tỉ lệ trước khi quay gacha | **Chưa có** — modal chỉ hiện token, pity, giá | `apps/web/src/components/cosmetics/GachaModal.tsx:175-208` |
| Preview huy hiệu trong form admin | **Đã có nhưng tối giản**: ô 48px cho ảnh upload + ô "Xem trước" 32px/icon 16px | `apps/web/src/views/admin/badges/BadgeFormModal.tsx:406-451,462-478` |
| Preview huy hiệu phản chiếu rarity / milestone / đa kích thước / ngữ cảnh | **Chưa có** — rarity chọn ở `:484-495` không nối vào preview | `BadgeFormModal.tsx:462-495` |
| Component preview dùng chung cho badge/avatar | **Chưa có** (chỉ `CosmeticPreview` cho ngoại trang) | glob `**/*[Pp]review*` trong `apps/web/src` |
| Admin chọn họ/bậc/mô-típ icon SVG | **Chưa có** — chỉ GLYPH (14 key) / EMOJI / upload ảnh | `BadgeFormModal.tsx:350-451`; `packages/shared/src/badges.ts:1-20` |
| Art dựng sẵn | 37 mô-típ, 7 khung, **1 họ** (`MATCHES`, 4 bậc) — nằm ở script offline | `apps/server/scripts/badge-art.cjs:616-631` (exports `{frames, motifs, fallbackGlyph, families, familyOf, setTierMark}`) |
| "Chỉ số" khi tạo huy hiệu | 26 metric cứng, 4 loại rule | `packages/shared/src/badges.ts:28-94`; `apps/server/src/dtos/badge.ts:9-81` |
| Dry-run "ai sẽ nhận" | **Đã có**, nhưng chỉ chạy trên badge **đã lưu** | `apps/server/src/routes/adminBadgeRoutes.ts:97-103`; `badgeService.ts:330-345` (`previewCandidates(definition)` nhận object, không cần DB) |

### 0.1 Hai khoảng trống đáng chú ý phát hiện khi khảo sát

1. **`window` bị bỏ qua với metric hạng/hoạt động.** `metricValue` (`apps/server/src/services/badges/stats.ts:174-323`) chỉ áp `LAST_N` cho metric suy từ `matches`. Metric hạng lấy `entry.placements` (`buildPlacementMap(rooms)` — `apps/server/src/services/leaderboard/placements.ts:179`, không có tham số window), metric hoạt động lấy `entry.activity` (`buildBadgeActivity(rooms)` quét toàn bộ trận — `activityStats.ts:24-109`). Chọn "N trận gần nhất" cho `avgPlacement`/`betCount`/`minigameWins`… **âm thầm trả số toàn thời gian**. Đây là lỗi im lặng, nên sửa trước khi mở rộng metric.
2. **`betDraws` đã được tính nhưng không dùng được.** `BadgeActivityMetrics.betDraws` tồn tại (`stats.ts:12`, `activityStats.ts:12,58,101`) nhưng không có trong `BadgeMetric` (`badges.ts:28-54`) → admin không chọn được. Thêm vào là gần như miễn phí.

---

## 1. P0 — Sửa cửa sổ thời gian cho mọi nhóm metric (tiền đề cho mục 3)

**Vì sao trước:** mở thêm metric khi `window` nói một đằng tính một nẻo sẽ nhân bản lỗi ra hàng chục chỉ số mới.

- Truyền tập trận đã cắt theo window xuống tầng tính hạng/hoạt động thay vì tổng toàn cục:
  - `buildPlacementMap(rooms, allowedMatchKeys?)` và `buildBadgeActivity(rooms, allowedMatchKeys?)` nhận `Set<matchKey>` (hoặc `roomCode + playedAt`) theo cửa sổ của từng người.
  - Vì window là **theo người** (`LAST_N` = N trận gần nhất của chính người đó), cache hiện tại (`BADGE_ACTIVITY_TTL_MS = 30 phút`, `activityStats.ts:5,111-129`) chỉ dùng được cho `ALL_TIME`. Giữ cache cho `ALL_TIME`; với `LAST_N` tính từ bản ghi trận đã nạp (không quét DB thêm).
- **Phương án thay thế rẻ hơn** (nếu không muốn đụng tầng leaderboard): khai báo rõ metric nào hỗ trợ window, **ẩn/khoá ô "Cửa sổ"** trong form với metric không hỗ trợ, và ghi chú "chỉ toàn thời gian". Không âm thầm nữa.
- Test: thêm ca `LAST_N=3` cho `avgPlacement`, `betCount`, `minigameWins` trong `apps/server/test/` (bộ test badge hiện có), khẳng định giá trị khác `ALL_TIME`.
- Đo: in thời gian `previewCandidates` trước/sau trên DB QA (số trận thật) để chắc không đội chi phí.

**Quyết định D1:** sửa tận gốc (truyền window) hay khoá UI + ghi chú?

---

## 2. Preview (mục 1 của yêu cầu)

Nguyên tắc: **tái sử dụng đúng component đang render thật**, không vẽ lại một bản "gần giống". Mọi preview mới đều là wrapper quanh `BadgeIcon`/`AchievementBadge`/`PlayerAvatar`/`PlayerName`.

### 2.1 Component dùng chung (mới)

- `apps/web/src/components/preview/BadgePreview.tsx`
  - Props: `definition` (các field đang nhập trong form) + `variant: 'chip' | 'chip-label' | 'collection' | 'bare'` + `size`.
  - Bên trong gọi **`AchievementBadge`** (`apps/web/src/components/AchievementBadge.tsx:20-43`) cho biến thể chip — tự có icon 18px + số milestone; gọi **`BadgeCollection`** (`BadgeCollection.tsx:29-75`) cho biến thể thẻ 40px + chip rarity.
  - `milestone` suy từ rule giống server (`badgeService.ts:53-59`: THRESHOLD→`value`, STREAK/TOP1_COUNT→`count`) — chuyển helper này sang `packages/shared/src/badges.ts` để client/server dùng một nguồn.
  - Dời pattern màu lặp 4 nơi (`${color}55`/`${color}1a`) vào `lib/badgeUi.ts` thành `badgeChipStyle(color)`.
- `apps/web/src/components/preview/IdentityPreview.tsx`
  - Props: `displayName`, `avatarUrl`, `cosmetics`, `size: 'sm'|'md'|'lg'`.
  - Ghép `PlayerAvatar` (có khung, `PlayerAvatar.tsx:64-71`) + `PlayerName` (`PlayerName.tsx:20-76`) — đúng bộ nhận diện ngoài sảnh/leaderboard.
  - **Không** dùng trong `AvatarPicker` (giữ rule "ô Ảnh đại diện không gắn khung").

### 2.2 Form huy hiệu admin — thay preview tối giản bằng panel thật

`apps/web/src/views/admin/badges/BadgeFormModal.tsx`

- Thay khối `:462-478` bằng **panel "Xem trước"** gồm:
  1. Dải kích thước thật: 14px (RecapCard), 18px (chip leaderboard), 20px/ô 40px (BadgeCollection), 32px (admin list) — cùng lúc, để thấy icon có đọc được ở 14px không.
  2. Biến thể chip **kèm số milestone** và chip **kèm tên** (`showLabel`), lấy milestone từ rule đang chọn.
  3. Thẻ ngữ cảnh: một hàng giả lập leaderboard (avatar + `PlayerName` + 3 badge, badge đang sửa nằm đầu) và một thẻ Tài khoản.
  4. Chip rarity thật (`BADGE_RARITY_STYLES`, `lib/badgeUi.ts:6-14`) đổi theo `rarity` đang chọn.
  5. Dòng mô tả rule bằng chữ: `describeBadgeRule(buildRule())` (`lib/badgeUi.ts:45-64`) — cập nhật ngay khi đổi loại điều kiện/chỉ số/ngưỡng.
- **Cảnh báo màu SVG:** với `iconType='IMAGE'` trỏ `/media/badges/*.svg`, đổi `color` **không** đổi màu SVG (màu sinh offline). Hiện form không nói gì → thêm ghi chú rõ tại ô màu, tránh admin tưởng đã đổi.
- **"Ứng viên sẽ nhận" trước khi lưu**: thêm `POST /api/admin/badges/preview-rule` nhận `{rule, awardMode, tracking, grantLimit, tiePolicy, tieBreak}` → dựng definition tạm trong RAM → gọi lại `previewCandidates` (đã nhận object, `badgeService.ts:330-345`) → trả top N + `existingCount`. Form gọi debounce 600ms khi rule đổi, hiện "12 người sẽ nhận · 3 người đã có". **Không ghi DB.**
  - Chống lạm dụng: giới hạn tần suất (ví dụ 10 lần/phút/admin) và `limit` trả về ≤ 50; đây là endpoint admin đã xác thực.

### 2.3 Chọn icon dựng sẵn từ admin (**NGOÀI PHẠM VI** đợt này — D2 hoãn sang Batch 2)

Hiện muốn badge mới có art phải sửa `badge-art.cjs` + chạy `badges:assets` + `badges:icons`. Đề xuất mở trong UI:

- Tách `render()` (`apps/server/scripts/build-badge-icons.cjs:110-144`) sang `apps/server/scripts/badge-render.cjs` để **build script và server cùng dùng** (badge-art đã export sẵn hàm thuần, không phụ thuộc môi trường).
- `GET /api/admin/badges/icon-gallery` → trả `{motifs: 37 key + tên gợi ý, frames: 7, families: 1, tiers}` đọc từ `badge-art.cjs` + manifest `badge-icons.json`.
- `POST /api/admin/badges/icon-render` `{motif, frame|rarity, tier, color, name}` → render SVG → ghi qua `iconStorage.ts` (đã có, dùng cho upload) → trả `url`.
- Form thêm bước "Chọn mô-típ" bên cạnh GLYPH/EMOJI/Ảnh: lưới 37 mô-típ render thử ở 48px, chọn khung theo rarity, chọn bậc 1–4.
- **Giữ rule thiết kế đã chốt** (memory `feedback-badge-icon-design`): 1 icon riêng/badge; bậc phải **đổi silhouette** chứ không thêm chấm đếm; khung = họ, ánh kim = rarity. Gallery không được sinh biến thể "cùng hình khác số sao".
- Chi phí: ~1 ngày server + 1 ngày UI. Rủi ro: `require` script `.cjs` từ server TS (đã có tiền lệ `scripts/env.cjs`), và phải thêm `badge-render.cjs` vào danh sách `SCRIPTS` của `tools/deploy.cjs` nếu PROD cần render.

### 2.4 Tài khoản — preview nhận diện trước khi lưu

`apps/web/src/views/AccountView.tsx`

- Thêm card **"Xem trước nhận diện"** ngay dưới khối hồ sơ, dùng `IdentityPreview` với **giá trị nháp** (`displayNameInput`, `avatarInput`) + `cosmetics` đang trang bị.
- Nút chuyển "Hiện tại ↔ Sau khi lưu" để so sánh; chỉ hiện khi có thay đổi nháp.
- **Không** truyền `cosmetics` vào `AvatarPicker` (giữ nguyên rule cũ).
- Tab "Bộ sưu tập": thanh preview `:249-264` nâng lên dùng `IdentityPreview` cỡ lớn hơn (64px) + cho xem ở 3 cỡ.

### 2.5 Tủ đồ — "Thử đồ" không đụng luồng equip

`apps/web/src/components/cosmetics/CosmeticCollectionSection.tsx`

- **Giữ nguyên** bấm card = equip optimistic (rule đã chốt, memory `feedback-cosmetics-gacha-ui` mục 16).
- Thêm **hành động phụ** trên mỗi card: nút nhỏ "Thử" (hoặc nhấn giữ) → mở `CosmeticTryOnModal`: `IdentityPreview` lớn với món đó ghép vào bộ đang dùng, hiện cả 5 slot, nút "Trang bị món này" (gọi đúng `handleEquip` hiện có) và "Đóng".
- Món chưa sở hữu: vẫn mở được modal thử (để ngắm trước khi quay) nhưng nút trang bị khoá + ghi "Chưa sở hữu".
- Không thêm request mới: dùng catalogue đã tải một lần/phiên.

### 2.6 Trong phòng — bước nháp cho avatar (**NGOÀI PHẠM VI**, D3 = giữ lưu ngay)

`RoomProfileManager.tsx:58-96` đang emit `UPDATE_PLAYER_PROFILE` ngay khi chọn ảnh. Đề xuất: chọn ảnh → hiện `IdentityPreview` + "Áp dụng"/"Huỷ"; chỉ emit khi Áp dụng. Ảnh hưởng người đang trong sảnh/draft nên cần chốt riêng.

### 2.7 Gacha — xem pool & tỉ lệ trước khi quay

`GachaModal.tsx:175-208`: thêm nút **"Xem pool & tỉ lệ"** mở ngăn kéo:
- Tỉ lệ theo rarity từ `config.gacha.rarityWeights` (đã dùng để sinh ô dummy trong `GachaReel.tsx:44-77`).
- Lưới món có thể trúng (catalogue đã có sẵn ở client), nhóm theo rarity, đánh dấu món **đã sở hữu** (sẽ thành refund) và pity hiện tại.
- Không gọi API mới nếu catalogue + config đã trong store; chỉ đọc.

### 2.8 [ĐÃ LÀM] Bấm avatar để phóng to ảnh

- `PlayerAvatar` (`apps/web/src/components/PlayerAvatar.tsx`) thêm prop `zoomable` (mặc định bật). Khi có `avatarUrl` và ảnh không lỗi, avatar render thành `<button>` mở `AvatarLightbox` (`apps/web/src/components/AvatarLightbox.tsx`): portal ra `body`, `z-[160]` (trên badges z-75, gacha z-120, chat nổi z-150), ảnh tròn `min(64vw,360px)` + khung ngoại trang phóng cùng tỉ lệ, tên người chơi, nút "Đóng".
- Đóng bằng ESC / bấm nền / nút Đóng; dùng `useModalA11y` nên có khóa cuộn nền + focus trap + khôi phục focus.
- Handler gọi `preventDefault` + `stopPropagation` để bấm avatar ở hàng leaderboard **không** mở luôn modal "Chi tiết người chơi".
- Tắt `zoomable` ở 4 chỗ avatar nằm trong `<button>` khác: dropdown admin nhập trận offline, thẻ kèo `BetPanel`, `CheatSheetPanel`, nút hồ sơ trong phòng (`RoomProfileManager`).
- Đã kiểm chứng trên `localhost:4000`: mở từ header và từ hàng leaderboard; ESC/nút/backdrop đều đóng; `body`/`html` overflow được khóa rồi khôi phục; bảng Cheat Sheet không sinh nút zoom; bấm ô khác trong hàng vẫn mở "Chi tiết người chơi".

### 2.9 Ghi chú triển khai

`AvatarLightbox` dùng chung cho mọi nơi có avatar; khi làm `IdentityPreview` (2.1) thì tái dùng chính modal này cho phần ảnh lớn.

---

## 3. "Chỉ số" tùy chỉnh khi tạo huy hiệu (mục 2 của yêu cầu)

Ba lớp tăng dần tự do. **Khuyến nghị làm Lớp A + B trước**, Lớp C chỉ khi admin thật sự cần công thức.

### Lớp A — Thêm metric dựng sẵn từ dữ liệu ĐÃ lưu (rẻ, không cần thu thập mới)

| Metric đề xuất | Nhãn tiếng Việt | Nguồn | Ghi chú chi phí |
| --- | --- | --- | --- |
| `betDraws` | Số kèo hòa | `activityStats.ts:12,58` **đã tính sẵn** | gần như 0 |
| `winRate` | Tỉ lệ thắng | `matches` (W/mẫu) | 0 |
| `top1Rate` | Tỉ lệ đứng nhất | `top1Count / matches` | 0 |
| `totalPoints` | Tổng điểm (thấp = mạnh) | `RecentMatchRecord.points` | 0 |
| `bestPoints` / `worstPoints` | Điểm tốt nhất / xấu nhất | nt | 0 |
| `pointsSpread` | Độ dao động điểm (max−min) | nt | 0 |
| `currentWinStreak` | Chuỗi thắng hiện tại | `matches` (khác `bestWinStreak`) | 0 |
| `bestLossStreak` / `bestDrawStreak` | Chuỗi thua / hòa dài nhất | `bestStreak(matches, …)` đã có (`stats.ts:129`) | 0 |
| `roundsPlayed` | Tổng số ván đã đấu | `RecentMatchRecord.rounds` | 0 |
| `minigameWinRate` | Tỉ lệ thắng minigame | `activity.minigameWins / Plays` | 0 |
| `minigameBest` (theo trò) | Kỷ lục Reaction/Typing/Math/Tug/StopBar | `MiniGameRecord.entries[].score/elapsedMs` (`packages/shared/src/types.ts:309-324`) | chiều `game`, xem Lớp B; hướng tốt/xấu lấy từ `MiniGameRanking` (`packages/shared/src/minigame.ts:8,30-71`) |
| `captainCount` | Số lần làm đội trưởng | `room.captains` + map userId (đã có trong `activityStats.ts:75-83`) | thấp |
| `hostCount` | Số lần làm chủ phòng | `room.hostId` + map userId | thấp |
| `clanRepeatMax` | Số lần chọn cùng một tộc nhiều nhất | cần đổi `clanIds: Set` → `Map<id,count>` (`activityStats.ts:17,91`) | thấp |
| `tokenBalance` | Token hiện có | `User.gachaTokens` | 0 |
| `tokenEarned` | Tổng token đã nhận | `CosmeticTokenTransaction` kind `REWARD_*` | cần aggregation, đo trước |
| `gachaLegendaryCount` / `gachaMythicCount` | Số lần quay ra Legendary/Mythic | `CosmeticGachaPull.results` | cần aggregation, đo trước |
| `matchesLastDays` | Số trận trong N ngày | `RecentMatchRecord.lockedAt` + window mới `LAST_DAYS` | thấp |

Mỗi metric mới phải thêm đồng bộ **4 chỗ**: `packages/shared/src/badges.ts` (`BadgeMetric` + `BADGE_METRIC_LABELS`), `apps/server/src/dtos/badge.ts` (`BadgeMetricSchema`), `apps/server/src/services/badges/stats.ts` (`metricValue` + phân nhóm sample), `apps/server/src/services/badges/evaluator.ts` (`isCountMetric` nếu là số đếm — ảnh hưởng cách hiển thị milestone/làm tròn).

### Lớp B — Bộ lọc chiều (tự do tổ hợp, không cần công thức)

Thêm `filters?: BadgeMetricFilters` vào `TopMetricRule`/`ThresholdRule`:

```ts
export interface BadgeMetricFilters {
  role?: 'CAPTAIN' | 'MEMBER' | 'HOST';        // cần bổ sung role vào RecentMatchRecord
  minigame?: MiniGameId;                        // REACTION | MATH | TYPING | TUG | STOP_BAR
  minigameContext?: 'FIRST_PICK' | 'PICK';
  clanId?: string;                            // chọn từ Clan.model (Tộc/Hệ game)
  teamCount?: number;                         // phòng 2/3/4 đội
  betOutcome?: 'WIN' | 'LOSS' | 'DRAW';
  includeManualMatches?: boolean;             // đã có, dời vào đây cho nhất quán
}
```

- Ý nghĩa: **một metric × nhiều chiều** → ví dụ "Thắng minigame REACTION ≥ 10", "Làm đội trưởng ≥ 25 trận", "Chọn tộc X ≥ 5 lần", "Tỉ lệ thắng khi phòng 4 đội ≥ 60%".
- UI: hàng "Bộ lọc" thu gọn được trong form, chỉ hiện chiều **có ý nghĩa với metric đang chọn** (ẩn `minigame` khi chọn `wins`).
- Server: `buildBadgeActivity`/`buildPlacementMap` nhận filters; `role`/`teamCount` cần mở rộng `RecentMatchRecord` (`apps/server/src/services/leaderboard/types.ts:58-66`) — đây là phần tốn nhất của Lớp B, cần đo ảnh hưởng lên leaderboard (dùng chung `collectAccountHistories`).
- **Ràng buộc an toàn:** zod `.strict()`, chỉ nhận key trong whitelist; `clanId` phải tồn tại; `teamCount` 2–4; chặn filters rỗng vô nghĩa.

### Lớp C — Chỉ số công thức + điều kiện tổ hợp (**NGOÀI PHẠM VI** đợt này, D4 = A+B)

```ts
export interface FormulaMetricRule {
  type: 'FORMULA';
  // AST whitelist, KHÔNG chuỗi tự do
  expr: MetricExpr;
  order: 'ASC' | 'DESC';
  window: BadgeWindow;
  minSample?: number;
}
export type MetricExpr =
  | { op: 'metric'; metric: BadgeMetric }
  | { op: 'const'; value: number }
  | { op: 'add'|'sub'|'mul'|'div'|'min'|'max'; args: [MetricExpr, MetricExpr] }
  | { op: 'round'|'abs'|'clamp'; args: MetricExpr[] };

export interface CompositeRule {
  type: 'COMPOSITE';
  logic: 'AND' | 'OR';
  conditions: Array<ThresholdRule | StreakRule | Top1CountRule>; // tối đa 5, không lồng COMPOSITE
}
```

- Ví dụ admin dựng được: `(betWins / betCount) * 100 ≥ 70` với `betCount ≥ 20`; hoặc `matches ≥ 50 AND winRate ≥ 0.6 AND minigameWins ≥ 10`.
- **An toàn tuyệt đối:** không `eval`/`new Function`; duyệt AST đệ quy, giới hạn độ sâu ≤ 6 và số node ≤ 25; chia cho 0 → trả 0 + đánh dấu `provisional`; mọi metric lá phải thuộc enum đã biết.
- Thêm rule `BETWEEN` (`min ≤ metric ≤ max`) và window `LAST_DAYS` / `SEASON` (xem mục 4.2) nếu cần.
- UI: bộ dựng công thức dạng cây thu gọn (mỗi node một dòng, nút +/−), **không** cho nhập chuỗi. Kèm ô "Giá trị thử với người dùng bất kỳ" (chọn 1 user → gọi `preview-rule` trả giá trị) để admin tự kiểm chứng.
- Chi phí: ~2–3 ngày (shared + zod + evaluator + UI + test). Rủi ro chính là UI phức tạp và metric lá chưa hỗ trợ window (P0 phải xong trước).

### 3.1 Tương thích ngược & migration

- Mọi field mới đều **optional** → definition cũ đọc/ghi nguyên trạng, không cần migration dữ liệu.
- `BadgeRuleSchema` là `discriminatedUnion` + `.strict()` (`dtos/badge.ts:44-81`) → thêm nhánh mới không phá nhánh cũ.
- **Cảnh báo index:** memory `atlas-stale-index-on-field-drop` — đợt này **không xoá field nào**, chỉ thêm, nên không vướng index cũ. Nếu sau này đổi tên field thì phải rà index Atlas trước.
- `BADGE_METRIC_LABELS` là `Record<BadgeMetric, string>` → thêm metric bắt buộc thêm nhãn, TS sẽ bắt thiếu (tốt).

### 3.2 Hiệu năng

- Đường nóng: `previewCandidates` → `buildBadgeStats` + `loadBadgeActivity` (cache 30 phút) + `buildPlacementMap`. Thêm metric Lớp A từ `matches`/`activity` **không thêm lần quét DB**.
- `tokenEarned`/`gachaLegendaryCount` cần đọc sổ cái/lượt quay → **chỉ nạp khi có badge dùng metric đó**, và cache cùng TTL 30 phút; đo trên QA trước khi bật.
- Lớp B `role`/`teamCount` mở rộng bản ghi trận dùng chung leaderboard → phải đo cả API leaderboard, không chỉ badge.

---

## 4. Đề xuất tính năng mới (mục 3 của yêu cầu)

Xếp theo **giá trị / chi phí**, ưu tiên thứ đã có dữ liệu nhưng chưa có UI.

### 4.1 P1 — Rẻ, dữ liệu đã nằm sẵn trong DB

| Tính năng | Vì sao đáng | Nền đã có | Chi phí |
| --- | --- | --- | --- |
| **Lịch sử token + lịch sử quay gacha** | Người chơi hiện không xem được token từ đâu ra / đã quay gì → dễ nghi ngờ cấp thiếu. Sổ cái đã ghi đầy đủ | `CosmeticTokenTransaction.model.ts` (kind, amount ±, roomCode, dedupeKey, note), `CosmeticGachaPull.model.ts` (results isNew/refund, tokensAfter) | ~1 ngày: 2 endpoint phân trang + 2 ngăn kéo trong Tài khoản |
| **Thống kê & kỷ lục minigame cá nhân** | `matchSummary.minigames` đã lưu từng phiên nhưng **không UI nào đọc**; vừa là tính năng vừa nạp metric cho Lớp A/B | `MiniGameRecord` (`types.ts:309-324`), `MINIGAME_DEFINITIONS.ranking` | ~1–1.5 ngày |
| **Lịch sử kèo cá nhân + chuỗi đúng** | Bet đã gắn `userId`, đã dùng tính badge nhưng người chơi không xem lại được kèo của mình xuyên trận | `room.bets[].userId`, `calculateBetSettlement` | ~1 ngày |
| **Hộp "Thành tích mới"** | Huy hiệu/token mới hiện chỉ hiện qua toast thoáng qua; không có dấu vết | `BadgeAward`, `CosmeticTokenTransaction`, `DATA_CHANGED` đã có scope | ~1 ngày (inbox nhẹ, chưa cần push) |

### 4.2 P2 — Trung bình, mở khoá hệ thống dài hạn

- **[KHÔNG LÀM — bác bỏ 2026-12-12] Mùa giải (Season) + BXH theo mùa + thưởng cuối mùa.** `seasonId`/`BADGE_SEASON_ALL` (`packages/shared/src/badges.ts:96`) **đã chừa sẵn** trong schema và unique index `(badgeCode, userId, seasonId)`; chỉ thiếu Season model + UI + window `SEASON`. Đây là mảnh ghép khiến huy hiệu "đương kim" (LIVE) và phần thưởng ngoại trang có ý nghĩa dài hạn. Chi phí ~3–4 ngày. **Quyết định D5 — đã chốt không làm, lý do ở `docs/format-stats-bet-payment-plan.md` mục 10.**
- **Recap server-side + OG link (P5 đã ghi trong `docs/recap-profile-badges-plan.md`).** Share lên Zalo/FB hiện chỉ ra ảnh tải tay. **Ràng buộc:** PROD đang HTTP-only (memory `deploy-http-only`) → crawler OG không đọc được; cần HTTPS hoặc chấp nhận chỉ tải ảnh. Nên làm phần render server-side trước, OG để sau.
- **OBS/broadcast overlay** (scoreboard, pick ticker, QR join) — đã nêu trong `PROJECT_REVIEW.md` Phase 3; phòng đã có sẵn `ROOM_STATE_UPDATE` để nuôi overlay, chỉ cần route read-only + token riêng.

### 4.3 P3 — Lớn hơn, cần chốt riêng

- **Nhiệm vụ hằng ngày/tuần + điểm danh** → thưởng token qua `cosmeticRewardService` (đã có `dedupeKey` chống cấp trùng). Chưa có code nào.
- **Đối thủ truyền kiếp (H2H đầy đủ)** — `buildRivals` (`apps/server/src/services/leaderboard/placements.ts`) đã tính top 6 và hiện ở tab "rivals" của `AccountStatsModal`; mở thành trang riêng + kỷ lục đối đầu.
- **Spin provably-fair (commit–reveal)** — tăng niềm tin cho Spin V2; đã nêu trong review, chưa làm.
- **Admin audit log + RBAC** — hiện admin một vai trò; thêm sổ ghi hành động (ai sửa badge/cấp token/xoá trận).

### 4.4 P4 — Chưa nên làm bây giờ

Auction Draft, Duck Race, ELO/Glicko, tournament bracket, Redis adapter/scale ngang. Tất cả đều lớn, chưa có nhu cầu thực tế đo được, và `PROJECT_REVIEW.md` đã liệt kê ở Phase 3.

### 4.5 Batch đã chốt

**Batch 1 (đợt này — D6):** P0 mục 1 + Preview 2.1/2.2/2.4/2.5/2.7 + Chỉ số **Lớp A + B** + "Lịch sử token & lịch sử quay gacha". Chi tiết phạm vi ở mục 7.1.
**Batch 2 (chưa chốt ngày):** icon gallery 2.3 + thống kê/kỷ lục minigame + lịch sử kèo xuyên trận.
**Batch 3 (chốt 2026-12-12):** Season bị bác bỏ (D5); inbox thành tích vẫn để ngỏ; Lớp C chỉ mở lại nếu admin thật sự cần công thức.

Lý do: Batch 1 đều là UI/chỉ số trên dữ liệu đã có, không đổi schema phòng, không đụng luồng trận đang chạy → rủi ro thấp, thấy được ngay. Phần duy nhất chạm tầng dùng chung là `RecentMatchRecord` (cho `role`/`teamCount` của Lớp B) → phải đo cả API leaderboard.

---

## 5. Thứ tự triển khai & kiểm chứng

1. **P0 window** (mục 1) + test badge → chạy `npm test` (hiện 236 ca).
2. **Shared**: helper `milestoneFromRule`, `badgeChipStyle`, metric mới + nhãn, (filters/AST nếu được duyệt).
3. **Server**: `metricValue`/`evaluator`/`dtos` + endpoint `preview-rule` (+ `icon-gallery`/`icon-render` nếu D2).
4. **Web**: `BadgePreview`/`IdentityPreview` → nối vào `BadgeFormModal`, `AccountView`, `CosmeticCollectionSection`, `GachaModal`.
5. **Kiểm chứng**: `npm run build`, `npm test`, `npm run lint`; chạy phòng test thật trên `localhost:4000` theo harness đã có (memory `browser-use-verify-harness`, `host-gated-summary-fixture`) để soi preview ở kích thước thật; đo `previewCandidates` trước/sau.
6. **Docs**: cập nhật `docs/admin-managed-badges-plan.md` (trạng thái + chỉ số mới) và `docs/cosmetics-gacha-plan.md` (thử đồ/pool).
7. **Deploy**: `npm run build` → `node tools/deploy.cjs` (dry-run) → `--apply`; nhớ thêm script mới vào `SCRIPTS` trong `tools/deploy.cjs` nếu có; PROD cần `restart` trong console Pterodactyl.

**Không làm trong đợt này:** đổi schema phòng, đụng luồng draft/minigame đang chạy, migration xoá field, thêm dependency mới.

---

## 6. Rủi ro & cách đỡ

| Rủi ro | Đỡ |
| --- | --- |
| Preview "đẹp hơn thật" do vẽ lại | Chỉ wrap component thật (`AchievementBadge`, `BadgeCollection`, `PlayerAvatar`, `PlayerName`); test ảnh ở 14/18/20/32px |
| `preview-rule` bị gọi dồn làm chậm server | Debounce 600ms + giới hạn 10 lần/phút/admin + `limit ≤ 50` + không ghi DB |
| Metric mới làm chậm badge/leaderboard | Chỉ nạp nguồn mới khi có badge dùng; cache TTL 30 phút; đo trên QA trước |
| Công thức Lớp C bị lạm dụng / treo | AST whitelist, sâu ≤ 6, node ≤ 25, không `eval`, chia 0 → 0 + provisional |
| Icon gallery phá rule thiết kế | Khung = họ, ánh kim = rarity, bậc đổi silhouette; không sinh biến thể chấm đếm |
| Vi phạm rule UI cũ | Giữ `AvatarPicker` không khung; giữ equip optimistic; thuật ngữ "ngoại trang" |
| Thêm field mới vướng index Atlas | Đợt này chỉ thêm, không xoá/đổi tên field |

---

## 7. Quyết định đã chốt (2026-11-07)

| # | Câu hỏi | Chốt | Hệ quả |
| --- | --- | --- | --- |
| D1 | Cửa sổ `LAST_N` bị bỏ qua | **Sửa tận gốc** | Truyền tập trận theo cửa sổ xuống `buildPlacementMap`/`buildBadgeActivity`; cache 30 phút chỉ cho `ALL_TIME`; thêm test khẳng định `LAST_N ≠ ALL_TIME`. Làm **đầu tiên**. |
| D2 | Icon gallery trong admin | **Hoãn sang Batch 2** | Đợt này giữ GLYPH/EMOJI/upload; chỉ thêm ghi chú "màu không đổi được SVG dựng sẵn" vào ô màu (mục 2.2). |
| D3 | Avatar trong phòng | **Giữ lưu ngay** | Không đụng `RoomProfileManager`; mục 2.6 **loại khỏi phạm vi**. |
| D4 | Mức tự do của Chỉ số | **Lớp A + B** | ~18 metric mới + `filters` (role/minigame/context/clanId/teamCount/betOutcome). **Không** làm Lớp C (công thức AST/COMPOSITE) đợt này. |
| D5 | Mùa giải | **[KHÔNG LÀM]** — chốt 2026-12-12 | `seasonId` tiếp tục `'ALL'`; window `SEASON` không thêm. Lý do: `docs/format-stats-bet-payment-plan.md` mục 10. |
| D6 | Tính năng mới đợt đầu | **Batch 1** | Chỉ "Lịch sử token + lịch sử quay gacha". Thống kê minigame / lịch sử kèo / inbox để Batch 2–3. |
| D7 | Phạm vi preview | **Admin + người dùng** | Làm 2.1, 2.2, 2.4, 2.5, 2.7. Giữ `AvatarPicker` không khung và equip optimistic. |

### 7.1 Phạm vi đợt này (đã chốt)

1. **P0** — sửa cửa sổ thời gian cho mọi nhóm metric (mục 1) + test.
2. **Preview** — `BadgePreview`/`IdentityPreview` dùng chung (2.1); panel preview + `preview-rule` trong form admin (2.2); card "Xem trước nhận diện" ở Tài khoản (2.4); nút "Thử đồ" trong tủ đồ (2.5); "Xem pool & tỉ lệ" trước khi quay (2.7); **bấm avatar phóng to (2.8 — đã làm)**.
3. **Chỉ số Lớp A + B** — metric mới + bộ lọc chiều (mục 3), đồng bộ 4 chỗ shared/dtos/stats/evaluator; mở rộng `RecentMatchRecord` cho `role`/`teamCount` và **đo ảnh hưởng lên leaderboard**.
4. **Tính năng** — lịch sử token + lịch sử quay gacha (mục 4.1, 2 endpoint phân trang + 2 ngăn kéo trong Tài khoản).

**Ngoài phạm vi:** Lớp C, icon gallery/render runtime, Season, bước nháp avatar trong phòng, thống kê minigame, lịch sử kèo, inbox thành tích, recap OG, OBS overlay. Không đổi schema phòng, không đụng luồng draft/minigame, không thêm dependency.

---

## 8. Trạng thái triển khai Batch 1 (2026-11-07)

| Hạng mục | Trạng thái | Ghi chú |
| --- | --- | --- |
| P0 — cửa sổ `LAST_N` cho metric hạng/hoạt động | **Xong** | `placementTotals`/`activityTotals` nhận `windowKeys`; hoạt động lưu chi tiết từng trận; test `LAST_N ≠ ALL_TIME` |
| 2.1 `BadgePreview` + `IdentityPreview` | **Xong** | Bọc `AchievementBadge`/`BadgeIcon`/`PlayerAvatar`/`PlayerName` thật |
| 2.2 Panel preview + `POST /preview-rule` | **Xong** | Đa kích thước, chip mốc/tên, thẻ bộ sưu tập, ngữ cảnh; dry-run ứng viên debounce 600ms, giới hạn 20 lần/phút |
| 2.3 Icon gallery/render runtime | **Hoãn** (D2) | Chưa làm |
| 2.4 Card "Xem trước nhận diện" ở Tài khoản | **Xong** | Toggle bản đang lưu / sau khi lưu; `AvatarPicker` vẫn không khung |
| 2.5 "Thử đồ" trong tủ đồ | **Xong** | Nút phụ trên mỗi thẻ, không đổi luồng equip lạc quan |
| 2.6 Nháp avatar trong phòng | **Ngoài phạm vi** (D3) | Giữ lưu ngay |
| 2.7 Pool & tỉ lệ trước khi quay | **Xong** | Đọc config/catalogue sẵn có |
| 2.8 Bấm avatar phóng to | **Xong** | `AvatarLightbox` dùng chung |
| 3. Lớp A (26 chỉ số mới) | **Xong** | Gồm `betDraws` đã tính sẵn và 5 kỷ lục minigame |
| 3. Lớp B (bộ lọc chiều) | **Xong** | `RecentMatchRecord` thêm vai trò/số đội; lọc trận, hoạt động và kỷ lục |
| 3. Lớp C (công thức AST) | **Hoãn** (D4) | Không làm đợt này |
| 4.1 Lịch sử token + lượt quay | **Xong** | 2 endpoint phân trang + modal 2 tab trong Tài khoản |
| D5 Season / 4.2–4.4 | **[KHÔNG LÀM]** | Season bác bỏ 2026-12-12; 4.2–4.4 vẫn để ngỏ |

**Kiểm chứng:** `npm run build` pass, `npm test` 242/242, `npm run lint` 0 lỗi (17 warning cũ). Trên `localhost:4000`: card nhận diện + toggle, lịch sử token 30 mục/lượt quay 15 mục, modal Thử đồ, drawer pool (0.5/5/14.5/30/50%), form admin hiện panel preview và "1 người sẽ nhận", bộ lọc vai trò đổi mô tả + tính lại ứng viên về 0.
