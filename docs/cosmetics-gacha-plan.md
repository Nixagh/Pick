# Kế hoạch: Ngoại trang hồ sơ, gacha và token thưởng

- Ngày lập: 2026-10-31
- Nhánh: `feat/cosmetics-gacha`
- Trạng thái: **Đã triển khai trên nhánh `feat/cosmetics-gacha`** (2026-10-31)
- Phạm vi: khung avatar, vật phẩm sau tên, nameplate, màu chữ, font chữ hiển thị toàn bộ màn hình; gacha tiêu token; token nhận từ tham gia trận, thắng trận và bet đúng đội thắng.

## 1. Mục tiêu

1. Cho mỗi tài khoản một bộ nhận diện có thể tùy biến: khung avatar, vật phẩm nhỏ sau tên, nameplate sau tên, màu chữ, font chữ.
2. Hiển thị đồng nhất ở **mọi màn hình có tên/avatar người chơi**: trang chủ, tài khoản, xếp hạng, phòng chờ, spin, chọn đội trưởng, draft, summary, chat, bet, lịch sử, admin.
3. Thêm gacha server-authoritative: người chơi tiêu token để mở vật phẩm, lưu vĩnh viễn vào tủ đồ, có thể trang bị/bỏ trang bị.
4. Token kiếm từ hoạt động thật: tham gia trận, thắng trận, bet đúng đội thắng. Không bán, không nạp.
5. Tận dụng bộ asset đính kèm: 500 khung avatar + 142 vật phẩm, kèm preset CSS cho nameplate/màu/font.

## 2. Tài sản tham chiếu đã khảo sát

Nguồn: `tmp/downloads/` (đã nằm trong `.gitignore`).

| Nhóm | Nguồn | Số lượng | Kích thước | Định dạng |
|---|---|---|---:|---|
| Khung avatar | `avatar_outline/*_small_origin.png` | 500 | 100×100 | PNG nền trong suốt |
| Vật phẩm sau tên | `avatar_accessory/*_small_origin.png` | 142 | 80×80 (một số 80×73) | PNG nền trong suốt |

- Mỗi asset có thêm bản `large_origin` 420×420 (khung) / 200×200 (vật phẩm) và bản `_preview`.
- Tên khung đều là `null` (chỉ có số thứ tự 448–947), nên tên hiển thị MVP sẽ là “Khung #448”… và admin sửa được.
- Tên vật phẩm có nghĩa (ví dụ `102_hon-hoan-1000-nam`), có thể tự chuyển thành “Hon Hoan 1000 Nam” rồi admin chỉnh lại dấu.
- Không có asset nameplate/màu/font → dùng preset CSS theo lựa chọn của user.
- Tổng `small_origin` khoảng 62 MB PNG; cần tối ưu WebP trước khi phục vụ/commit (mục 10).

## 3. Quyết định đã chốt

- **Một pool gacha duy nhất** cho cả 5 nhóm, có tỉ lệ nhóm chỉnh được.
- **Trùng vật phẩm → hoàn token theo độ hiếm** (không thêm tiền tệ phụ).
- **Nameplate/màu/font dùng preset CSS** trong code, không cần sinh thêm ảnh.
- **Kinh tế điều chỉnh theo nhịp 2 trận/tuần**: tham gia +10, thắng +20, bet đúng +10; 1 lượt 20 token, 10 lượt 180 token. Trung bình mỗi tuần 1–3 lượt quay tùy thắng/thua và bet.
- **Toàn bộ số token, giá quay, tỉ lệ và pity nằm trong config admin** (không hard-code), để chỉnh sau này mà không cần deploy lại. Giá trị mặc định là bộ số ở trên.

## 4. Mô hình dữ liệu

### 4.1 Shared types

Thêm `packages/shared/src/cosmetics.ts`:

```ts
export type CosmeticCategory = 'FRAME' | 'ACCESSORY' | 'NAMEPLATE' | 'NAME_COLOR' | 'NAME_FONT';

export type CosmeticRarity = 'COMMON' | 'RARE' | 'EPIC' | 'LEGENDARY' | 'MYTHIC';

export interface PlayerCosmetics {
  frameId?: string;
  accessoryId?: string;
  nameplateId?: string;
  nameColorId?: string;
  nameFontId?: string;
}

export interface CosmeticDefinitionView {
  id: string;                  // itemId, vd FRAME_448 / ACC_102 / NP_OCEAN
  name: string;
  category: CosmeticCategory;
  rarity: CosmeticRarity;
  styleKey?: string;           // preset CSS cho NAMEPLATE/NAME_COLOR/NAME_FONT
  assetUrl?: string;           // /media/cosmetics/...
  active: boolean;
  sortOrder: number;
}

export interface CosmeticInventoryView {
  ownedIds: string[];
  equipped: PlayerCosmetics;
  tokens: number;
  pity: { sinceLegendary: number; sinceMythic: number; totalPulls: number };
}
```

`styleKey` là khóa enum cố định; web map sang class CSS. Server không nhận CSS/HTML tùy ý từ DB.

Bổ sung `cosmetics?: PlayerCosmetics` vào các type hiển thị danh tính:

- `Player`, `CaptainInfo`
- `ChatMessage`
- `BetEntry`
- `Team.players` (nếu dùng `Player` thì tự có)
- `SeriesPlayerResult` chỉ cần `userId`; lịch sử merge profile hiện tại.
- `AuthUserView` thêm `cosmetics`, `gachaTokens`.
- Leaderboard `AccountInfo` thêm `cosmetics`.
- `DataScope` thêm `'cosmetics'` (client invalidate catalogue/inventory).

