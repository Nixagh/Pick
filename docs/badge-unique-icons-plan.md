# Kế hoạch: mỗi huy hiệu một icon độc nhất (SVG/PNG)

- Ngày lập: 2026-11-05
- Nhánh: `feat/badge-unique-icons`
- Trạng thái: **Đã triển khai trên nhánh `feat/badge-unique-icons`, QA xong ở DB QA** (D1 = A SVG, D2 = repo, D3 = `?v=`, D4 = bake màu, D5 = migrate, D6 = khung theo rarity). PROD còn chờ deploy + migrate.
- Phạm vi: 37 huy hiệu trong catalogue seed + asset icon, route tĩnh, script migrate DB đang chạy
- Mục tiêu: bỏ tình trạng nhiều huy hiệu dùng chung một glyph; mỗi huy hiệu có một hình icon riêng, đọc được ở cỡ 14px

## 1. Hiện trạng

Nguồn seed:

- `apps/server/scripts/badge-catalog.cjs` — 32 huy hiệu (threshold, streak, cosmetic, bet, minigame, clan).
- `apps/server/scripts/seed-badge-definitions.cjs` — 5 huy hiệu đương kim (LIVE): `MOST_WINS`, `LOWEST_AVG`, `MOST_MATCHES`, `MOST_DRAWS`, `MOST_LOSSES`.

Tổng 37 huy hiệu nhưng chỉ dùng 14 glyph lucide (`packages/shared/src/badges.ts:1` `BADGE_GLYPH_KEYS`). Số liệu dưới là **mức trùng**, cộng cả hai file seed:

| Glyph | Số huy hiệu dùng chung | Những code nào |
|---|---|---|
| `shield` | 4 | `LOWEST_AVG`, `MATCHES_50`, `COSMETIC_ALL_CATEGORIES`, `CLAN_PICK_10` |
| `flame` | 4 | `MOST_MATCHES`, `STREAK_WIN_10`, `COSMETIC_MYTHIC`, `MINIGAME_20` |
| `trophy` | 3 | `MOST_WINS`, `SPECIAL_CUP`, `MINIGAME_WIN_10` |
| `crown` | 3 | `TOP1_10`, `TOP1_25`, `COSMETIC_LEGENDARY` |
| `medal` | 3 | `MATCHES_100`, `TOP3_10`, `BET_50` |
| `target` | 3 | `AVG_TOP3`, `AVG_PLACEMENT_2`, `BET_FIRST` |
| `gem` | 3 | `AVG_UNDER_6`, `COSMETIC_OWNED_100`, `CLAN_VARIETY_15` |
| `rocket` | 3 | `MMR_ELITE_10`, `GACHA_PULLS_100`, `MINIGAME_FIRST` |
| `handshake` | 3 | `MOST_DRAWS`, `DRAWS_5`, `STYLE_FULL_LOADOUT` |
| `bolt` | 2 | `STREAK_WIN_5`, `BET_ACCURACY_60` |
| `star` | 2 | `MATCHES_10`, `COSMETIC_OWNED_25` |
| `skull` | 2 | `MOST_LOSSES`, `STREAK_LOSS_3` |
| `heart` | 1 | `MATCHES_25` (không trùng) |
| `sword` | 1 | `WINS_25` (không trùng) |

Kết quả: chỉ 2/37 huy hiệu có icon riêng; 23 huy hiệu phải nhìn nhau một hình. Trong DB QA (`badgedefinitions`) hiện có 20 dòng, tất cả `iconType: GLYPH`, 0 dòng `IMAGE` — nghĩa là đường ảnh động chưa từng được dùng thực tế.

Hạ tầng icon ảnh **đã có sẵn và đã khép kín**, chỉ chưa được seed dùng tới:

