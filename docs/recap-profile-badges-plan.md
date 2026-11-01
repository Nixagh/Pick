# Kế hoạch: Recap trận, hồ sơ người chơi nâng cao và huy hiệu hoạt động mới

- Nhánh: `feat/recap-profile-badges`
- Ngày lập: 2026-11-01
- Trạng thái: **P1 recap, P2 hồ sơ V1, P3 data capture, P4a badge ranking/ngoại trang và P4b badge bet/minigame/Tộc-Hệ đã triển khai**

## 0. Quyết định đã chốt (2026-11-01)

- Recap dùng `html-to-image`, xuất PNG; MVP **không** hiển thị kèo, chỉ đội hình + Tộc/Hệ + huy hiệu.
- Đồng ý bổ sung `matchSummary.minigames` và `userId` vào bet khi làm P3.
- Giữ đủ **7 badge ngoại trang** đã đề xuất.
- Badge ngoại trang **không tính preset FREE**.

## 1. Mục tiêu

1. **Recap trận**: tạo ảnh tổng kết đẹp để chia sẻ sau khi trận kết thúc, dùng được cả ở Summary hiện tại và Lịch sử trận cũ.
2. **Hồ sơ người chơi nâng cao**: bổ sung thống kê sâu (phong độ, placement, đối đầu, hoạt động bet/minigame/Tộc-Hệ) vào modal hồ sơ.
3. **Huy hiệu hoạt động mới**: thêm badge tự động cho bet, minigame, Tộc/Hệ, ngoại trang/sưu tầm và các mốc placement, tận dụng hệ badge hiện có.

Nguyên tắc:
- Ưu tiên tái dùng dữ liệu/hạ tầng hiện có; không đổi luồng thi đấu chính.
- Không làm nặng thêm màn Leaderboard/Cheat Sheet; mọi thống kê mới phải có cache hoặc query theo user.
- Không tự trao/thu hồi dữ liệu cũ ngoài ý muốn; badge mới seed theo kiểu ADD_ONLY.

## 2. Hiện trạng dữ liệu

| Dữ liệu | Nơi lưu | Đủ cho |
|---|---|---|
| Đội hình, đội trưởng, người chơi | `RoomState.teams` → `Room` Mongo khi FINISHED | Recap, profile cơ bản |
| Clan pick 3 đợt | `matchSummary.clanResults` | Recap, thống kê Tộc/Hệ |
| Ranking 3 đợt, entries, playerResults | `matchSummary.ranking` | Placement, W/L/D, streak, head-to-head |
| Kèo | `Room.bets` (playerId/displayName/teamId/timestamp) | Thống kê bet (cần map player → account) |
| Minigame | Chỉ trong RAM `RoomState.minigame` | **Chưa đủ** cho lịch sử/badge |
| Ngoại trang đã sở hữu | `CosmeticOwnership` + `CosmeticDefinition` (category/rarity) | Badge sưu tầm, tủ đồ |
| Lịch sử gacha | `CosmeticGachaPull` (count, results, rarity) | Badge số lượt quay / độ hiếm |
| Trang bị hiện tại | `User.equippedCosmetics` | Badge “full slot”/phong cách |
| Badge definitions/awards | Mongo | Badge hiện có + badge mới |

Điểm quan trọng:
- `getLeaderboardSource()` hiện chỉ select `code`, `matchSummary.finishedAt`, `matchSummary.ranking`; đủ cho thống kê placement/head-to-head nhưng **không có** bets/clanResults/teams.
- Modal hồ sơ hiện dùng `/api/accounts/:id/stats` và `AccountStatsModal`; có sẵn badge, stats cơ bản, recentMatches.
- Minigame chưa được ghi vào `matchSummary`, nên muốn thống kê/badge minigame phải bổ sung persistence trước.
- Bet lưu `playerId` của phòng, không có `userId`; với dữ liệu mới nên snapshot thêm `userId` khi đặt kèo, dữ liệu cũ resolve qua ranking/teams.

## 3. Tính năng 1 — Thẻ recap trận

### 3.1 Trải nghiệm

- Nút **“Tạo ảnh recap”** ở:
  - `SummaryView` khi trận đã kết thúc.
  - `HistoryView` khi mở chi tiết trận cũ.