### 4.2 User model

Thêm vào `User.model.ts`:

```ts
gachaTokens: { type: Number, default: 0, min: 0 }
equippedCosmetics: {
  frameId?: string;
  accessoryId?: string;
  nameplateId?: string;
  nameColorId?: string;
  nameFontId?: string;
}
gachaPity: {
  sinceLegendary: number;
  sinceMythic: number;
  totalPulls: number;
}
```

### 4.3 Collection mới

| Model | Khóa chính/unique | Mục đích |
|---|---|---|
| `CosmeticDefinition` | `itemId` unique | Danh mục ngoại trang: category, rarity, tên, styleKey/assetPath, active, sortOrder, weight |
| `CosmeticOwnership` | unique `{ userId, itemId }` | Tủ đồ vĩnh viễn; source `GACHA \| ADMIN \| DEFAULT` |
| `CosmeticTokenTransaction` | unique `{ userId, kind, roomCode }` cho reward; `requestId` unique cho gacha | Sổ cái token: cộng/trừ, loại, phòng, itemIds, thời gian |
| `CosmeticGachaPull` | `requestId` unique | Lưu kết quả 1 lần quay (idempotent khi retry mạng), gồm các item + trùng/hoàn token |
| `CosmeticConfig` | singleton `key: 'default'` | Cấu hình admin: token thưởng, giá quay, tỉ lệ nhóm/độ hiếm, hoàn token trùng, ngưỡng pity; `updatedAt`, `updatedBy` |

Không dùng Mongo transaction (repo hiện không dùng). An toàn dựa trên:

- Trừ token bằng `findOneAndUpdate({ _id, gachaTokens: { $gte: cost } }, { $inc: { gachaTokens: -cost } })`.
- Unique index ownership chống cấp trùng.
- Reward ghi ledger trước khi cộng token; unique key chống cấp 2 lần.
- Nếu xử lý gacha lỗi giữa chừng: `try/catch` hoàn token và đánh dấu pull `FAILED`.

### 4.4 CosmeticConfig (admin chỉnh được)

Singleton trong Mongo, seed mặc định nếu chưa có. Mọi service đọc qua `cosmeticConfigService` có cache ngắn (ví dụ 30 giây) và invalidate ngay khi admin lưu.

```ts
interface CosmeticConfig {
  rewards: {
    participation: number; // default 10
    win: number;           // default 20
    betWin: number;        // default 10
  };
  gacha: {
    singleCost: number;    // default 20
    tenPullCost: number;   // default 180
    categoryWeights: Record<CosmeticCategory, number>;
    rarityWeights: Record<CosmeticRarity, number>;
    duplicateRefund: Record<CosmeticRarity, number>;
    pity: { legendaryAfter: number; mythicAfter: number }; // default 50/120
    tenPullEpicGuarantee: boolean; // default true
  };
}
```

Ràng buộc validate khi admin lưu:

- Token thưởng, giá quay ≥ 0; giá 10 lượt ≤ 10 × giá 1 lượt.
- Trọng số nhóm/độ hiếm ≥ 0 và tổng > 0 (service tự chuẩn hóa khi roll).
- Hoàn token trùng ≤ giá 1 lượt để tránh lặp vô hạn.
- Pity ≥ 1; nếu tắt `tenPullEpicGuarantee` thì vẫn giữ pity legendary/mythic.
- `updatedBy` lưu id admin + thời điểm để audit.
- Thay đổi config **không hồi tố**: grant cũ giữ số token đã ghi trong ledger; lượt quay đã xong giữ kết quả cũ.

Client hiển thị giá/tỉ lệ/thưởng lấy từ config public (`/api/cosmetics/config`), không hard-code trong UI.

## 5. Danh mục ngoại trang

### 5.1 Nguồn

- `FRAME`: 500 asset khung avatar.
- `ACCESSORY`: 142 asset vật phẩm sau tên.
- `NAMEPLATE`: 11 preset + 1 mặc định miễn phí.
- `NAME_COLOR`: 15 màu + 1 mặc định miễn phí.
- `NAME_FONT`: 6 font + font mặc định.

Tổng pool gacha sau khi lọc trùng tên: **561 vật phẩm** (387 khung, 142 vật phẩm, 32 preset).

### 5.2 Độ hiếm

- Phân bổ tự động theo hash `itemId` cho 529 asset ảnh (sau lọc trùng tên), để cố định và không phụ thuộc thứ tự file:
  - 45% COMMON, 30% RARE, 15% EPIC, 8% LEGENDARY, 2% MYTHIC.
- Preset nameplate/màu/font gán tay theo bảng dưới.
- Admin sửa được rarity/tên/active từng món; seed dùng `$setOnInsert` nên không ghi đè chỉnh sửa của admin.

### 5.3 Preset CSS

Nameplate (styleKey):

| styleKey | Tên | Độ hiếm |
|---|---|---|
| `np_none` | Không nền (mặc định) | FREE |
| `np_slate` | Slate | COMMON |
| `np_ocean` | Ocean | COMMON |
| `np_ember` | Ember | RARE |
| `np_forest` | Forest | RARE |
| `np_violet` | Violet | RARE |
| `np_sunset` | Sunset | EPIC |
| `np_aurora` | Aurora | EPIC |
| `np_neon` | Neon Pulse (animated) | EPIC |
| `np_gold` | Gold Shimmer | LEGENDARY |
| `np_galaxy` | Galaxy (animated) | LEGENDARY |
| `np_prismatic` | Prismatic (animated) | MYTHIC |