| Khâu | Nơi định nghĩa | Trạng thái |
|---|---|---|
| Kiểu `IMAGE` trong schema | `packages/shared/src/badges.ts:20` | có sẵn |
| Validate đường dẫn ảnh | `apps/server/src/dtos/badge.ts:156` — bắt buộc prefix `/media/badges/`, tối đa 300 ký tự | có sẵn |
| Route tĩnh | `apps/server/src/index.ts:116-123` — `/media/badges` → `config.badgeUploadDir`, `maxAge: 30d` | có sẵn |
| Endpoint admin upload | `apps/server/src/routes/adminBadgeRoutes.ts:56` → `badgeService.uploadIcon` → `iconStorage.saveBadgeIcon` | có sẵn, chỉ nhận PNG/JPEG/WebP, ≤1MB |
| Nút tải ảnh trong form admin | `apps/web/src/views/admin/badges/BadgeFormModal.tsx:187` | có sẵn |
| Render + fallback | `apps/web/src/components/BadgeIcon.tsx:58` — `<img>`, lỗi thì rơi về glyph `medal` | có sẵn |
| Ghép URL backend | `apps/web/src/lib/badgeUi.ts:25` `resolveBadgeIconUrl` | có sẵn |

Nói cách khác: việc cần làm là **sinh ra 37 file icon** và **đổi 37 dòng seed/DB** thành `IMAGE`, không phải viết tính năng mới.

## 2. Mục tiêu và nguyên tắc

1. Mỗi huy hiệu một motif riêng — không hai huy hiệu nào cùng hình, kể cả khi cùng nhóm thống kê.
2. Icon phải nhận ra được ở cỡ 14px (chip huy hiệu trong `AchievementBadge`, `RecapCard` dùng `h-3.5 w-3.5`), cỡ 16px mặc định và 20px (`BadgeCollection`, tab Admin).
3. Asset nằm trong repo, build lại được bằng lệnh, không phụ thuộc upload tay → PROD luôn tái lập đúng.
4. Không đụng vào dữ liệu trao (award): chỉ đổi `iconType` / `iconValue`.
5. Bóc được ra ảnh raster (PNG/WebP) nếu sau này cần, không phải làm lại motif.

## 3. Bảng 37 huy hiệu → motif độc nhất

Quy ước: `motif` là chủ thể vẽ giữa icon; cột glyph cũ cho biết hình hiện tại (và mức trùng ở mục 1). Tên file thống nhất `${code.toLowerCase()}.svg`.

### 3.1 Nhóm đương kim (LIVE, 5)

| # | Code | Tên | Rarity (seed) | Glyph cũ (trùng) | Motif độc nhất | File |
|---|---|---|---|---|---|---|
| 1 | `MOST_WINS` | Thắng nhiều nhất | EPIC | `trophy` (×3) | Vòng nguyệt quế mở, hai nhánh cuốn vào nhau | `most_wins.svg` |
| 2 | `LOWEST_AVG` | Điểm thấp nhất | EPIC | `shield` (×4) | Đường gấp khúc đi xuống + chấm đáy to ở cuối | `lowest_avg.svg` |
| 3 | `MOST_MATCHES` | Chiến binh bền bỉ | RARE | `flame` (×4) | Ba dấu chân lệch nhau trên một vệt đường mờ | `most_matches.svg` |
| 4 | `MOST_DRAWS` | Vua cầu hòa | COMMON | `handshake` (×3) | Cân hai đĩa nằm ngang, trục thẳng đứng | `most_draws.svg` |
| 5 | `MOST_LOSSES` | Thua nhiều nhất | COMMON | `skull` (×2) | Kiếm gãy làm hai, thân kiếm cắm xuống đất | `most_losses.svg` |

### 3.2 Nhóm trận đấu – chuỗi – hạng (17)