- Bấm mở modal preview card + các hành động:
  - Tải PNG.
  - Chia sẻ qua Web Share API nếu trình duyệt hỗ trợ.
  - Sao chép ảnh vào clipboard nếu hỗ trợ; fallback tải file.
- Không cần đăng nhập thêm, không ghi DB, không upload ảnh ở MVP.

### 3.2 Nội dung card

- Header: tên app, mã phòng, ngày, “MATCH RECAP”.
- Winner hero: đội thắng, màu đội, điểm/tổng điểm ranking, chênh lệch điểm.
- Đội hình:
  - 2 đội: 2 cột lớn.
  - 3–4 đội: grid 2×2, mỗi đội thu gọn.
  - Avatar + tên + Tier; đội trưởng có crown; tối đa 1–2 huy hiệu/người nếu đủ chỗ.
- Tộc/Hệ: icon + tên theo từng đợt, gộp theo đội; ẩn nếu trận cũ không có dữ liệu.
- Footer: mã phòng/URL app.
- MVP **không** đưa kèo vào ảnh để tránh rối và tránh lộ thông tin ngoài ý muốn; có thể thêm toggle sau.

### 3.3 Cách render

Đề xuất MVP: **render phía client** bằng DOM card + `html-to-image` xuất PNG 1080×1350.

- Ưu điểm: giữ nguyên style Tailwind, không cần server/asset pipeline mới, chia sẻ được ngay.
- Ảnh avatar/clan lấy từ server cùng origin nên không bị CORS; avatar ngoài domain fallback thành chữ cái đầu.
- Không thêm endpoint server ở MVP.

Phương án thay thế:
- Native Canvas/SVG tự vẽ: không thêm dependency nhưng code layout/text wrapping/ảnh tốn nhiều công.
- Server render `/api/history/:id/recap.png` bằng `sharp`: phù hợp khi cần link preview/OG image, cache ảnh; làm ở phase sau.

### 3.4 Dữ liệu đầu vào

Tạo một builder dùng chung, nhận `RoomState` (Summary) hoặc room detail từ `/api/rooms/history/:id`:

```ts
interface RecapModel {
  roomCode: string;
  finishedAt: number;
  teams: Array<{
    teamId: string;
    name: string;
    color: string;
    score: number;
    rank?: number;
    captainId?: string;
    players: Array<{ userId?: string; displayName: string; avatarUrl?: string; tier?: number; badges?: BadgeView[] }>;
    clanIds: string[];
  }>;
  winnerTeamId?: string | null;
  scoreDiff?: number;
  rankingTeamPoints?: Array<{ teamId: string; totalPoints: number; rank: number }>;
}
```

- Winner lấy theo `matchSummary.winningTeamId` / ranking; fallback đội có điểm thấp nhất.
- Trận cũ thiếu ranking/Clan/Huy hiệu thì ẩn section tương ứng, không lỗi.
- Tên dài truncate; đội 4 người dùng layout compact.

### 3.5 Kiểm thử

- Unit test builder: 2/3/4 đội, thiếu ranking, hòa, thiếu clan, avatar rỗng, tên dài.
- Browser: tạo ảnh từ Summary và History, kiểm tra file PNG, kích thước, nội dung; thử Web Share/fallback.
- Hồi quy: không ảnh hưởng layout Summary/History khi không mở modal.

## 4. Tính năng 2 — Hồ sơ người chơi nâng cao

### 4.1 Phạm vi đề xuất

**V1 (không cần đổi schema):**
- Tỉ lệ thắng, tỉ lệ vào top 3 (podium), placement trung bình, tốt nhất/xấu nhất.
- Phân bố placement (hạng 1/2/3/4…), chuỗi thắng hiện tại/dài nhất.
- Form 10 trận gần nhất.
- **Đối đầu**: chọn đối thủ, xem số trận cùng đội/đối đầu, W/L/D, placement trung bình, lần gặp gần nhất.
- Thống kê Tộc/Hệ: số lần chọn, số Tộc/Hệ khác nhau, tỉ lệ thắng khi chọn (nếu `clanResults` có).