Màu chữ: 15 màu phổ biến (đỏ, cam, hổ phách, vàng, lime, emerald, teal, cyan, sky, blue, indigo, violet, fuchsia, rose, trắng) chia COMMON→LEGENDARY; mặc định slate-100 miễn phí.

Font: Plus Jakarta Sans (mặc định), Be Vietnam Pro (COMMON), Montserrat (RARE), Lora (RARE), Playfair Display (EPIC), Oswald (LEGENDARY), JetBrains Mono (MYTHIC). Tất cả ưu tiên subset tiếng Việt; link Google Fonts bổ sung trong `index.html`, CSP hiện đã cho phép `fonts.googleapis.com`/`fonts.gstatic.com`.

## 6. Gacha

### 6.1 Giá (mặc định, admin chỉnh trong config)

| Gói | Giá | Ghi chú |
|---|---:|---|
| 1 lượt | 20 token | |
| 10 lượt | 180 token | giảm 10% |

### 6.2 Tỉ lệ (mặc định, admin chỉnh trong config)

Chọn nhóm trước, sau đó chọn độ hiếm trong các món chưa sở hữu của nhóm, rồi chọn đều món trong nhóm+độ hiếm.

| Nhóm | Trọng số |
|---|---:|
| FRAME | 40 |
| ACCESSORY | 25 |
| NAME_COLOR | 15 |
| NAMEPLATE | 12 |
| NAME_FONT | 8 |

| Độ hiếm | Trọng số |
|---|---:|
| COMMON | 50 |
| RARE | 30 |
| EPIC | 14.5 |
| LEGENDARY | 5 |
| MYTHIC | 0.5 |

- Nếu một nhóm đã sở hữu hết, loại nhóm đó khỏi lần quay.
- 10 lượt: đảm bảo ít nhất 1 món EPIC+.
- Pity: sau 49 lượt liên tiếp không ra LEGENDARY+, lượt kế tiếp chắc chắn LEGENDARY+; sau 119 lượt không ra MYTHIC, lượt kế tiếp chắc chắn MYTHIC (reset khi ra).
- Kết quả trả về: definition, isNew, duplicateRefund.

### 6.3 Trùng lặp (mặc định, admin chỉnh trong config)

| Độ hiếm | Hoàn token |
|---|---:|
| COMMON | 0 |
| RARE | 2 |
| EPIC | 4 |
| LEGENDARY | 8 |
| MYTHIC | 20 |

- Ghi ownership vẫn unique; món trùng không thêm vào tủ nhưng cộng token hoàn.
- UI hiển thị rõ “Trùng → +N token”.

### 6.4 Chống double-click/retry

- Client sinh `requestId` (UUID) cho mỗi lần bấm; server lưu vào `CosmeticGachaPull` unique.
- Retry cùng `requestId` trả lại kết quả cũ, không trừ token lần 2.
- Rate limit route gacha (ví dụ 30 request/phút/user) ngoài rate limit chung.

## 7. Token economy

### 7.1 Nguồn token (mặc định, admin chỉnh trong config)

| Hành động | Token | Thời điểm cấp |
|---|---:|---|
| Tham gia trận online (có `userId`, nằm trong `matchSummary.teams`) | +10 | Khi trận FINISHED (`finishDraft`) |
| Đội thắng series (`ranking.winningTeamId`, không hòa) | +20 | Khi ranking chốt đủ 3 đợt LOCKED |
| Bet đúng đội thắng kèo (`calculateBetSettlement`, không hòa) | +10 | Khi ranking chốt |

- Chỉ áp dụng phòng online. Loại trừ trận offline/admin import, người thủ công, guest không có `userId`.
- Hòa series/kèo: không cấp token thắng/bet; token tham gia vẫn cấp.
- Người bet hợp lệ theo `betEligibility` hiện tại (không thuộc đội/captain/bể chọn).
- Bet chỉ được thưởng nếu `bet.timestamp <= ranking.finalizedAt`; bet đổi sau khi biết kết quả bị loại. Không bắt buộc host khóa kèo trước finalize (tránh trường hợp host chốt ranking nhưng quên khóa làm bettor không bao giờ nhận thưởng).
- Khi cấp token, emit `DATA_CHANGED` scopes `['account','leaderboard']` để client làm mới số dư.

### 7.2 Idempotency

- `CosmeticTokenTransaction` unique `{ userId, kind, roomCode }` cho 3 loại reward.
- Cùng một phòng: mỗi user chỉ nhận tối đa 1 lần mỗi loại, kể cả host chốt ranking lại hoặc server restart.
- Ledger ghi lại **số token thực nhận tại thời điểm cấp**; admin đổi config sau đó không làm thay đổi khoản đã cấp.
- Thêm script `sync-match-rewards.cjs` (dry-run mặc định) để rà và cấp bù các trận đã chốt nhưng thiếu reward.

### 7.3 Ví dụ nhịp tuần

- 2 trận, thua cả 2: 20 token = 1 lượt.
- 2 trận, thắng 1: 40 token = 2 lượt.
- 2 trận, thắng cả 2: 60 token = 3 lượt.
- Bet đúng 2 trận: +20 token.

## 8. Kiến trúc server

### 8.1 Routes

Public/authenticated:

| Method | Route | Mô tả |
|---|---|---|
| GET | `/api/cosmetics/catalog` | Danh mục active (cache client 10 phút) |
| GET | `/api/cosmetics/config` | Config công khai: token thưởng, giá quay, tỉ lệ, pity |
| GET | `/api/cosmetics/me` | Tủ đồ + equipped + token + pity |
| POST | `/api/cosmetics/equip` | Trang bị/bỏ một slot; validate ownership |
| POST | `/api/cosmetics/gacha/pull` | `{ count: 1\|10, requestId }` |

