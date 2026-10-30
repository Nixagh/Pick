# Kế hoạch cache cho các màn hình danh sách

- Ngày lập: 2026-10-30
- Nhánh: `feat/list-screen-cache`
- Trạng thái: **Đã triển khai Phase 1 + 2**
- Phạm vi: Leaderboard, Cheat Sheet, Lịch sử, Account stats, Admin users/history/badges
- Mục tiêu: giảm request lặp khi đổi sort/trang/quay lại màn, giữ dữ liệu cũ trong lúc làm mới, vẫn đảm bảo dữ liệu tươi sau khi có trận/ranking/huy hiệu thay đổi

## 1. Quyết định đã chốt

1. Dùng **cache tự viết**, không thêm React Query/SWR.
2. Làm **cả client cache và server cache**.
3. Server cache cho dữ liệu nền Leaderboard/Cheat Sheet: **TTL an toàn 6 giờ + invalidate chủ động**; trên thực tế có thể cache nhiều ngày nếu không có thay đổi.
4. Client cache:
   - Leaderboard/Cheat Sheet: **5 phút**, stale-while-revalidate, revalidate khi tab được focus lại.
   - Account stats: 60 giây.
   - History list: 30 giây; history detail: 60 giây.
   - Admin users/history/badges: 20 giây.
5. Không dùng localStorage cho leaderboard/cheat sheet.
6. HTTP ETag/Cache-Control để **Phase 3**, chưa làm trong đợt này.
7. Tùy chọn socket `LIST_DATA_CHANGED` toàn cục để xóa cache client ngay: để Phase 2, không bắt buộc.

## 2. Hiện trạng

| Màn hình | Endpoint | Vấn đề |
|---|---|---|
| Leaderboard | `/api/leaderboard` | Mỗi lần đổi sort fetch lại full; server quét toàn bộ phòng + accounts + badges |
| Cheat Sheet | `/api/leaderboard/cheatsheet` | Cùng dữ liệu nặng; refetch khi đổi limit/ngày/làm mới |
| Lịch sử | `/api/rooms/history`, `/:id` | Lặp request khi đổi trang/mở lại chi tiết |
| Account stats | `/api/accounts/me/stats`, `/:id/stats` | Fetch mỗi lần mở trang/modal; quét toàn bộ lịch sử |
| Admin users | `/api/admin/users` | Lặp khi đổi trang/search |
| Admin history | `/api/rooms/history` | Lặp khi đổi trang |
| Admin badges | `/api/admin/badges` | Lặp khi đổi trang/quay lại |
| Clans | `/api/clans` | Đã có cache module + invalidate |
| BGM | `/api/admin/bgm` | Đã có cache localStorage cho client |

Chưa có cache dùng chung cho các màn trên.

## 3. Kiến trúc

### 3.1 Client cache

Core framework-agnostic đặt tại `packages/shared/src/queryCache.ts`:

- `QueryCache`:
  - `get(key)`, `set(key, data)`
  - `isFresh(key, ttlMs)`
  - `fetch(key, fetcher)` — gộp request đang bay theo key, ghi cache khi xong
  - `invalidate(prefix)`, `clear()`
  - LRU tối đa 50 key
- Singleton `queryCache`, helper `invalidateQueryCache(prefix)`, `clearQueryCache()`.
- Không lưu localStorage; cache mất khi reload.

Hook web `apps/web/src/hooks/useCachedQuery.ts`:

- Nhận `key`, `fetcher`, `ttlMs`, `enabled`, `revalidateOnFocus`, `focusMinAgeMs`.
- Có cache: hiển thị ngay; nếu quá TTL thì fetch nền; nếu còn tươi thì không gọi mạng.
- Không có cache: loading toàn màn.
- `refresh(force)` cho nút Làm mới.
- Lắng nghe `focus`/`visibilitychange`: nếu dữ liệu cũ hơn `focusMinAgeMs` thì fetch nền.
- Key đổi (sort/trang/filter) đọc cache của key mới; không hiển thị dữ liệu của key cũ.

Query key và TTL tập trung tại `apps/web/src/lib/queryKeys.ts`:

```ts
leaderboard:${window}:${limit}:${sort}:${order}
cheatsheet:${window}:${limit}:${from}:${to}
history:${page}
historyDetail:${roomCode}
accountStats:${userId|me}:${window}
adminUsers:${page}:${search}
adminHistory:${page}
adminBadges:${page}
```

`invalidateLeaderboardQueries()` xóa `leaderboard`, `cheatsheet`, `accountStats`.
`invalidateHistoryQueries()` xóa prefix `history` (bao gồm cả detail).
`invalidateBadgeQueries()` xóa `adminBadges` + leaderboard/cheatsheet/account stats.
`invalidateAdminUsersQueries()` xóa `adminUsers` + leaderboard/account stats.

### 3.2 Server cache

`apps/server/src/services/leaderboard/sourceCache.ts`:

- Snapshot `{ rooms, users, version }`, TTL an toàn **6 giờ**.
- Dùng chung cho leaderboard, cheat sheet, account stats.
- Gộp request đồng thời; generation counter chống race khi invalidate giữa lúc query.
- Hàm `invalidateLeaderboardSourceCache()` xóa cache + tăng generation.
- TTL 6h chỉ là lưới an toàn; mọi mutation phải gọi invalidate.

Không cache danh sách admin/history ở server (query nhẹ, cần tươi). Badge definitions/awards vẫn query riêng theo request (index nhỏ, dữ liệu ít).

### 3.3 Điểm invalidate server

Gọi `invalidateLeaderboardSourceCache()` sau:

- `RoomService.persistRanking` (chốt/mở khóa/sửa ranking).
- Admin sửa ranking lịch sử.
- Admin nhập trận offline.
- Admin sửa/xóa điểm thủ công.
- Admin sửa/xóa người dùng, đổi điểm/MMR.
- Xóa trận lịch sử.
- Cập nhật hồ sơ người chơi (tên/avatar).
- Đăng ký tài khoản mới (an toàn, không tốn kém).

Badge CRUD/grant/revoke không cần xóa snapshot rooms/users, nhưng client vẫn phải invalidate cache hiển thị badge.

## 4. Áp dụng theo màn hình

### Leaderboard

- Dùng `useCachedQuery` key theo sort.
- Đổi sort: nếu đã có cache thì hiện ngay, nền cập nhật; nếu chưa có thì loading.
- Revalidate khi focus nếu dữ liệu cũ hơn 60 giây.
- Nút Làm mới gọi `refresh(true)`.
- Hiển thị bảng cũ trong lúc refreshing, chỉ xoay nhỏ ở nút Làm mới; không thay toàn bộ bảng bằng spinner.

### Cheat Sheet

- Dùng `useCachedQuery` key theo limit/from/to; TTL 5 phút.
- `refreshKey` từ LeaderboardView gọi `refresh(true)`.
- Giữ dữ liệu cũ khi đang làm mới; lỗi refresh không xóa dữ liệu.

### History

- List dùng `useCachedQuery` theo page, TTL 30 giây.
- Detail dùng core cache `history:CODE`, TTL 60 giây; mở lại hiện ngay.
- Sau admin xóa/sửa trận, invalidate prefix `history`.

### Account stats

- Cache trong `authApi.ts` cho `fetchMyStats` và `fetchAccountStats`.
- TTL 60 giây; retry/modal có thể force.
- Invalidate khi đổi hồ sơ, điểm, badge, ranking; clear khi logout/login.

### Admin users/history/badges

- Cache client 20 giây theo page/search; hiển thị cache trước, fetch nền nếu quá TTL.
- Sau CRUD/grant/revoke/recalculate/xóa: invalidate đúng prefix + refresh trang hiện tại.
- Nút Làm mới force.

### Auth và an toàn dữ liệu

- `clearQueryCache()` khi logout/login hoặc user id đổi.
- Xóa cache admin khi đổi admin token.
- Key account stats luôn chứa userId.

## 5. UI/UX

- Dữ liệu cache hiển thị ngay; trạng thái `refreshing` chỉ là chỉ báo nhỏ.
- Lỗi khi refresh nhưng đã có dữ liệu: giữ dữ liệu + toast lỗi.
- Không thay đổi layout, sort, pagination hiện có.
- Nút Làm mới luôn bỏ qua cache.