**V2 (sau khi bổ sung dữ liệu):**
- Bet: số kèo, số kèo đúng, tỉ lệ, chuỗi đúng, tổng token thưởng từ bet.
- Minigame: số trận, số thắng, thắng theo từng trò.
- Có thể thêm biểu đồ xu hướng điểm/placement theo thời gian.

### 4.2 API

Mở rộng `/api/accounts/:id/stats` (giữ response cũ để không breaking):

```ts
{
  account: {
    ...existing,
    profile: {
      winRate: number;
      podiumRate: number;
      avgPlacement: number;
      bestPlacement: number;
      worstPlacement: number;
      top3Count: number;
      placementCounts: Record<string, number>;
      currentWinStreak: number;
      longestWinStreak: number;
      form: Array<{ matchKey: string; roomCode?: string; placement: number; result: 'WIN'|'LOSS'|'DRAW'|null; lockedAt: number }>;
    }
  }
}
```

- Head-to-head tách endpoint để tránh payload lớn:
  - `GET /api/accounts/:id/head-to-head?opponentId=...&limit=...`
- V2 activity:
  - `GET /api/accounts/:id/activity` trả `bets`, `clans`, `minigames`, `tokensFromBet`.
  - Có thể gộp vào stats nếu payload vẫn nhỏ; ưu tiên endpoint riêng.

### 4.3 Cách tính

- V1 dùng `getLeaderboardSource()` (đã cache 6h) + `collectSeriesRecords` hiện có để tính placement/streak.
- Head-to-head dựa trên `matchSummary.ranking.matches[].entries[]` (có `userId`, `teamId`, `placement`):
  - Cùng trận + cùng team = “cùng đội”; khác team = “đối đầu”.
  - Kết quả trận lấy từ `winningTeamId`/`teamResults`.
- Clan: cần thêm `matchSummary.clanResults` và `teams` vào một loader riêng cho profile; không đưa vào cache leaderboard mặc định để tránh phình payload.
- Bet: snapshot `userId` khi đặt kèo; dữ liệu cũ resolve `playerId` qua ranking entries; nếu không resolve được thì bỏ khỏi thống kê và ghi log.
- Minigame: dùng `matchSummary.minigames` sau khi bổ sung ở mục 5.2.

### 4.4 UI

Giữ `AccountStatsModal` gọn; thêm tab nội bộ:
- **Tổng quan**: các số lớn (win rate, avg placement, podium), form 10 trận, placement bars; giữ stats/badges cũ.
- **Đối đầu**: ô tìm đối thủ, summary W/L/D, danh sách lần gặp gần nhất; nếu chưa chọn thì gợi ý đối thủ thường gặp.
- **Hoạt động**: bet/minigame/Tộc-Hệ dạng card; ẩn tab/section nếu chưa có dữ liệu.
- Không nhồi toàn bộ lịch sử vào modal; danh sách dài mở modal con hoặc trang chi tiết tài khoản.

### 4.5 Hiệu năng & quyền riêng tư

- V1 chỉ tính từ cache leaderboard; head-to-head cache theo cặp user (TTL ngắn).
- V2 query theo user + select tối thiểu, có index userId/room; không N+1.
- Chỉ hiển thị thống kê công khai; không lộ token balance, lịch sử giao dịch hay lựa chọn kèo chi tiết ngoài phạm vi trận đã công khai.

### 4.6 Kiểm thử

- Unit test: win rate, podium rate, placement counts, streak, form, head-to-head same/opposite team, tie/draw, dữ liệu thiếu userId.
- API: 404 user, window clamp, cache invalidation sau trận mới.
- UI: modal compact trên mobile, tab switching, empty states, badge vẫn hiển thị.

## 5. Tính năng 3 — Huy hiệu cho hoạt động mới

### 5.1 Nguyên tắc

- Badge thành tích dùng `tracking: PERMANENT` (không dùng LIVE trừ khi là “đương kim”).
- Rule ưu tiên tái dùng `THRESHOLD`/`TOP_METRIC`; chỉ thêm rule type mới nếu thật cần (ví dụ chuỗi bet).
- Mọi metric mới phải có nguồn dữ liệu ổn định và chống tính sai khi thiếu dữ liệu.
- Seed theo `$setOnInsert`, không ghi đè badge admin đã sửa; backfill là tùy chọn.