Admin:

| Method | Route | Mô tả |
|---|---|---|
| GET/POST/PATCH/DELETE | `/api/admin/cosmetics` | CRUD danh mục (tên, rarity, category, styleKey/assetPath, active, sort) |
| GET/PATCH | `/api/admin/cosmetics/config` | Xem/sửa token thưởng, giá quay, tỉ lệ, hoàn trùng, pity |
| POST | `/api/admin/cosmetics/grant` | Cấp món cho user |
| POST | `/api/admin/users/:id/tokens` | Cộng/trừ token (audit ledger) |

### 8.2 Services

- `cosmetics/catalogService.ts`: CRUD, validate styleKey/asset path, DTO.
- `cosmetics/configService.ts`: đọc/ghi `CosmeticConfig`, cache ngắn, validate, emit `DATA_CHANGED` scope `cosmetics`.
- `cosmetics/inventoryService.ts`: ownership, equip/unequip, DTO.
- `cosmetics/gachaService.ts`: roll, pity, duplicate refund, token atomic (đọc config).
- `cosmetics/rewardService.ts`: grant participation/win/bet theo config, ledger, sync script.
- `cosmetics/styles.ts` hoặc shared: preset styleKey.
- `repositories/CosmeticRepository.ts`: các query/insert/upsert, gồm config singleton.

### 8.3 Tích hợp DTO

- `authService.buildUserView`: thêm `cosmetics`, `gachaTokens`.
- `UserRepository`: select thêm `equippedCosmetics`, `gachaTokens`; `findProfilesByIds` trả cosmetics.
- Leaderboard `AccountInfo`: thêm cosmetics.
- `RoomState` player snapshot: joinRoom nhận cosmetics từ auth user; lưu vào `Player.cosmetics`.
- Chat: gắn cosmetics từ player snapshot khi gửi.
- Bet: gắn cosmetics từ player snapshot khi đặt.
- History: `historyProfiles` trả cosmetics mới nhất để lịch sử hiển thị theo hồ sơ hiện tại.
- Socket `SYNC_ROOM_COSMETICS`: sau khi equip, nếu user đang trong phòng, server đọc DB và cập nhật player snapshot + broadcast `ROOM_STATE_UPDATE`.
- `DATA_CHANGED` + client refetch `/me`: hiện `App.tsx` chưa refetch `/me` khi có `DATA_CHANGED`; bổ sung để số token đổi ngay.

### 8.4 Static assets

- Thêm `/media/cosmetics` trỏ tới `apps/server/assets/cosmetics` (hoặc `config.cosmeticsDir`), `maxAge: 30d`, CORP cross-origin như badges.
- CSP `img-src 'self'` đã đủ cho same-origin; nếu frontend deploy khác origin thì giữ CORP cross-origin.

## 9. Hiển thị trên web

### 9.1 Primitive

- `PlayerAvatar`: thêm prop `cosmetics` + `catalog`; render ảnh avatar, overlay khung (absolute, scale ~1.25, pointer-events-none), fallback chữ cái như hiện tại.
- `PlayerName` (mới): nameplate (nền/viền/gradient theo styleKey), màu chữ, font, accessory icon sau tên.
- `PlayerIdentity` (mới): ghép avatar + name + tier/badge/actions tùy biến; dùng chung cho mọi màn.
- `useCosmeticCatalog()`: fetch catalogue một lần, cache module-level + react-query style hiện có; map id → definition.
- `CosmeticPreview`: preview tủ đồ/trang bị.

### 9.2 Các màn cần gắn

| Khu vực | Component chính |
|---|---|
| Header | Token chip + avatar/khung của chính mình; chip mở GachaModal |
| Trang chủ / Join / Auth | Thẻ tài khoản, avatar + tên |
| Tài khoản | Preview hồ sơ, section “Bộ sưu tập” |
| Leaderboard | Bảng, modal chi tiết, account stats |
| Phòng chờ | Danh sách người chơi, panel chọn người, popup chi tiết |
| Spin | Thẻ người chơi, kết quả |
| Chọn đội trưởng | Danh sách Top, thẻ captain |
| Draft | Bể chọn, thẻ pick, 2 đội, lịch sử pick |
| Summary | Đội hình, kết quả series, ranking |
| Chat | Avatar + tên trong bong bóng chat |
| Bet | Danh sách người bet, kết quả kèo |
| Lịch sử / RoomDetail | Danh sách trận, modal chi tiết, ranking |
| Minigame | Danh sách người chơi/kết quả |
| Admin users | Danh sách tài khoản (hiển thị frame/name style) |

Nguyên tắc: dữ liệu hiển thị lấy từ (a) snapshot trong phòng/chat/bet, (b) profile hiện tại cho leaderboard/lịch sử. Không resolve bằng cách gọi API riêng cho từng hàng.

## 10. Asset pipeline và seed

### 10.1 Chuẩn hóa ảnh

Script `apps/server/scripts/prepare-cosmetics.cjs` (root npm script `cosmetics:assets`):

1. Đọc `tmp/downloads/avatar_outline/*_small_origin.png` → `apps/server/assets/cosmetics/frames/frame-<id>.webp`.
2. Đọc `tmp/downloads/avatar_accessory/*_small_origin.png` → `.../accessories/accessory-<id>.webp`.
3. Dùng `sharp` (devDependency) resize đúng 100/80px, WebP quality ~82, giữ alpha.
4. Sinh `apps/server/scripts/cosmetics-manifest.json`: itemId, category, name, rarity (hash), file, width/height.
5. In tổng dung lượng; nếu vượt ngưỡng ~20 MB thì dừng để xem lại trước khi commit.