| # | Code | Tên | Rarity | Glyph cũ (trùng) | Motif độc nhất | File |
|---|---|---|---|---|---|---|
| 6 | `MATCHES_10` | Khởi động | COMMON | `star` (×2) | Đuốc thẳng, ngọn lửa nhỏ mới thắp | `matches_10.svg` |
| 7 | `MATCHES_25` | Bền bỉ 25 trận | COMMON | `heart` (×1) | Trái tim + đường nhịp đi ngang | `matches_25.svg` |
| 8 | `STREAK_WIN_5` | Chuỗi bất bại | RARE | `bolt` (×2) | Tia sét đơn gãy khúc, không quầng | `streak_win_5.svg` |
| 9 | `STREAK_WIN_10` | Bất bại tuyệt đối | EPIC | `flame` (×4) | Sao chổi chéo góc, đuôi lửa ba vệt song song | `streak_win_10.svg` |
| 10 | `STREAK_LOSS_3` | Chuỗi xui | COMMON | `skull` (×2) | Đầu lâu nghiêng, ba vết cào bên phải | `streak_loss_3.svg` |
| 11 | `TOP1_10` | Vô địch 10 trận | EPIC | `crown` (×3) | Vương miện ba chóp, ngọc tròn giữa | `top1_10.svg` |
| 12 | `TOP1_25` | Bá chủ đấu trường | LEGENDARY | `crown` (×3) | Ngai vàng nhìn chính diện, hai tay vịn | `top1_25.svg` |
| 13 | `MATCHES_50` | Chiến binh 50 trận | RARE | `shield` (×4) | Khiên có hai gai ngang hai hông | `matches_50.svg` |
| 14 | `MATCHES_100` | Bách chiến | EPIC | `medal` (×3) | Huy chương tròn treo trên hai dải băng chữ V | `matches_100.svg` |
| 15 | `WINS_25` | 25 trận thắng | RARE | `sword` (×1) | Hai kiếm nguyên vẹn bắt chéo, chuôi xuống dưới | `wins_25.svg` |
| 16 | `AVG_TOP3` | Top 3 điểm thấp | EPIC | `target` (×3) | Bia ba vòng, mũi tên ghim lệch vòng trong | `avg_top3.svg` |
| 17 | `AVG_UNDER_6` | Điểm TB ≤ 6 | RARE | `gem` (×3) | Ngọc facet dáng giọt nước, hai mặt cắt | `avg_under_6.svg` |
| 18 | `MMR_ELITE_10` | Cao thủ MMR | EPIC | `rocket` (×3) | Tên lửa bay chéo 45°, hai quẩn khói | `mmr_elite_10.svg` |
| 19 | `DRAWS_5` | Vua hòa | COMMON | `handshake` (×3) | Hai bàn tay bắt tay, cổ tay áo hình chữ nhật | `draws_5.svg` |
| 20 | `SPECIAL_CUP` | Cúp đặc biệt | LEGENDARY | `trophy` (×3) | Cúp hai quai, nắp có ngôi sao nổi | `special_cup.svg` |
| 21 | `TOP3_10` | Vững vàng | RARE | `medal` (×3) | Bục ba bậc, cờ nhỏ cắm bậc cao | `top3_10.svg` |
| 22 | `AVG_PLACEMENT_2` | Tay chơi ổn định | EPIC | `target` (×3) | La bàn, kim đôi chỉ lệch bắc | `avg_placement_2.svg` |

### 3.3 Nhóm ngoại trang – quay – cược – phụ – tộc (15)