### 5.2 Dữ liệu cần bổ sung

#### Minigame (bắt buộc nếu muốn badge minigame)
- Thêm vào `MiniGameState`/`MatchSummary` một bản ghi gọn khi minigame kết thúc:
```ts
interface MiniGameResultRecord {
  game: MiniGameId;
  context: 'FIRST_PICK' | 'PICK';
  playedAt: number;
  winnerTeamIndex: number;
  players: Array<{ playerId: string; userId?: string; teamIndex: number; score: number; elapsedMs: number; autoCompleted?: boolean }>;
}
```
- Lưu `matchSummary.minigames?: MiniGameResultRecord[]` (hoặc `room.minigameHistory` rồi copy sang summary khi finish).
- `EACH_PICK` có thể có nhiều bản ghi; `FIRST_PICK` một bản ghi.
- Không backfill được minigame của các trận cũ vì dữ liệu chưa từng lưu.

#### Bet
- Thêm `userId?: string` vào bet khi đặt (snapshot).
- Khi tính, map bet → trận đã chốt; bet đúng nếu `teamId` trùng đội thắng theo ranking/`winningTeamId`; bỏ qua bet của trận chưa chốt.
- Dữ liệu cũ: resolve `playerId` qua ranking entries; nếu không được thì bỏ khỏi mẫu.
- Có thể lưu `betStats` snapshot vào player result khi finalize để tránh tính lại mỗi lần; chỉ làm nếu query nặng.

#### Tộc/Hệ
- `matchSummary.clanResults` đã có; cần loader kèm `teams`/`captains` để map người chơi theo team.
- Không cần đổi schema.

#### Ngoại trang
- Nguồn dữ liệu đã có sẵn, không cần đổi schema:
  - `CosmeticOwnership`: đếm item đã sở hữu theo `userId`, join `CosmeticDefinition` để lấy category/rarity/active.
  - `CosmeticGachaPull`: tổng `count` các lượt quay (1/10) và số kết quả EPIC+ nếu cần.
  - `User.equippedCosmetics`: số slot đang trang bị (frame/accessory/nameplate/nameColor/nameFont).
- Chỉ tính definition `active`, bỏ ownership trỏ tới definition đã xóa/không còn trong catalogue; không tính preset FREE.
- Có thể backfill ngay cho người chơi hiện tại vì dữ liệu đã tồn tại.
- Badge “trang bị đủ slot” nên được đánh giá lại khi equip (không chỉ khi chốt trận), để cấp ngay khi người chơi đạt điều kiện.

### 5.3 Metric/rule mới đề xuất

Thêm vào `BadgeMetric`:
- Ranking: `top3Count`, `podiumRate`, `avgPlacement`, `bestPlacement`, `worstPlacement`.
- Bet: `betsPlaced`, `betsWon`, `betWinRate`.
- Clan: `clanPicks`, `clanUniqueCount`.
- Minigame: `minigamePlayed`, `minigameWins`.
- Ngoại trang: `cosmeticOwnedCount`, `cosmeticCategoryCount` (số category khác nhau đã sở hữu), `cosmeticLegendaryPlusCount`, `cosmeticMythicPlusCount`, `gachaPulls`, `equippedCosmeticSlots`.

Rule:
- `THRESHOLD` dùng cho hầu hết metric; `betWinRate` cần `minSample` (ví dụ ≥20 kèo).
- `STREAK` hiện chỉ WIN/LOSS/DRAW; nếu muốn “chuỗi bet đúng” thêm `BET_WIN` vào rule hoặc thêm rule type `ACTIVITY_STREAK` (chỉ làm nếu cần).
- `TOP_METRIC` cho “nhiều kèo thắng nhất”, “nhiều minigame win nhất” nếu muốn vinh danh; cân nhắc vì LIVE/competition.

### 5.4 Catalogue badge đề xuất