Quyết định lưu asset: commit bộ WebP đã tối ưu vào `apps/server/assets/cosmetics` để deploy không phụ thuộc `tmp/downloads`. Nếu dung lượng vượt ngưỡng, chuyển sang `uploads/cosmetics` (gitignored) + tài liệu copy khi deploy.

### 10.2 Seed

`apps/server/scripts/seed-cosmetics.cjs`:

- Dry-run mặc định, `--apply` mới ghi DB.
- Upsert definition theo `itemId` với `$setOnInsert` → không ghi đè tên/rarity/active admin đã sửa.
- Seed preset nameplate/màu/font từ `@banpick/shared` (build shared trước khi chạy).
- In bảng tổng hợp theo category/rarity.

## 11. UI chi tiết

### 11.1 Tài khoản — “Bộ sưu tập”

- Hiển thị số token, pity gần nhất, nút **Quay 1** / **Quay 10** với giá đọc từ config (mở animation kết quả).
- Bộ lọc: Tất cả / Khung / Vật phẩm / Nameplate / Màu chữ / Font; công tắc “Chỉ hiện đã sở hữu”.
- Lưới item: ảnh/preview style, rarity, tên, trạng thái Đã có/Chưa có, nút Trang bị/Bỏ.
- Preview ngay bộ nhận diện của mình ở 2 kích thước (lớn trong hồ sơ, nhỏ trong danh sách).
- Khi equip thành công: cập nhật `useAuthStore`, invalidate leaderboard/history/account, gửi `SYNC_ROOM_COSMETICS` nếu đang trong phòng.

### 11.2 GachaModal

- Mở từ token chip trên header.
- Chọn 1 hoặc 10 lượt; hiển thị giá (từ config) và số token hiện có.
- Hoạt ảnh mở hộp theo hướng CSGO (xem mục 22): quay 1 dùng dải ngang, quay 10 dùng lưới lật thẻ theo độ hiếm; nhãn NEW/Trùng +N token.
- Nút “Mở tủ đồ” dẫn tới Account → Bộ sưu tập.
- Chặn bấm khi thiếu token hoặc đang xử lý; retry dùng cùng `requestId`.

### 11.3 Admin — tab “Ngoại trang”

- **Khối “Kinh tế & tỉ lệ”**: form chỉnh token tham gia/thắng/bet, giá quay 1/10 lượt, trọng số 5 nhóm, trọng số 5 độ hiếm, hoàn token trùng, ngưỡng pity legendary/mythic, bật/tắt bảo hiểm EPIC 10 lượt. Có nút “Khôi phục mặc định”, preview tổng trọng số và ước tính số token/tuần.
- Bảng danh mục: lọc theo category/rarity/active, tìm theo tên/itemId.
- Modal sửa: tên, category, rarity, styleKey/assetPath, active, sortOrder.
- Cấp món cho user theo username/displayName; cộng/trừ token có ghi chú.
- Lưu config phát `DATA_CHANGED` scope `cosmetics` để client làm mới giá/tỉ lệ đang hiển thị.
- Không upload ảnh trong MVP (asset seed sẵn); có thể bổ sung sau theo pattern badge.

## 12. Bảo mật, hiệu năng, biên

- Không tin cosmetics client gửi lên khi join/chat/bet/equip: server đọc từ tài khoản đã đăng nhập/DB.
- Equip chỉ chấp nhận itemId tồn tại, active và thuộc sở hữu (hoặc mặc định miễn phí).
- styleKey phải nằm trong allowlist; không render CSS tùy ý từ DB.
- Gacha rate limit + requestId; không lộ tỉ lệ thật theo cách có thể đoán? Tỉ lệ công khai là bình thường.
- Catalogue 561 item trả một lần, nén tốt; asset cache 30 ngày, WebP.
- Snapshot phòng/chat/bet chỉ chứa id (5 chuỗi ngắn), không chứa style/asset.
- Hồ sơ cũ/không có cosmetics vẫn render mặc định.
- Xóa tài khoản: ownership/ledger có thể còn orphan; không ảnh hưởng hiển thị, dọn sau nếu cần.
- Không cấp token cho trận offline/admin import để tránh farm.
- Hòa series/kèo không cấp token thắng/bet.

## 13. Kiểm thử

Server (`node:test`, build dist trước):

- Config: seed mặc định khi thiếu; validate số âm/tổng trọng số/hoàn trùng > giá; cache invalidate sau khi lưu; đổi config áp dụng cho lần cấp/quay kế tiếp, không hồi tố ledger cũ.
- Gacha: phân phối category/rarity với RNG giả lập; pity legendary/mythic; 10-pull đảm bảo EPIC+; hết pool fallback; trùng hoàn token theo config.
- Token: trừ đúng giá config, không âm, requestId idempotent, lỗi giữa chừng hoàn token.
- Equip: chỉ sở hữu, đúng slot, default miễn phí.
- Reward: tham gia 1 lần/phòng; thắng theo `ranking.winningTeamId`; bet đúng theo settlement; hòa không cấp; offline không cấp; retry idempotent.
- DTO: auth/leaderboard/room/chat/bet/history có cosmetics đúng.

Web:

- Build + lint.
- Browser với 3 tài khoản QA: quay gacha (tiêu token, nhận món, trùng hoàn), trang bị khung/nameplate/màu/font/accessory, thấy đồng bộ ở Lobby/Leaderboard/Draft/Chat/Summary/history.
- Admin: sửa rarity/active, cấp món, cộng token.
- Kiểm tra token sau khi kết thúc trận QA bằng test service; hạn chế tạo trận thật mới.