## 6. Lộ trình

1. **Phase 1:** shared QueryCache + hook; áp dụng Leaderboard, Cheat Sheet, History, Account stats.
2. **Phase 2:** server source cache 6h + toàn bộ điểm invalidate; admin users/history/badges dùng cache client.
3. **Phase 3 (sau):** socket invalidation toàn cục, ETag/Cache-Control, prefetch trang kề.

## 7. Kiểm thử

- Unit `queryCache`: get/set, TTL, gộp request, invalidate prefix, clear, LRU.
- Unit `sourceCache`: gộp request, cache hit, invalidate, generation.
- API: leaderboard/cheatsheet/account stats dùng chung snapshot; response không đổi shape.
- UI: đổi sort/trang/quay lại không phát sinh request khi cache còn tươi; Làm mới force; dữ liệu cũ hiển thị trong lúc refresh; invalidate sau admin CRUD.
- Hồi quy: badge, sort, pagination, history detail, account stats.
- Build/lint/test.

## 8. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Server stale 6h nếu quên invalidate | Rà toàn bộ mutation + test invalidate; TTL 6h là lưới an toàn |
| Client stale khi tab mở lâu | TTL 5 phút + revalidate on focus + nút Làm mới |
| Rò dữ liệu giữa tài khoản | Clear cache khi auth đổi; key chứa userId |
| Cache phình | LRU 50 key |
| Multi-instance | Cache theo process; TTL 6h có thể lệch giữa instance, chấp nhận ở quy mô hiện tại |
| Lỗi mạng khi refresh | Giữ dữ liệu cũ + báo lỗi |

## 9. Hiện trạng triển khai

Đã triển khai trên nhánh `feat/list-screen-cache`:

- Shared:
  - `packages/shared/src/queryCache.ts`: `QueryCache` (get/set, TTL, gộp request, invalidate prefix, clear, LRU 50, chống request cũ ghi đè cache).
- Web:
  - `apps/web/src/hooks/useCachedQuery.ts`: cache-first + stale-while-revalidate + revalidate khi focus/visibility.
  - `apps/web/src/lib/queryKeys.ts`: key/TTL và các helper invalidate.
  - Leaderboard: key theo sort; đổi sort dùng cache, Làm mới force, revalidate khi focus.
  - Cheat Sheet: key theo limit/ngày; `refreshKey` force; giữ dữ liệu khi refresh lỗi.
  - History: list theo page; detail cache 60s; mở lại chi tiết không gọi API.
  - Account stats: cache trong `authApi` (60s), retry modal force; clear cache khi login/logout/đổi hồ sơ.
  - Admin users/history/badges: cache theo page/search 20s; invalidate sau CRUD/xóa/tính lại/trao thu hồi.
- Server:
  - `apps/server/src/services/leaderboard/sourceCache.ts`: snapshot rooms + users, TTL 6h, gộp request, invalidation generation guard.
  - Leaderboard, Cheat Sheet và Account stats dùng chung snapshot.
  - Invalidate sau: chốt/mở khóa/sửa ranking, nhập trận offline, sửa/xóa điểm tay, sửa/xóa user, xóa trận, đổi hồ sơ, đăng ký tài khoản.
- Giới hạn hiện tại:
  - Snapshot server chỉ gồm rooms/users; badge definitions/awards vẫn query riêng mỗi request.
  - Chưa có socket invalidation toàn cục; client dựa vào TTL/focus và invalidate cùng tab admin.
  - HTTP ETag/Cache-Control và prefetch vẫn để Phase 3.

Kiểm chứng:

- Build shared/server/web OK; 165 test pass; lint 0 error.
- Test cache: `apps/server/test/queryCache.test.cjs`, `apps/server/test/sourceCache.test.cjs`.
- UI: đổi sort mặc định → desc phát sinh request mới, quay lại mặc định dùng cache không phát sinh request; chuyển Cheat Sheet qua lại không gọi lại API; mở lại chi tiết lịch sử và modal Account stats không phát sinh request. Admin lists dùng cùng cache core, đã có unit test cho TTL/dedupe/invalidate; chưa thao tác lại toàn bộ tab admin trong browser.