| Code | Tên | Rule đề xuất | Độ hiếm |
|---|---|---|---|
| `TOP3_10` | Vững vàng | THRESHOLD `top3Count ≥ 10` | RARE |
| `AVG_PLACEMENT_2` | Tay chơi ổn định | THRESHOLD `avgPlacement ≤ 2`, `minSample ≥ 10` | EPIC |
| `BET_WINS_10` | Nhà tiên tri | THRESHOLD `betsWon ≥ 10` | RARE |
| `BET_STREAK_5` | Chuỗi kèo thần thánh | STREAK `BET_WIN ≥ 5` | EPIC |
| `BET_ACCURACY_70` | Đọc kèo chuẩn | THRESHOLD `betWinRate ≥ 0.7`, `minSample ≥ 20` | LEGENDARY |
| `MINIGAME_PLAYED_25` | Đấu trí | THRESHOLD `minigamePlayed ≥ 25` | COMMON |
| `MINIGAME_WINS_10` | Bậc thầy minigame | THRESHOLD `minigameWins ≥ 10` | EPIC |
| `CLAN_DIVERSITY_10` | Bách hệ | THRESHOLD `clanUniqueCount ≥ 10` | RARE |
| `CLAN_PICKS_20` | Nhà sưu tầm Tộc/Hệ | THRESHOLD `clanPicks ≥ 20` | RARE |
| `COSMETIC_OWNED_25` | Tủ đồ có gu | THRESHOLD `cosmeticOwnedCount ≥ 25` | RARE |
| `COSMETIC_OWNED_100` | Nhà sưu tầm | THRESHOLD `cosmeticOwnedCount ≥ 100` | EPIC |
| `COSMETIC_ALL_CATEGORIES` | Phong cách toàn diện | THRESHOLD `cosmeticCategoryCount ≥ 5` | RARE |
| `COSMETIC_LEGENDARY` | Hàng hiệu | THRESHOLD `cosmeticLegendaryPlusCount ≥ 1` | EPIC |
| `COSMETIC_MYTHIC` | Bộ sưu tập thượng hạng | THRESHOLD `cosmeticMythicPlusCount ≥ 1` | LEGENDARY |
| `GACHA_PULLS_100` | Tay quay chuyên nghiệp | THRESHOLD `gachaPulls ≥ 100` | EPIC |
| `STYLE_FULL_LOADOUT` | Đủ bộ | THRESHOLD `equippedCosmeticSlots ≥ 5` | RARE |

Ghi chú:
- Tên/độ hiếm có thể đổi; nên giữ 2–3 badge mỗi nhóm, tránh loãng. Danh sách trên là đề xuất, có thể cắt bớt khi chốt.
- Badge ranking-based (`TOP3_10`, `AVG_PLACEMENT_2`) và **toàn bộ badge ngoại trang** có thể ship trước vì dữ liệu đã có.
- Badge bet/clan có thể backfill từ dữ liệu cũ (nếu resolve được); badge minigame chỉ tính từ trận mới sau khi có persistence.
- Badge ngoại trang dùng `THRESHOLD` + metric mới, không cần rule type mới; admin vẫn dùng form hiện tại sau khi thêm nhãn metric.
- `GACHA_PULLS_100` tính theo **số lượt quay** (count 1/10), không phải số lần bấm quay.
- `STYLE_FULL_LOADOUT` cần đánh giá lại khi equip; nếu người chơi tháo đồ sau khi đạt, badge vẫn giữ (PERMANENT).

### 5.5 Admin, seed, migration

- Mở rộng `BADGE_METRIC_LABELS` + dropdown rule builder; admin có thể tạo/sửa badge mới.
- Thêm definition vào `apps/server/scripts/badge-catalog.cjs`.
- Quy trình production:
  - `seed-badge-catalog.cjs` dry-run → `--apply`.
  - `--backfill` nếu muốn trao ngay cho người đã đạt; nếu không, badge được tính khi chốt ranking tiếp theo/admin bấm tính lại.
- Không migration Mongo cho metric mới (chỉ là string enum trong code); dữ liệu minigame/bet cần thay đổi schema như mục 5.2.
- Badge ngoại trang có thể backfill ngay từ `CosmeticOwnership` + `CosmeticGachaPull`; nên chạy `seed-badge-catalog --apply --backfill` một lần sau khi thêm catalogue.
- Badge minigame của trận trước khi deploy sẽ không có; ghi rõ trong docs/notice.
- Với badge ngoại trang, cần trigger đánh giá lại sau khi **gacha/grant item/equip** để badge xuất hiện ngay, không chờ trận tiếp theo; chỉ đánh giá user liên quan để tránh quét toàn bộ.