| # | Code | Tên | Rarity | Glyph cũ (trùng) | Motif độc nhất | File |
|---|---|---|---|---|---|---|
| 23 | `COSMETIC_OWNED_25` | Tủ đồ có gu | RARE | `star` (×2) | Rương mở hé, nắp nghiêng, một món đồ nhô lên | `cosmetic_owned_25.svg` |
| 24 | `COSMETIC_OWNED_100` | Nhà sưu tầm | EPIC | `gem` (×3) | Giá treo giáp: thân trụ, hai cầu vai | `cosmetic_owned_100.svg` |
| 25 | `COSMETIC_ALL_CATEGORIES` | Phong cách toàn diện | RARE | `shield` (×4) | Hoa thị năm cánh đều tâm | `cosmetic_all_categories.svg` |
| 26 | `COSMETIC_LEGENDARY` | Hàng hiệu | EPIC | `crown` (×3) | Sao năm cánh, năm tia ngắn rời quanh | `cosmetic_legendary.svg` |
| 27 | `COSMETIC_MYTHIC` | Bộ sưu tập thượng hạng | LEGENDARY | `flame` (×4) | Lửa thần năm lưỡi, đáy xoáy trôn ốc | `cosmetic_mythic.svg` |
| 28 | `GACHA_PULLS_100` | Tay quay chuyên nghiệp | EPIC | `rocket` (×3) | Máy quay bóng: vòm kính, hai viên bi, cần xoay | `gacha_pulls_100.svg` |
| 29 | `STYLE_FULL_LOADOUT` | Đủ bộ | RARE | `handshake` (×3) | Lưới năm ô trong khung 2×3, một ô còn trống | `style_full_loadout.svg` |
| 30 | `BET_FIRST` | Kèo đầu tay | COMMON | `target` (×3) | Một đồng xu nghiêng giữa không trung, hai vệt bay | `bet_first.svg` |
| 31 | `BET_50` | Không bỏ trận nào | RARE | `medal` (×3) | Cuộn sổ mở, bốn dòng kẻ ngang | `bet_50.svg` |
| 32 | `BET_ACCURACY_60` | Mắt nhìn trận | EPIC | `bolt` (×2) | Kính lúp cán chéo, một chấm sáng trong tròng | `bet_accuracy_60.svg` |
| 33 | `MINIGAME_FIRST` | Qua cửa phụ | COMMON | `rocket` (×3) | Cờ đích kẻ caro trên cột thẳng | `minigame_first.svg` |
| 34 | `MINIGAME_20` | Chuyên gia phụ | RARE | `flame` (×4) | Đồng hồ cát, nửa dưới đã đầy | `minigame_20.svg` |
| 35 | `MINIGAME_WIN_10` | Vua tốc độ | EPIC | `trophy` (×3) | Giày bảy dặm có cánh bên cổ chân | `minigame_win_10.svg` |
| 36 | `CLAN_PICK_10` | Tay chọn già dơ | RARE | `shield` (×4) | Cờ hiệu đuôi én bay trên cột | `clan_pick_10.svg` |
| 37 | `CLAN_VARIETY_15` | Thuộc bài các tộc | EPIC | `gem` (×3) | Bản đồ sáu cụm tròn nối bằng ba nhánh | `clan_variety_15.svg` |

37 motif khác nhau, không lặp chủ thể. Vài chỗ chủ ý đổi nghĩa so với glyph cũ (`STREAK_WIN_10` lửa → sao chổi, `MOST_MATCHES` lửa → dấu chân, `MINIGAME_WIN_10` cúp → giày cánh) để giải toả các glyph bị ×3, ×4.

## 4. Hệ thống thiết kế (để 37 file cùng một họ)

- Khung nhìn `viewBox="0 0 64 64"`, vùng an toàn 4 đơn vị, chủ thể chiếm 28–40 đơn vị.
- Nét đậm nhất ≥ 3 đơn vị, chi tiết nhỏ nhất ≥ 2 đơn vị — dưới ngưỡng này sẽ bết ở 14px.
- Không chữ, không số, không đường mảnh trang trí.
- Hai lớp màu: kim loại trung tính cho khung (`#e8edf5` / `#9aa7bd`) và màu huy hiệu (`badge.color` trong catalogue) cho chủ thể + viền trong.
- Khung ngoài quyết định bởi rarity (ngôn ngữ hình riêng, không đụng chủ thể): COMMON tròn trơn · RARE khiên đáy nhọn · EPIC bát giác · LEGENDARY tròn hai cánh ngang · MYTHIC lục giác · UNIQUE hai vòng đồng tâm có khấc.
- Mỗi file ≤ ~2.5KB; tổng 37 file ≈ 60–90KB (cosmetics đang 9.6MB nên phần này không đáng kể).
- Ràng buộc để chống trùng về sau: một motif chỉ dùng một lần — script build sẽ kiểm tra (mục 6.4).

## 5. Phương án

### A. SVG vector đặt trong repo, build bằng script (khuyên dùng)

Bộ mô-típ viết tay bằng SVG path → render ra `apps/server/assets/badges/*.svg`, phục vụ qua `/media/badges/`, catalogue chuyển sang `IMAGE`.

- Ưu: sắc ở mọi cỡ, ~1 file/KB, tái lập được bằng `npm run`, review diff bằng text, không cần upload tay lên PROD, không rủi ro XSS (SVG chỉ đi `<img>`, không inline).
- Nhược: phải viết 37 motif (phần việc nặng nhất); màu bake trong file nên nếu admin đổi `color` trong DB thì icon không đổi theo (xem quyết định D4).