## 14. Thứ tự triển khai

1. Asset pipeline + catalogue preset + models + shared types + seed + `CosmeticConfig` mặc định.
2. Server: catalog/inventory/equip/config service + DTO auth/leaderboard/room/chat/bet/history + static route.
3. Gacha + token + pity + test (đọc toàn bộ giá/tỉ lệ từ config).
4. Reward service + hook finish/finalize + test + script sync (đọc token thưởng từ config).
5. Web primitives (PlayerAvatar/PlayerName/PlayerIdentity) + migrate toàn bộ màn.
6. Account “Bộ sưu tập” + GachaModal + token chip header (giá/tỉ lệ từ config).
7. Admin tab Ngoại trang: config kinh tế/tỉ lệ + CRUD danh mục + cấp món/token.
8. Build/test/lint, browser verify, cập nhật docs và memory.

## 15. Rủi ro và câu hỏi mở

- **Dung lượng asset**: 529 ảnh WebP (~8.4 MB); nếu vượt ngưỡng sẽ chuyển sang uploads + hướng dẫn deploy.
- **Tên khung**: 500 khung không có tên gốc; MVP dùng “Khung #<id>”, admin chỉnh dần.
- **Rarity tự động**: phân bổ theo hash có thể lệch cảm giác so với thiết kế AutoChess; admin sửa được.
- **Hai khái niệm thắng**: token người chơi dùng đội thắng series (`ranking`), token bet dùng đội thắng kèo (`betSettlement` sau handicap). Cần thống nhất hiển thị trong UI thưởng.
- **Pity dài hạn**: 500 khung/142 vật phẩm nên tủ đồ khó full; chấp nhận vì mục tiêu sưu tầm.
- **Font Google**: thêm 6 family có thể tăng thời gian tải lần đầu; dùng `display=swap`, chỉ tải weight cần thiết.
- **Token numbers** đã điều chỉnh theo 2 trận/tuần và nằm trong config admin; cần validate chặt để admin không đặt giá 0/hoàn trùng vượt giá gây farm token.

## 16. Kết quả mong đợi

- Mỗi người chơi có bộ nhận diện riêng hiển thị nhất quán toàn app.
- Vòng lặp chơi → nhận token → quay → trang bị tạo động lực tham gia trận và bet.
- Không ảnh hưởng luồng phòng hiện tại; mọi trường mới đều optional và có fallback mặc định.

## 17. Kết quả triển khai (2026-10-31)

- Asset: 529 ảnh sau lọc trùng tên đã chuyển sang WebP trong `apps/server/assets/cosmetics` (~8.4 MB), sinh `cosmetics-assets.json`, seed 561 definitions + config mặc định vào QA DB. Lọc trùng theo tên gốc (kể cả `null`), giữ đúng 1 đại diện mỗi tên; seed tự xoá definition seed cũ không còn trong manifest.
- Server: models `CosmeticDefinition`, `CosmeticOwnership`, `CosmeticConfig`, `CosmeticTokenTransaction`, `CosmeticGachaPull`; repository + catalog/inventory/config/gacha/reward services; routes public/auth/admin; static `/media/cosmetics`.
- Gacha: 1/10 lượt, bảo hiểm EPIC+ cho 10 lượt, pity legendary/mythic, trùng hoàn token theo config, `requestId` idempotent, trừ token atomic.
- Reward: token tham gia khi trận kết thúc; token thắng series và bet đúng khi chốt ranking; ledger unique chống cấp trùng; loại trừ phòng offline (`OFF...`), chỉ cấp cho bet đặt trước `finalizedAt`.
- Config admin: sửa token thưởng/giá/tỉ lệ/hoàn trùng/pity, cache invalidate ngay, có nút khôi phục mặc định và validate chặn cấu hình farm.
- Web: `PlayerAvatar` overlay khung 140% (không bị `max-width:100%` của ảnh làm co lại), fallback SVG chữ cái; `PlayerName` nameplate/màu/font/accessory, `PlayerIdentity`; gắn ở header (site + trong phòng), trang chủ, tài khoản, lobby, spin, captain, draft, summary, leaderboard, chat, bet, lịch sử, minigame, cheat sheet, admin user list.
- UI: token chip mở `GachaModal` ở header site và header trong phòng; mục “Bộ sưu tập” trong Tài khoản (filter nhóm, chỉ hiện sở hữu, **phân trang 24 món/trang**, trang bị/bỏ, preview, quay 1/10); admin tab “Ngoại trang” gồm config kinh tế/tỉ lệ, cấp vật phẩm, điều chỉnh token, sửa rarity/active, **phân trang 50 món/trang**.
- Kiểm chứng: build 3 package; `npm test` 189/189 pass; lint 0 error (16 warning cũ); browser QA xác nhận gacha trừ token/ra kết quả, 10-pull có EPIC+, requestId không trừ 2 lần, equip khung/nameplate/màu/font/accessory hiển thị ở trang chủ, lobby, leaderboard; đổi config admin phản ánh ngay qua API công khai.
- Giới hạn: chưa upload ảnh ngoại trang mới từ admin (chỉ dùng asset seed); nameplate/màu/font là preset CSS; token thưởng bet phụ thuộc thời điểm đặt bet như mô tả ở 7.1.

## 18. Điều chỉnh sau feedback (2026-10-31)