### 5.6 Hiệu năng

- Badge evaluator chạy sau khi chốt ranking; tránh query DB cho từng badge/user.
- Xây một snapshot `ActivityStats` cho các user liên quan mỗi lần tính, dùng cache leaderboard + activity data.
- Bet/minigame/clan chỉ tính cho user có award hoặc người tham gia trận vừa chốt; không quét toàn bộ collection mỗi lần.
- Ngoại trang: aggregate `CosmeticOwnership` join definition + `CosmeticGachaPull` theo danh sách userId; chỉ chạy khi có definition dùng metric ngoại trang. Cache ngắn và invalidate khi ownership/gacha/equip thay đổi.
- Nếu tính toàn bộ khi seed/backfill, chạy theo batch + log tiến độ.

### 5.7 Kiểm thử

- DTO/rule validation cho metric mới; admin form không lưu metric sai.
- Evaluator: ngưỡng, minSample, bet accuracy, streak, thiếu dữ liệu, dữ liệu cũ.
- Ngoại trang: đếm đúng owned theo definition active, distinct category, rarity, gacha count, equipped slots; bỏ qua orphan definition; không tính trùng ownership.
- Seed script idempotent; backfill ADD_ONLY; badge admin edit không bị ghi đè.
- Hồi quy badge cũ/LIVE, leaderboard/account badges; trigger đánh giá sau equip/gacha không làm chậm request chính.

## 6. Thứ tự triển khai đề xuất

| Phase | Nội dung | Phụ thuộc | Giá trị |
|---|---|---|---|
| P1 | Recap MVP (client PNG, Summary + History) | Không | Cao, độc lập |
| P2 | Profile V1: placement/streak/form/head-to-head dùng dữ liệu ranking sẵn có | Không | Cao |
| P3 | Data capture: lưu minigame result + `userId` cho bet; profile activity tab | P2 | Nền tảng cho badge |
| P4a | Badge ranking-based + **badge ngoại trang** + seed/backfill | Không (dữ liệu đã có) | Có thể ship sớm |
| P4b | Badge bet/clan/minigame + backfill phần dữ liệu cũ | P3 | Hoàn thiện |
| P5 (sau) | Recap server-side/OG link, biểu đồ xu hướng, minigame all-rounder | P1/P3 | Mở rộng |

Lý do thứ tự: recap độc lập và dễ ship; profile V1 chỉ cần dữ liệu đã có; badge hoạt động mới phụ thuộc vào việc lưu dữ liệu minigame/bet ổn định.

## 7. Kiểm thử tổng thể

- Server: unit test builder stats/head-to-head/badge metrics; test API; test seed/backfill idempotent.
- Web: build/lint; unit test builder Recap; browser verify card download/share, profile tabs, empty states, mobile.
- Dữ liệu: fixture 2/3/4 đội; trận thiếu ranking/clan/minigame; user không có userId; bet cũ.
- Hồi quy: draft, Summary, history, leaderboard, badge cũ, cache invalidation.

## 8. Quyết định còn mở

1. **Profile V1**: chốt các chỉ số ở mục 4.1; có cần “đối đầu” ngay MVP hay để V1.1?
2. **Badge ưu tiên**: làm badge ranking-based + ngoại trang trước rồi mới đến bet/minigame, hay chờ đủ dữ liệu mới làm một đợt?
3. **Tên/độ hiếm badge** ở bảng 5.4 có cần đổi không?
4. **Phạm vi share**: chỉ tải PNG/Web Share (đã triển khai) hay cần link public/OG image ngay?

## 9. P1 đã triển khai