### B. Ảnh raster AI sinh (PNG/WebP)

Dùng ImageGen từng huy hiệu → `sharp` rút còn 128×128 WebP q80 (~4–8KB/file) vào cùng thư mục assets.

- Ưu: hình “đẹp” hơn, có chiều sâu, bóng đổ.
- Nhược: 37 lượt sinh, style khó đều giữa các huy hiệu, dễ mờ khi hiển thị 14px và không upscale sạch; chi phí/thời gian cao hơn; vẫn phải commit asset.

### C. Chỉ mở rộng kho glyph (không dùng ảnh)

Thêm glyph lucide cho đủ 37 ô, giữ `iconType: GLYPH`.

- Ưu: ~30 phút, không thêm asset, không đổi pipeline.
- Nhược: vẫn là nét mảnh đồng nhất, không “đặc biệt” như yêu cầu; không có chiều sâu thị giác.

### D. Hybrid

Vector SVG (A) cho 31 huy hiệu thường + ảnh AI (B) cho 6 huy hiệu rarity cao (`SPECIAL_CUP`, `TOP1_25`, `COSMETIC_MYTHIC`, `MOST_WINS`, `MMR_ELITE_10`, `BET_ACCURACY_60`).

- Ưu: dồn chi phí sinh ảnh vào chỗ đáng tiền.
- Nhược: hai họ hình lẫn lộn trong cùng một hàng chip 14px.

Khuyến nghị: **A**. Nếu sau này muốn “chất” hơn, chỉ cần thay file `.svg` bằng `.webp` cùng đường dẫn — toàn bộ pipeline (route, DTO, UI, migrate script) không đổi.

## 6. Các bước triển khai (phương án A)

### 6.1 Sinh asset

- Tách 5 huy hiệu đương kim ra `apps/server/scripts/badge-legacy-catalog.cjs` để `seed-badge-definitions.cjs` vẫn export `definitions` (test `badgeLive.test.cjs:12` đang đọc từ file đó) nhưng script build đọc được màu/rarity mà không cần `dist` đã build.
- `apps/server/scripts/badge-art.cjs` — bảng mô-típ: `code → { frame, motif path data, accent }`. Một chỗ duy nhất chứa toàn bộ 37 hình.
- `apps/server/scripts/build-badge-icons.cjs` (npm script mới `badges:assets`) — render `badge-art.cjs` + màu/ rarity từ `badge-catalog.cjs` và `seed-badge-definitions.cjs` ra `apps/server/assets/badges/<code>.svg`, kèm `apps/server/scripts/badge-icons.json` (manifest: `code`, `file`, `assetUrl`, `fallbackGlyph`, `bytes`, `sha` để debug và để script migrate đọc).
- Script từ chối ghi file và báo lỗi nếu: thiếu code, hai code cùng motif, hoặc `iconValue` không nằm trong `/media/badges/`.

### 6.2 Phục vụ asset tĩnh

`apps/server/src/config.ts` thêm `badgeAssetsDir` (`BADGE_ASSETS_DIR`, mặc định `apps/server/assets/badges`) — cùng kiểu `cosmeticsDir` (`config.ts:57`).
`apps/server/src/index.ts`: mount `express.static(config.badgeAssetsDir)` trên `/media/badges` **trước** mount của `badgeUploadDir`, giữ handler 404 ở cuối (`index.ts:116-123`). Hai nguồn dùng chung một prefix nên `CreateBadgeSchema` (`dtos/badge.ts:156`) không phải nới.

Hệ quả đã kiểm tra: `deleteBadgeIcon` (`iconStorage.ts:62`) chỉ `unlink` trong `badgeUploadDir`; tên file upload là `<timestamp>-<uuid>.<png|jpg|webp>` nên không thể va với `<code>.svg`, và nếu admin sửa rồi xoá icon thì chỉ là ENOENT im lặng — không xoá nhầm asset trong repo.

### 6.3 Catalogue + UI