- Giữ nameplate (không bỏ); nameplate/màu/font vẫn là preset CSS và hiển thị như cũ.
- Khung avatar: bỏ giới hạn `max-width: 100%` của ảnh để overlay đạt 140% kích thước avatar, không còn cảm giác khung bị co/nhỏ hơn avatar.
- Avatar không có ảnh: fallback SVG chữ cái tỉ lệ theo khung (thay vì chữ nhỏ), vẫn hiển thị khung đang trang bị.
- Tủ đồ người chơi: phân trang 24 món/trang; admin danh mục ngoại trang: phân trang 50 món/trang; bộ lọc reset về trang 1.
- Seed: lọc trùng theo **tên gốc** (bao gồm `null`), giữ đúng 1 đại diện mỗi tên. Kết quả còn 529 asset (387 khung + 142 vật phẩm) và 561 definitions (thêm 32 preset style); seed kiểm tra trùng tên và tự xoá definition seed cũ không còn trong manifest, đồng thời gỡ ownership/equip trỏ tới item đã xoá.
- Kiểm chứng lại: build 3 package, 190/190 test, lint 0 error; catalogue API trả 561 item, 0 tên trùng; tủ đồ hiển thị `Trang 1/17 · 387 vật phẩm` cho khung; admin hiển thị `Trang 1/12 · 561 vật phẩm`; khung render 42px quanh avatar 32px ở header.

## 19. Tinh chỉnh màn tài khoản và độ mượt trang bị (2026-10-31)

- Màn Tài khoản tách thành tab dọc: **Hồ sơ / Thống kê & Huy hiệu / Bộ sưu tập**; thống kê và huy hiệu xem chung một tab; trên màn hẹp chuyển thành tab ngang cuộn được.
- API `GET /api/cosmetics/me` trả thêm `ownedByCategory` để tủ đồ lọc theo nhóm bằng bucket có sẵn, không quét toàn bộ `ownedIds`.
- Trang bị optimistic: cập nhật ngay inventory + user trong store, không gọi lại `/me`; frame/nameplate/accessory đổi tức thì trên header và preview.
- Scope `DATA_CHANGED` mới `profile`: trang bị chỉ phát scope này; client xoá cache leaderboard/cheat sheet/history nhưng **không** refetch account stats, `/me` hay catalogue/config. Nhờ vậy equip chỉ có 1 request `POST /api/cosmetics/equip`, không còn giật do refetch dây chuyền.
- Gacha cập nhật inventory/token local từ response, không reload toàn bộ tủ đồ trong lúc quay.

## 20. Giảm gọi API catalogue ngoại trang (2026-11-01)

- Đo trước: `/api/cosmetics/catalog` (89.7KB, ~270-350ms) được gọi **1 lần lúc tải trang + 1 lần mỗi lần mở modal chi tiết trận**, vì `ensureLoaded()` trong `apps/web/src/lib/cosmeticCatalog.ts` không có cờ "đã tải" còn hook gọi nó theo mỗi mount (`PlayerName`/`PlayerAvatar` mount lại khi mở modal).
- Store giờ có cờ `loaded`: chỉ gọi server khi chưa có dữ liệu hoặc vừa bị invalidate; request đang bay vẫn gộp theo `inFlight`; lỗi tải thì lần mount sau tự thử lại.
- Scope `DATA_CHANGED` mới `cosmeticCatalog`: chỉ `catalogService` (thêm/sửa/xóa món) phát scope này và `invalidateCosmeticCatalog()` mới refetch catalogue. Scope `cosmetics` (gacha/equip/reward/config) chỉ làm mới config như trước, không kéo lại catalogue.
- Server: `listPublic()` memo 60 giây trong tiến trình, vô hiệu ngay khi admin sửa catalogue; route `/api/cosmetics/catalog` set `Cache-Control: public, max-age=15, must-revalidate` và tái dùng ETag Express sinh sẵn.
- Seed ghi DB trực tiếp không đi qua service nên có thể trễ tối đa 60 giây (TTL memo); restart process là thấy ngay.
- `CosmeticRepository.listActiveDefinitions/listDefinitions` thêm `_id: 1` làm tie-breaker: sort cũ `(category, rarity, sortOrder)` có nhiều món trùng khóa nên thứ tự đọc không đảm bảo ổn định, làm ETag (và thứ tự admin thấy) đổi dù nội dung không đổi. 5 lần đọc liên tiếp giờ cho cùng hash thứ tự.
- Kết quả đo lại trên QA (`/history` + mở 3 modal chi tiết, 6 người chơi/thẻ): catalogue còn **1 request/phiên trang** (304, 300 byte, 23ms); curl trực tiếp giảm từ 347ms xuống 4ms khi memo/ETag hit; nameplate, màu/font, accessory và modal Gacha vẫn render bình thường.

## 20. Tinh chỉnh hiển thị sau feedback 2 (2026-10-31)

- Avatar ở thẻ hồ sơ chung (đầu màn Tài khoản, header) hiển thị đúng khung đang trang bị; avatar trong mục “Ảnh đại diện” của tab Hồ sơ **không** gắn khung để tránh nhầm khi chọn ảnh.
- Avatar danh sách người chơi ở Lobby đổi từ khung vuông bo góc sang hình tròn như các màn khác.
- Vật phẩm chưa sở hữu vẫn hiển thị preview (mờ 60%) kèm icon khóa nhỏ, thay vì chỉ hiện ổ khóa.
- Bảng Điểm Hạng Trung Bình: cột Người chơi tăng 240→280px, cột Tier giảm 96→76px, cột Huy hiệu tăng 112→148px; badge dùng `flex-nowrap` để `+N` không rớt dòng.
- Thống kê không còn tab riêng; gộp chung tab **“Tổng quan”** (nhãn ngắn, một dòng).

