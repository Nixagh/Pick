# Kế hoạch huy hiệu đương kim (LIVE) và cập nhật realtime

- Ngày lập: 2026-10-30
- Nhánh: `feat/live-badges`
- Trạng thái: **Đã triển khai trên nhánh (chưa commit/merge)**
- Phạm vi: thêm chế độ `LIVE` cho huy hiệu, tự đồng bộ người giữ hiện tại; socket invalidation để client cập nhật ngay
- Không thay đổi: huy hiệu thành tích `PERMANENT` vẫn giữ vĩnh viễn

## 1. Hiện trạng

- `BadgeDefinition` chưa có khái niệm "đương kim"; mọi award đều vĩnh viễn.
- Hook sau khi chốt ranking gọi `recalculateAll('ADD_ONLY')`: chỉ thêm người mới đạt, không thu hồi người cũ.
- `SYNC` chỉ chạy khi admin bấm tay trong modal người nhận.
- Vì vậy `MOST_WINS`, `MOST_LOSSES`, `MOST_DRAWS`, `MOST_MATCHES`, `LOWEST_AVG`, `AVG_TOP3` có thể có nhiều người giữ theo thời gian và không phản ánh người đang đứng đầu.
- Client cache Leaderboard 5 phút, Account stats 60 giây; kể cả server cập nhật, client có thể hiển thị chậm.

## 2. Quyết định đã chốt

1. Thêm `tracking: 'PERMANENT' | 'LIVE'` vào definition.
2. `LIVE` là huy hiệu **đương kim**:
   - Chỉ `awardMode = AUTO`, có rule.
   - Mỗi lần dữ liệu thay đổi, đánh giá lại và **thu hồi người không còn đạt**; chỉ giữ người hiện tại.
   - Không cho trao/thu hồi tay.
   - Giữ lịch sử award đã thu hồi để audit; UI chỉ hiển thị người đang giữ.
3. Sáu huy hiệu mặc định chuyển LIVE:
   - `MOST_WINS`, `MOST_LOSSES`, `MOST_DRAWS`, `MOST_MATCHES`, `LOWEST_AVG`, `AVG_TOP3`.
4. Khi admin chuyển một huy hiệu sang LIVE, tự động SYNC ngay.
5. Thêm socket event `DATA_CHANGED` để client xóa cache và refetch Leaderboard/Cheat Sheet/History/Account stats.
6. Các huy hiệu milestone/streak/threshold/TOP1_COUNT vẫn `PERMANENT`.

## 3. Data model

`BadgeDefinition` thêm:

```ts
tracking: 'PERMANENT' | 'LIVE'; // default PERMANENT
```

Quy tắc DTO:

- `LIVE` bắt buộc `awardMode = AUTO`.
- `LIVE` bắt buộc `rule != null`.
- `LIVE` không cho `grantLimit = 0`/âm; giữ quy tắc tie như hiện tại.
- `PERMANENT` giữ nguyên.

`BadgeView` thêm `tracking` để UI hiển thị nhãn "Đương kim".

## 4. Service

- `recalculateDefinition`:
  - Nếu `tracking = LIVE`, luôn dùng chế độ `SYNC` (kể cả caller truyền ADD_ONLY).
  - Bật lại award đã thu hồi nếu người chơi trở lại vị trí hiện tại (`activateAutoAward`), không dùng insert-if-missing.
  - Revoke **tất cả** award không còn trong danh sách hiện tại (kể cả award MANUAL cũ nếu có) để đảm bảo chỉ còn đương kim.
- `recalculateAll`:
  - PERMANENT: giữ mode caller (thường ADD_ONLY).
  - LIVE: luôn SYNC.
- `recalculateLiveBadges()`: chỉ đánh giá các definition LIVE, dùng cho migration/backfill.
- `createDefinition/updateDefinition`:
  - Nếu LIVE, tự chạy SYNC sau khi lưu.
  - Nếu đổi từ LIVE sang PERMANENT, giữ award hiện tại (không tự thu hồi).
- `grant/revoke`: từ chối nếu definition LIVE.
- `listDefinitions` holders count vẫn là số award đang hiệu lực; sau SYNC phản ánh đương kim.
- Modal người nhận dùng `badge.tracking` từ definition để đổi nhãn và ẩn thao tác tay.

## 5. Realtime socket

Thêm event shared:

```ts
DATA_CHANGED: (payload: { scopes: DataScope[] }) => void;
```

Server:

- `services/dataEvents.ts` dùng EventEmitter nội bộ.
- `index.ts` đăng ký listener, phát `io.emit('DATA_CHANGED', { scopes })`.
- Phát sau khi mutation + đánh giá badge hoàn tất:
  - Chốt/mở khóa/sửa ranking → `leaderboard`, `history`.
  - Admin sửa/xóa ranking, nhập offline, xóa trận → `leaderboard`, `history`.
  - Sửa điểm tay, sửa/xóa user, đổi hồ sơ → `leaderboard`, `account`.
  - Badge create/update/delete/grant/revoke/recalculate → `leaderboard`, `account`.
  - Đăng ký tài khoản → `leaderboard`.

Client:

- `QueryCache` thêm `subscribe(listener)`; `invalidate`/`clear` thông báo prefix.
- `useCachedQuery` subscribe: nếu key khớp prefix bị invalidate thì `run(true)`.
- `App` lắng nghe `DATA_CHANGED`:
  - `leaderboard` → invalidate `leaderboard`, `cheatsheet`, `accountStats`.
  - `history` → invalidate `history`.
- `AccountView` subscribe `accountStats` để refetch stats đang mở.
- Admin tab vẫn invalidate cục bộ sau thao tác; socket event bổ sung cho client khác.