- `badge-catalog.cjs` / `seed-badge-definitions.cjs`: `iconType: 'IMAGE'`, `iconValue: '/media/badges/<code>.svg'`, **giữ nguyên dòng `color`** vì nó vẫn quyết định màu viền chip.
- `apps/web/src/components/BadgeIcon.tsx`: nhánh `IMAGE` đang `rounded-full object-cover` + border 1px (`BadgeIcon.tsx:64`) — cắt góc và viền kép với hình đã có khung sẵn. Đổi sang `object-contain`, bỏ border; khi ảnh 404 vẫn rơi về glyph `medal` như cũ.
- `apps/web/src/lib/badgeUi.ts`: `resolveBadgeIconUrl` ghép `?v=${BADGE_ICON_ASSET_VERSION}` (constant mới trong `packages/shared/src/badges.ts`) cho đường dẫn `/media/badges/*.svg`, làm một chỗ, không rải ra call site.

### 6.4 Kiểm thử

- `apps/server/test/badgeCatalog.test.cjs:21` hiện **bảo** `iconType !== 'IMAGE'` → đảo thành: mọi definition `IMAGE` trỏ `/media/badges/`, `iconValue` không trùng nhau, và file tương ứng tồn tại trong `apps/server/assets/badges`.
- Test mới `badgeIcons.test.cjs`: chạy `build-badge-icons` trên thư mục tạm, assert 37 file sinh ra, mỗi file có `<svg viewBox="0 0 64 64">`, `sha` khớp manifest (chống “sửa catalogue quên build asset”).
- Giữ nguyên toàn bộ test hiện có; `npm test` phải xanh.

### 6.5 Migrate DB đang chạy

`seed-badge-catalog.cjs` dùng `$setOnInsert` nên **không** cập nhật dòng đã tồn tại — cần script riêng.

- `apps/server/scripts/seed-badge-icons.cjs`, đọc manifest `badge-icons.json`:
  - mặc định **dry-run**, in bảng `code | icon hiện tại | icon mới | có trong manifest?`.
  - `--apply`: `$set` đúng hai trường `iconType`, `iconValue` cho từng code trong manifest (không chạm `name`/`rule`/`rarity`/`color`).
  - `--only=CODE,...`, `--revert` (viết lại `GLYPH` + `fallbackGlyph` từ manifest).
  - Dòng có trong DB nhưng không có trong manifest (admin tạo thêm) → để nguyên và liệt kê cuối báo cáo, không tự bịa icon.
- Sau khi apply: huy hiệu `tracking: LIVE` sẽ được đọc lại bình thường vì icon chỉ là trường hiển thị; không cần recalculate award.

### 6.6 Triển khai PROD

`tools/deploy.cjs` mặc định **không** đẩy `apps/server/assets` (chỉ `--with-assets`, `deploy.cjs:31`), còn `apps/server/uploads` thì cấm vĩnh viễn (`FORBIDDEN`, `deploy.cjs:73`).

- Thêm `DIRS.push('apps/server/assets/badges')` vô điều kiện (vài chục KB, không đáng như 9.6MB cosmetics) — để `npm run deploy:apply` thường xuyên cũng mang theo icon.
- Quy trình: `npm run badges:assets` → `npm run build` → `npm run deploy:apply` (dry-run trước) → chạy `seed-badge-icons.cjs` dry-run trên PROD → `--apply` → tải lại trang kiểm tra chip.
- `BADGE_ASSETS_DIR` không cần đặt trên PROD vì repo `assets/badges` được đẩy đúng vị trí mặc định (`../assets/badges` so với `dist`).

## 7. Kiểm tra thị giác (bắt buộc trước khi báo xong)

Cỡ hiển thị nhỏ nhất mới là thước đo thật. Xem trên `localhost:4000` (harness đã có trong project):

1. `LeaderboardView` / `PlayerBadgesModal` — chip 3 icon + `+n` ở 14px.
2. `BadgeCollection` — lưới 20px kèm nhãn rarity.
3. `RecapCard` — dòng người chơi có icon 14px cạnh tên + vương miện đội trưởng.
4. `SummaryView` và `PlayerIdentity` nếu có render huy hiệu.
5. `AdminBadgesTab` + `BadgeFormModal` — ô xem trước và lưới chọn glyph (lưới này vẫn còn tác dụng cho huy hiệu admin tạo tay).
6. Test rơi: sửa tạm `iconValue` thành file không tồn tại → phải thấy glyph dự phòng, không phải ảnh vỡ.

