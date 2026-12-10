# Kèo chỉ áp cho người bet + Admin sửa đội thắng kèo

Ngày: 2026-12-11 · Nhánh: `fix/bet-series-rank-and-admin-override`

## 1. Vấn đề

Phòng `8PDRXT` (09/12): đội thắng series là **Team Xanh Lá** (`teamResults` 23 điểm,
`winningTeamId: team_3`), nhưng Bảng chia tiền tham khảo lại xếp **Team Vàng** hạng 1 với 0%.

Nguyên nhân: `buildPayloadFromRoom` lấy hạng từ **hạng kèo** trong `betSettlement`
(`betPoints = totalPoints + chấp`, chấp = `0.5 × (totalScore cao nhất − totalScore đội)`),
nên phần `% theo hạng` của thành viên bị điều khiển bởi điểm chấp.

Theo ý kiến đã chốt, điểm chấp chỉ có ý nghĩa với **người đặt kèo** (khán giả bet),
còn **người trong đội** nộp theo hạng chung cuộc của trận.

## 2. Quyết định đã chốt

| Câu hỏi | Quyết định |
| --- | --- |
| `% theo hạng` xếp theo đâu | **Hạng chung cuộc của trận** = `teamResults` xếp theo `totalPoints` tăng dần, đồng điểm thì cùng hạng (đúng luật `rankTeams`). |
| Điểm chấp còn dùng ở đâu | Chỉ để kết luận **thắng/thua/hòa kèo** cho người bet, hiển thị ở cột KÈO. Không đổi hạng chia % nữa. |
| Admin sửa đội thắng kèo | **Tích chọn tập đội thắng kèo, lưu vào trận** (`matchSummary.ranking.betOverride`). |
| Đặt ở đâu | Tab Admin → lịch sử trận → modal "Xếp hạng trận đã lưu". |
| Hệ quả khi sửa | **Tính lại cả huy hiệu lẫn token**: huy hiệu chạy `SYNC` (thu bản AUTO không còn đạt), token thắng kèo thu người bị loại và cấp người mới vào. |

## 3. Mô hình dữ liệu mới

`matchSummary.ranking` là `Mixed` trong Mongo nên không cần migration:

```ts
interface BetOutcomeOverride {
  /** Đội được tuyên bố thắng kèo. Mảng rỗng = không đội nào thắng kèo. */
  winningTeamIds: string[];
  note?: string;
  updatedBy: string;
  updatedAt: number;
}
interface SeriesRanking { ...; betOverride?: BetOutcomeOverride | null; }
```

`BetSettlementLine` thêm ba field hạng trận, giữ nguyên field hạng kèo:

```ts
seriesRank: number;     // hạng chung cuộc theo totalPoints
seriesRankFrom: number; // dải hạng của nhóm đồng điểm, cho MERGE_SPLIT
seriesRankTo: number;
```

`BetSettlement` thêm `override: BetOutcomeOverride | null` và `overridden: boolean`.

## 4. Các mốc triển khai

### M1 — Engine tách hạng trận khỏi hạng kèo (`packages/shared/src/betSettlement.ts`)

- Tính `seriesRank/seriesRankFrom/seriesRankTo` bằng competition rank trên `totalPoints`
  của `teamResults`, giống hệt `rankTeams` trong `services/room/ranking.ts` để bảng tính
  và màn Summary không bao giờ lệch nhau.
- `rank/rankFrom/rankTo` vẫn là hạng kèo theo `betPoints`, chỉ còn nuôi `betOutcome`.
- `describeBetRules` nói rõ "hạng thắng kèo" là hạng kèo, không phải hạng trận.
- Test: trận có chấp làm đảo thứ tự ⇒ `seriesRank` của đội thắng trận là 1 trong khi
  `rank` kèo là 2 (đúng case của `8PDRXT`).

### M2 — Bảng chia tiền dùng hạng trận

- `buildPayloadFromRoom`: `rank/rankFrom/rankTo` ← `seriesRank*`, `betOutcome` ← settlement,
  `tiePolicy` truyền `'MERGE_SPLIT'` vì dải hạng giờ đến từ đồng điểm thật của trận.