## 6. UI Admin

- Form thêm "Cách hiển thị":
  - `PERMANENT`: Thành tích vĩnh viễn.
  - `LIVE`: Đương kim (tự đổi theo dữ liệu).
- Khi chọn LIVE: tự chuyển `awardMode` về AUTO; nếu chọn trao tay/trao hỗn hợp, `tracking` tự về PERMANENT.
- Danh sách admin có nhãn "Đương kim".
- Modal người nhận của LIVE:
  - Tiêu đề "Đương kim hiện tại".
  - Ẩn form trao tay và nút thu hồi.
  - Ghi chú huy hiệu tự cập nhật; nút tính lại chạy SYNC.
- Tooltip/badge collection công khai giữ hiển thị icon/tên như cũ; nhãn "Đương kim" chỉ xuất hiện trong Admin để tránh rối bảng xếp hạng.

## 7. Migration

Script production-safe `apps/server/scripts/migrate-live-badges.cjs`:

- Dry-run mặc định, `--apply` để ghi.
- Set `tracking='LIVE'` cho 6 mã; không ghi đè các field khác.
- Chạy `recalculateLiveBadges()` (SYNC) sau khi set.
- Idempotent; chạy lại không đổi gì.

Seed:

- `seed-badge-definitions.cjs`: 5 huy hiệu legacy có `tracking:'LIVE'`.
- `badge-catalog.cjs`: `AVG_TOP3` có `tracking:'LIVE'`; các huy hiệu còn lại PERMANENT.

## 8. Kiểm thử

- DTO: LIVE + MANUAL bị từ chối; LIVE + AUTO hợp lệ.
- Service: LIVE luôn SYNC, revoke người cũ, giữ người hiện tại; grant/revoke bị chặn.
- Socket dataEvents: listener nhận scopes.
- Migration dry-run/apply idempotent.
- UI: admin tạo/sửa badge LIVE; danh sách có nhãn; modal người nhận ẩn trao tay; leaderboard đổi người giữ sau SYNC.
- Hồi quy: badge PERMANENT vẫn giữ; cache invalidation; build/lint/test.

## 9. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Chuyển LIVE làm mất quyền lợi người từng giữ | Chỉ áp dụng cho 6 danh hiệu đương kim; award cũ vẫn lưu revoked để audit |
| Nhiều revoked award theo thời gian | Chấp nhận để audit; UI gom nhóm đã thu hồi |
| Grant tay xung đột LIVE | Chặn grant/revoke và validate DTO |
| Client chậm cập nhật | Socket `DATA_CHANGED` + cache invalidation; fallback TTL/focus |
| SYNC lỗi khi thiếu dữ liệu | Giữ award hiện tại; lần đánh giá sau thử lại |

## 10. Kết quả triển khai và kiểm chứng (2026-10-30)

Đã triển khai:

- Shared: `BadgeTracking`, nhãn hiển thị, `tracking` trong definition/badge view; `DataScope` + socket event `DATA_CHANGED`.
- Server: field `tracking` trong model; DTO chặn LIVE + trao tay/thiếu rule; repository `activateAutoAward` + `revokeAllAwardsNotIn`; service ép SYNC cho LIVE, tự SYNC khi tạo/sửa sang LIVE, `recalculateLiveBadges`, chặn grant/revoke tay; `dataEvents` bridge sang `io.emit`.
- Phát `DATA_CHANGED` sau chốt/sửa ranking, sửa/xóa user, đổi hồ sơ, đăng ký, xóa trận và mọi thao tác badge.
- Client: `QueryCache.subscribe`, `useCachedQuery`, `AccountView` refetch stats, `App` invalidate cache theo scope; admin form có chọn cách hiển thị, danh sách có nhãn "Đương kim", modal người nhận ẩn trao/thu hồi tay.
- Migration + seed: 5 huy hiệu legacy và `AVG_TOP3` ở catalogue là LIVE; script `migrate-live-badges.cjs` dry-run mặc định.

Kiểm chứng:

- Build thành công cả 3 package; lint 0 error (16 warning cũ); `npm test` 177/177 pass, trong đó 12 test mới cho DTO/seed/service/repository/dataEvents (gồm cả bật lại award khi người cũ trở lại vị trí đương kim).
- Chạy `migrate-live-badges.cjs --apply` trên DB QA: 6/6 definition chuyển LIVE, SYNC thêm 0/thu hồi 0 (dữ liệu đang đúng).
- Thử award giả cho người không giữ `MOST_WINS`: `recalculate(ADD_ONLY)` vẫn ép SYNC, thu hồi đúng award với lý do "Không còn là người giữ đương kim"; đã dọn award thử.
- Thử tạm thu hồi người giữ thật rồi SYNC: award được bật lại (`added=1`, `revokedAt=null`, nguồn AUTO); đã khôi phục metadata award gốc.
- Chạy lại migration `--apply`: 0/6 thay đổi, SYNC 0/0 — idempotent.
- API công khai và leaderboard trả `tracking: LIVE` cho 6 huy hiệu; admin list hiển thị nhãn, modal LIVE chỉ còn "Tính lại đương kim", form đổi trao tay tự chuyển PERMANENT.
- Socket: client thật nhận `DATA_CHANGED {scopes:['leaderboard','account']}`; trang Leaderboard tự gọi lại API (2 request) và trang Account tự refetch stats (2 request) không cần reload.

Lưu ý khi lên production: chạy migration `--apply` sau khi deploy; script chỉ đổi `tracking`, không ghi đè tên/mô tả/rule/giới hạn; huy hiệu PERMANENT giữ nguyên.