- `apps/web/src/lib/recapModel.ts`: chuẩn hóa room Summary/lịch sử thành model recap (winner, đội, người chơi, Tộc/Hệ, ranking points).
- `apps/web/src/components/RecapCard.tsx`: card 1080×1350, hỗ trợ 2–4 đội, avatar/frame/name cosmetics, Tier, captain, tối đa 2 badge/người, clan theo đợt.
- `apps/web/src/components/RecapModal.tsx`: preview scale, tải PNG, Web Share (fallback tải file), tải badge theo user.
- `GET /api/accounts/badges?ids=...`: API đọc công khai để card lấy badge của người tham gia.
- Nút Recap ở `SummaryView` và modal chi tiết lịch sử (`RoomDetailModal`).
- Dependency mới: `html-to-image`; render dùng `skipFonts` để tránh Google Fonts bị CSP chặn khi xuất ảnh.
- Đã verify trên QA room `QABET01`: modal mở, card đúng 1080×1350, tải PNG không lỗi console; card hiển thị winner, 2 đội, điểm, ranking points.

## 10. P2/P4a đã triển khai

- `apps/server/src/services/leaderboard/placements.ts`: placement theo từng trận/series từ `playerResults` hoặc entries đã khóa; profile stats (winRate, podiumRate, avg/best/worst placement, top3Count, streak, form) và rivals/head-to-head.
- `/api/accounts/:id/stats` trả thêm `profile` và `rivals`; UI `AccountStatsModal` có tab **Tổng quan / Đối đầu**, phân bố hạng, form 10 trận và danh sách đối thủ thường gặp.
- `components/ProfilePlacementStats.tsx`: khối thống kê xếp hạng (tỉ lệ thắng, top 3, hạng TB, chuỗi thắng, phân bố hạng, phong độ) tách thành component dùng chung — hiển thị cả trong modal chi tiết người chơi và tab **Thống kê** của màn Tài khoản (`/api/accounts/me/stats` đã trả sẵn `profile`, không đổi API).
- Badge metric mới: `top3Count`, placement metrics, toàn bộ metric ngoại trang; DTO/admin dropdown nhận metric mới.
- Thêm 2 badge ranking (`TOP3_10`, `AVG_PLACEMENT_2`) và 7 badge ngoại trang vào `badge-catalog.cjs`.
- `cosmeticStats.ts` tổng hợp ownership/gacha/equipped; badge ngoại trang được đánh giá lại sau gacha/grant/equip.
- Test server mới cho placements/head-to-head/badge metric; tổng **201 test pass**.

## 12. Sửa sau verify P1/P2

- Thuật ngữ: toàn bộ nhãn hướng người dùng đổi "mỹ phẩm" → "ngoại trang" (giữ nguyên định danh `cosmetics` trong code, API, DB).
- `apps/web/src/lib/clanRounds.ts` (`clanIdsForRound`): nguồn tộc/hệ duy nhất cho mọi màn hiển thị. Trận đội trưởng pick dùng `teamClanIds` (chỉ các clan đã chọn, bỏ trùng); host pick và trận nhập tay vẫn dùng `clanIds` (3 clan đã quay). Trước đó `RoomDetailModal` đọc thẳng `clanIds` nên hiện toàn bộ pool (23/21/19 clan).
- Recap (`recapModel.ts` + `RecapCard.tsx`): `RecapClanRound` là danh sách clan theo đợt, không gắn đội; bỏ `RecapTeam.clanIds`. Khu Tộc/Hệ render 3 thẻ ngang (một thẻ mỗi đợt), trong mỗi thẻ là danh sách clan dọc, giống màn summary trong phòng.
- Verify QA `localhost:4000`: `CJH8ZM` (captain pick) history 2 clan/đợt và recap 3 thẻ × 2 clan; `9N7TSL` (host pick) vẫn 3 clan/đợt ở cả hai màn; không lỗi console.
- `clanIdsForRound` chuyển sang `packages/shared/src/clans.ts` (web chỉ import) để có test: `apps/server/test/clanRounds.test.cjs` khóa 4 trường hợp captain pick có trùng, captain pick chưa chọn, host pick và bản ghi cũ chỉ có `team1ClanId`/`team2ClanId`.
- Không cần script đổi text badge đã seed: kiểm tra DB QA hiện tại 0/20 definition chứa chữ "mỹ phẩm" (badge ngoại trang chưa từng seed), nên `seed-badge-catalog --apply` sẽ ghi thẳng text mới.