- Cột "Hạng" đổi nhãn "Hạng trận"; dòng chú thích kèo nói rõ chấp chỉ áp dụng cho người bet.
- Sheet đã lưu không migrate: payload tự nạp lại theo trận khi mở, người dùng muốn giữ số cũ
  thì chỉnh tay như trước.

### M3 — Override trong engine

- `calculateBetSettlement` nhận `betOverride`: sau khi kết luận kèo theo luật, ghi đè
  `betOutcome` = `WIN` cho đội được chọn, `LOSS` cho phần còn lại (xóa `DRAW`),
  tính lại `winningTeamIds`/`drawnTeamIds`, bật `overridden`.
- `settlementFromSeries` đọc `series.ranking.betOverride` ⇒ mọi nơi dùng kèo
  (BetPanel, BetDetailList, RoomDetailModal, lịch sử, huy hiệu, token, bảng chia tiền)
  tự theo mà không phải sửa từng chỗ.
- Override không xóa snapshot luật: `rulesSource` giữ nguyên để lịch sử vẫn giải thích được
  kết quả gốc, `overridden` là cờ riêng.

### M4 — Server: route + cấp lại thưởng

- `PUT /api/admin/history/:id/bet-override` body `{ winningTeamIds?: string[], note?: string }`;
  `winningTeamIds` vắng mặt ⇒ xóa override.
- `adminService.setHistoricalBetOverride`: kiểm tra trận `FINISHED` + đã chốt ranking,
  teamId lạ thì trả 400, ghi `ranking.betOverride`, `saveFinishedRoom`, rồi:
  1. `cosmeticRewardService.reconcileBetWinRewards(room)` — đối chiếu đúng/sai theo sổ token.
  2. `invalidateLeaderboardSourceCache()` — hàm này đã xóa luôn cache hoạt động huy hiệu.
  3. `badgeService.recalculateAll('SYNC', actor)` — chỉ thu huy hiệu `source: 'AUTO'`.
  4. `emitDataChanged(['leaderboard','history','account','cosmetics'])`.
- `reconcileBetWinRewards`: đội thắng kèo theo settlement mới ⇒ cấp thiếu bằng `grant()`
  (dedupeKey `REWARD_BET_WIN:${code}:${userId}`); cấp thừa ⇒ `addTokens(-amount)` theo đúng số
  đã cộng, ghi dòng `ADMIN_ADJUST` âm để giữ dấu vết, và `$unset` dedupeKey của dòng cũ để admin
  sửa qua sửa lại vẫn cấp được. Trận `OFF*` bỏ qua như luồng thưởng hiện tại.

### M5 — UI Admin

- `AdminRankingEditorModal`: khối "Kèo theo trận" — danh sách đội kèm số kèo đã đặt, tick chọn
  đội thắng kèo, ô ghi chú, nút "Lưu kèo" và "Bỏ sửa". Chỉ hiện khi trận đã chốt ranking.
- `RoomDetailModal` + `BetDetailList`: chip "admin đã sửa kèo" và ghi chú trong dòng mô tả luật.

### M6 — Kiểm chứng

- Unit test engine: hạng trận độc lập với hạng kèo, override, override kết hợp từng tie policy.
- Test service qua harness `apps/server/test/betOverride.test.cjs` theo kiểu
  `adminHistoryRewards.test.cjs`: sửa kèo ⇒ token người cũ bị thu, người mới được cấp,
  gọi lại hai lần không thu/cấp trùng.
- Harness Playwright trên phòng QA để chụp ảnh modal admin và bảng chia tiền sau khi đổi luật.
- `npm test` + `npm run lint` sạch; cập nhật mục luật kèo trong `docs/payment-sheet-refinement-plan.md`.

## 5. Rủi ro đã biết

- Trận cũ đã cấp token theo kèo cũ: chỉ bị thu hồi khi admin mở override cho đúng trận đó,
  không có backfill hàng loạt.
- `recalculateAll('SYNC')` quét toàn bộ huy hiệu AUTO; nếu nguồn thống kê nào đó đang lỗi thì
  có thể thu nhầm. Dùng `ADD_ONLY` thì an toàn hơn nhưng sẽ không thu huy hiệu kèo đã cấp nhầm.
- `% theo hạng` và kết luận kèo lệch nhau là chủ ý; UI phải ghi rõ kẻo người đọc tưởng số liệu sai.