## 21. Admin cấp vật phẩm/token theo username (2026-10-31)

- API `POST /api/admin/cosmetics/grant` và `/tokens` nhận `{ user }`, `{ userId }` hoặc `{ username }`; chuỗi 24 ký tự hex được hiểu là User ID, còn lại tra theo username (bỏ `@` nếu có).
- Admin UI đổi placeholder thành “User ID hoặc username (vd qa.badge01)” cho cả cấp vật phẩm và điều chỉnh token.
- Kiểm chứng bằng API thật: cấp `FRAME_522` cho `qa.badge02` theo username thành công; cộng/trừ 1 token theo username trả số dư 501 → 500.

## 22. Hoạt ảnh mở hộp kiểu CSGO (2026-11-02)

- **Quay 1 — `GachaReel`**: dải ngang 44 ô (món thật ở ô thứ 38), các ô còn lại lấy ngẫu nhiên theo đúng `rarityWeights` trong config nên xác suất hiển thị giống tỉ lệ thật. Dải chạy bằng `transform: translate3d` + `requestAnimationFrame`, đường cong ease-out quart 5,2 giây, blur động theo vận tốc, tiếng tick khi có ô chạy qua tâm, `spin.lock` khi đáp và viền marker nhấp màu theo độ hiếm. Điểm dừng lệch tâm ±22% bề rộng ô để không lần nào giống lần nào.
- **Quay 10 — `GachaFlipGrid`**: 10 thẻ lật lần lượt ~150ms/thẻ, thứ tự hiển thị sắp theo độ hiếm tăng dần nên món quý nhất nằm cuối và lật sau cùng. Mỗi thẻ lật phát `ui.click` (Thường/Hiếm), `ui.success` (Sử thi), `spin.winner` + confetti (Huyền thoại/Thần thoại).
- **`gachaFx.ts`**: rank/màu glow theo độ hiếm, sắp xếp kết quả, confetti bắn vào canvas riêng `z-index:200` (canvas toàn cục của app chỉ ở z-100 nên bị modal z-[120] che mất), hook `prefers-reduced-motion` và bộ đếm bỏ qua trong localStorage.
- **Bỏ qua**: nút “Bỏ qua hoạt ảnh” trong lúc quay; sau 3 lần bấm thì tự bỏ qua (`banpick.gacha.autoSkip=1`) và hiện link “Bật lại hoạt ảnh”. `prefers-reduced-motion: reduce` cũng bỏ luôn hoạt ảnh, hiện kết quả ngay.
- **Watchdog**: rAF bị đình chỉ khi tab ẩn nên có `setTimeout` chốt dải quay sau 5,7 giây; người dùng quay lại tab sẽ thấy kết quả thay vì modal treo ở “Đang mở hộp”.
- Trục trặc đã sửa khi kiểm chứng: nút Bỏ qua chưa nối sang `GachaReel` (`finishRef` chỉ được gán khi hiệu ứng khởi động, mà hiệu ứng lại không chạy khi tab ẩn) → thêm effect theo dõi `skip` và mặc định `finishRef` gọi thẳng `onDone`.
- Logic token không đổi: server vẫn trả đủ `pulls` trước khi hiển thị, `setInventory`/`setUser` lạc quan giữ nguyên, không thêm API và không thêm dependency.
- Kiểm chứng trên QA (`qa.badge02`): quay 1 chạy dải (44 ô, transform tăng dần tới ~2.7k px) rồi ra thẻ kết quả; quay 10 ra 10 thẻ theo thứ tự Thường → Hiếm → Sử thi → Huyền thoại, còn skeleton trước khi lật và hết skeleton sau khi lật; bấm Bỏ qua giữa chừng cho kết quả trong ≤100ms; đủ 3 lần bỏ qua thì lượt sau hiện kết quả ngay và có nút bật lại; bật `prefers-reduced-motion` giả thì không sinh dải quay; confetti tạo canvas z-200; console không có error/warning.

## Cập nhật 2026-11-07 — thử đồ, xem pool, lịch sử

- **Thử đồ:** mỗi thẻ trong bộ sưu tập có nút "Thử" (không đổi luồng bấm-thẻ-trang-bị lạc quan). Modal ghép món vào bộ đang dùng bằng `IdentityPreview` (avatar + khung + tên + nameplate) và chỉ trang bị khi bấm "Trang bị món này"; món chưa sở hữu vẫn xem được nhưng nút bị khoá.
- **Xem trước nhận diện:** tab Hồ sơ có card "Xem trước nhận diện" dùng giá trị nháp (tên/ảnh) + ngoại trang đang trang bị, có nút đổi "bản đang lưu / sau khi lưu". Ô `AvatarPicker` vẫn cố ý không gắn khung.
- **Pool & tỉ lệ:** nút "Xem pool & tỉ lệ" trong modal gacha hiện trọng số theo độ hiếm, số món và thumbnail từng món (khung xanh = đã sở hữu). Không gọi API mới, đọc catalogue/config đã tải.
- **Lịch sử:** nút "Lịch sử" trong bộ sưu tập mở modal 2 tab — Token (sổ cái `CosmeticTokenTransaction`, kèm roomCode/ghi chú) và Lượt quay (`CosmeticGachaPull`, kèm token còn lại, món mới/hoàn token). API: `GET /api/cosmetics/tokens/history`, `GET /api/cosmetics/gacha/history` (phân trang, tối đa 50/trang, chỉ đọc).