## 8. Rủi ro và điểm cần chú ý

| Rủi ro | Cách xử lý |
|---|---|
| Cache 30 ngày trên `/media/badges` (`index.ts:119`) khiến sửa icon không thấy đổi | Dựng `?v=<n>` một chỗ trong `badgeUi.ts`, bump khi art đổi; hoặc đặt `immutable: true` + tên file có hash. Cần chốt (D3) |
| CSP `imgSrc: ["'self'","data:","blob:"]` (`index.ts:53`) | Ảnh cùng origin nên hợp lệ. Nếu web deploy ở origin khác backend thì phải thêm origin đó vào `imgSrc` — kiểm tra lại trước khi bật ảnh trên PROD |
| Admin sửa `color` trong DB nhưng SVG đã bake màu cũ | Cho phép (icon mang màu riêng, `color` vẫn viền chip) hoặc chuyển sang `currentColor` + CSS mask — chốt ở D4 |
| Huy hiệu admin tạo thêm không có icon riêng | Giữ nguyên glyph; form admin đã có nút upload ảnh (`BadgeFormModal.tsx:187`) nên không chặn được workflow |
| Quên chạy `badges:assets` trước khi seed | Test manifest + script migrate từ chối chạy khi thiếu file |
| DB QA có 20 dòng, catalogue 37 → `--apply` trên QA chỉ chạm được phần có thật | Dry-run in rõ “có trong DB / chưa seed” để không hiểu nhầm là lỗi |

## 9. Quyết định cần chốt

| # | Câu hỏi | Lựa chọn | Chốt |
|---|---|---|---|
| D1 | Loại asset | A SVG vector / B PNG-WebP AI / C chỉ glyph / D hybrid | **A — SVG vector trong repo** |
| D2 | Nơi chứa | commit trong `apps/server/assets/badges` / upload tay qua `/api/admin/badges/icon` | **Repo** |
| D3 | Phá cache | `?v=` bump tay / tên file có hash / mặc định 30d | **`?v=` một chỗ trong `badgeUi.ts`** |
| D4 | Màu | bake vào SVG / đơn sắc + `currentColor` + CSS mask theo `color` DB | **Bake màu vào SVG** |
| D5 | Phạm vi áp dụng | chỉ seed mới / migrate luôn 37 dòng QA + PROD | **Migrate luôn** |
| D6 | Rarity frame | khung khác nhau theo rarity / mọi icon cùng một khung | **Khung theo rarity** |

## 10. Ước lượng

- Phương án A: 4 bước code (art library + build script → wiring route/catalogue → UI + test → migrate script), trong đó 37 motif chiếm ~50% thời gian; ước ~0.5–1 ngày làm việc, cộng 30 phút QA thị giác và 15 phút deploy + migrate.
- Phương án B: thêm 37 lượt sinh ảnh và tinh chỉnh style, ~1–2 ngày, chi phí sinh ảnh lặp lại khi muốn đổi.
- Phương án C: ~30 phút, nhưng không đạt yêu cầu “icon đặc biệt riêng”.

## 11. Kết quả triển khai (2026-11-05)

- `badge-art.cjs`: 6 khung rarity + 37 mô-típ, `build-badge-icons.cjs` sinh `apps/server/assets/badges/*.svg` (37 file, 45.7KB) + `badge-icons.json` (manifest có `fallbackGlyph`, `sha`).
- `config.badgeAssetsDir` + mount `/media/badges` hai nguồn (assets `immutable, 1y` trước, uploads `30d` sau), 404 vẫn chặn ở cuối chuỗi.
- Catalogue 32 + legacy 5 đều `IMAGE`; `?v=` ghép một chỗ trong `resolveBadgeIconUrl`, constant `BADGE_ICON_ASSET_VERSION` nằm ở shared.
- Test: `badgeCatalog.test.cjs` đảo assertion (IMAGE bắt buộc + iconValue không trùng + đúng định dạng), thêm `badgeIcons.test.cjs` (đủ 37 code, SVG 64×64, <4KB/file, `build --check` sạch). `npm test` = 220 pass, `npm run lint` 0 error.
- QA trên DB QA (`seed-badge-icons.cjs --apply`, 20 dòng): bảng xếp hạng hiện 15 icon 14×14 loaded, mục "Huy hiệu của tôi" hiện 7 icon 20×20, không có request ảnh nào lỗi.
- PROD chưa chạy: cần `npm run build && npm run deploy:apply` rồi `seed-badge-icons.cjs` dry-run → `--apply` trên container.