## 13. P3 đã triển khai (2026-11-01)

- `MiniGameRecord` trong shared + `RoomState.minigameHistory`: mỗi phiên minigame kết thúc được ghi bộ đệm gọn (trò, ngữ cảnh, đội thắng, người thắng, điểm/thời gian từng đội trưởng, `autoCompleted`), giữ tối đa 40 phiên gần nhất.
- `finishDraft` và `autoAssignTeamsAndFinish` chép bộ đệm vào `matchSummary.minigames`; `MatchSummarySchema` nhận field `minigames` để không bị Mongoose cắt khi lưu.
- `BetEntry.userId` (schema `BetSchema` + IRoom): `PLACE_BET` gắn `player.userId` vào bản ghi kèo, thống kê/huy hiệu bet sau này quy về tài khoản thay vì tên hiển thị.
- Test mới `apps/server/test/dataCapture.test.cjs`: ghi bản ghi minigame, giới hạn 40 phiên, chép vào matchSummary, và lớp mapping Mongo giữ `minigames` + `bets.userId` (mongoStore/rewardService được stub nên không chạm DB).
- Hệ quả cho P4b: badge minigame và badge bet đã có nguồn dữ liệu; chỉ còn badge Tộc/Hệ dựa trên `clanResults` (đã có sẵn từ trước).
- Trận cũ **không** có hai dữ liệu này vì chưa từng được lưu — không có backfill, badge minigame/bet chỉ tính từ trận sau khi bật.

## 15. P4b đã triển khai (2026-11-01)

- Nguồn dữ liệu riêng cho huy hiệu hoạt động: `RoomRepository.findAllFinishedBadgeActivity` (chỉ select `bets`, `betsLocked`, `captains`, `players.id/userId`, `teams`, `matchSummary.{ranking,winningTeamId,minigames,clanResults}`) + cache 30 phút trong `services/badges/activityStats.ts`. **Không** mở rộng nguồn leaderboard đang dùng chung, nên leaderboard/cheat sheet không đổi chi phí.
- `loadStats(definitions)` chỉ đọc nguồn hoạt động khi thực sự có definition dùng metric hoạt động; cache này vô hiệu cùng nhịp với `invalidateLeaderboardSourceCache()`.
- 7 metric mới: `betCount`, `betWins`, `betWinRate`, `minigamePlays`, `minigameWins`, `clanPickCount`, `clanVariety`. Mẫu (sample) của nhóm này chính là mẫu số của nó (số kèo đã chốt / số phiên / số đợt chọn) nên `minSample` chặn được badge dạng tỉ lệ.
- Kèo tính bằng `calculateBetSettlement` (giữ nguyên ngữ nghĩa handicap nửa chênh MMR, điểm thấp hơn thắng, hòa không tính thắng); kèo của bản ghi cũ không có `userId` không quy cho ai; tộc/hệ chỉ tính cho đội trưởng (host pick không có `teamClanIds` nên không tính).
- 8 định nghĩa mới trong `badge-catalog.cjs`: `BET_FIRST`, `BET_50`, `BET_ACCURACY_60` (minSample 20), `MINIGAME_FIRST`, `MINIGAME_20`, `MINIGAME_WIN_10`, `CLAN_PICK_10`, `CLAN_VARIETY_15`.
- Deploy: chạy `seed-badge-catalog.cjs --apply` (kèm `--backfill` nếu muốn trao ngay) **sau khi** bản có P3 đã chạy một thời gian, vì trận cũ chưa từng lưu minigame/userId nên không tính được.
- Test mới `apps/server/test/activityBadges.test.cjs` (6 case: đếm kèo, kèo hòa, chưa chốt ranking, minigame, tộc/hệ, chặn theo minSample); tổng **215 test pass**.

## 16. Ngoài phạm vi
- Không làm BO3/BO5, bracket giải đấu, voice chat.
- Không upload ảnh recap lên server/lưu vĩnh viễn ở MVP.
- Không thêm giao dịch/trading ngoại trang hoặc token giữa người chơi.
- Không backfill minigame cho trận cũ vì dữ liệu chưa từng được lưu.