## 12. Đợt 2: họ + bậc, chip 18px và mốc bằng chữ (2026-11-05)

Vấn đề còn lại sau đợt 1: ở chip 14px, `1 đơn vị viewBox = 0.22px` nên mọi chi tiết dưới ~5 đơn vị biến mất — không cách vẽ nào làm bậc đọc được ở cỡ đó. Giải pháp chấp nhận là **ba tín hiệu cộng dồn**, mỗi tín hiệu mạnh ở một cỡ:

| Tín hiệu | Ở 14-18px | Ở 20px+ (modal, admin) |
|---|---|---|
| Icon 18px (từ 14px) | +66% diện tích, chủ thể và dấu bậc hiện lại | — |
| Dấu bậc bằng sao trên đỉnh | hàng sao 1/2/3 đổi *bề rộng* nên đọc được; bậc 4 là vương miện vì 4 sao không đếm nổi | thấy rõ số sao |
| Mốc trận bằng chữ HTML | chữ 10px luôn sắc, không phụ thuộc viewBox | — |

Quyết định thiết kế:

- **Khung = họ, ánh kim = rarity**: `MEDALLION` là khung chung cho các thành viên cùng họ, còn `METAL[rarity]` (thép/xanh/tím/vàng/hồng/bạc) mới báo độ hiếm. rarity không còn đổi *hình* khung trong họ.
- **Màu = `own`**: icon dùng đúng `color` trong DB để viền chip và icon khớp nhau, nên *không* cần `--sync-color`. Hai chế độ `ramp`/`flat` vẫn còn làm tuỳ chọn build.
- **Họ mẫu là MATCHES** (10/25/50/100 = 4 bậc). Năm họ còn lại (streak_win, top1, cosmetic_owned, bet, minigame) chưa chuyển — mỗi họ chỉ cần khai `families` + đổi motif sang `ladder(BASE, tier)`.
- Cờ build: `--tier-mark=stars|contour|both|none` (mặc định `stars`), `--color-mode=own|ramp|flat` (mặc định `own`), `--out=` để dựng bản thử mà không ghi đè asset.

Thay đổi mã nguồn:

- `BadgeView.milestone?: number` (shared) do `milestoneOf()` suy từ rule: `THRESHOLD → value`, `STREAK/TOP1_COUNT → count`, `TOP_METRIC → không có` (đương kim không có mốc).
- `AchievementBadge`: icon `h-3.5` → `h-[18px]`, thêm `<span className="tabular-nums">{milestone}</span>` khi có mốc.
- `BADGE_COLUMN_WIDTH` 148 → 216 và `min-w-[892px]` → `960px`. Đo thật: 3 chip số 3 chữ số + `+N` = 191px, vừa trong 200px nội dung.
- **Sửa bug sẵn có**: `<col>` mang `className="hidden sm:table-cell"` — `display: table-cell` không hợp lệ trên phần tử `<col>`, Chrome nhân đó chia lại toàn bộ bề rộng cột nên khai báo `width` không có tác dụng. Đổi thành `sm:table-column`.
- `BADGE_ICON_ASSET_VERSION` 1 → 2 vì toàn bộ ảnh dựng lại (dấu sao + khung họ).

Chưa đụng tới: `RecapCard` vẫn 2 icon 14px không mốc (hàng chật), và 5 họ chưa ladder.

## 13. Ngoài phạm vi

- Animation/lấp lánh cho rarity cao (chỉ làm nếu chọn B hoặc SVG có `<animate>`).
- Icon cho huy hiệu admin tạo về sau (đã có sẵn nút upload, không cần code).
- Đổi kho glyph lucide (chỉ là đường lùi nếu D1 = C).
