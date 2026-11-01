# Tài liệu chuyên đề - BanPick System

```
docs/
├── README.md                       # Danh mục tài liệu
├── MONGODB_SETUP.md                # Cài đặt MongoDB, biến môi trường, troubleshooting
├── mongodb-design.md               # Thiết kế collection & schema
├── dto-design.md                   # DTO và validation (zod)
├── New spin method.md              # Đặc tả method spin mới
├── SPIN_METHOD_V2_INTEGRATION.md   # Tích hợp spin method v2
├── admin-managed-badges-plan.md    # Kế hoạch quản lý huy hiệu bởi admin
├── list-screen-cache-plan.md       # Kế hoạch cache cho các màn hình danh sách
├── live-badges-plan.md             # Kế hoạch huy hiệu đương kim và cập nhật realtime
├── room-tier-player-details-plan.md # Tier toàn cục và modal chi tiết người chơi trong phòng
├── clan-draft-minigame-plan.md      # Chọn tộc hệ ở Summary và minigame giành quyền pick
├── minigame-catalogue-live-progress-plan.md # Catalogue 5 minigame, 2 làn tiến độ trực tiếp
├── cosmetics-gacha-plan.md          # Ngoại trang hồ sơ, gacha và token thưởng
└── Feedback.md                     # Ghi chú phản hồi
```

Kiến trúc tổng quan, luồng nghiệp vụ và hiện trạng codebase: xem [PROJECT_REVIEW.md](../PROJECT_REVIEW.md). Hướng dẫn cài đặt nhanh: [README.md](../README.md).

## Feature Plans

- [Quản lý huy hiệu bởi Admin](admin-managed-badges-plan.md) — danh mục huy hiệu, trao tự động/thủ công, giới hạn số lượng, icon glyph/emoji/ảnh.
- [Huy hiệu đương kim và cập nhật realtime](live-badges-plan.md) — `tracking` PERMANENT/LIVE, tự đồng bộ người giữ hiện tại, socket `DATA_CHANGED` xóa cache client.
- [Tier toàn cục và chi tiết người chơi trong phòng](room-tier-player-details-plan.md) — Tier server tính trên toàn bộ người dùng; chọn/bỏ chọn không đổi; modal hồ sơ người chơi trong phòng và lịch sử.
- [Chọn tộc hệ ở Summary và minigame](clan-draft-minigame-plan.md) — thay ClanRerollView bằng đội trưởng chọn clan; minigame server-authoritative và kiến trúc giảm trễ socket.
- [Catalogue minigame và tiến độ trực tiếp](minigame-catalogue-live-progress-plan.md) — 5 trò (phản xạ, toán, đua gõ, kéo co, giữ thả), metadata thời lượng/độ khó, server bốc trò theo chế độ, 2 làn tiến độ đồng bộ ~5 Hz.
- [Ngoại trang hồ sơ, gacha và token](cosmetics-gacha-plan.md) — khung avatar, vật phẩm sau tên, nameplate/màu/font; gacha server-authoritative; token từ tham gia, thắng trận và bet đúng.

## Current Types & Services

- Kiểu dùng chung: `packages/shared/src/types.ts`, `packages/shared/src/events.ts`
- Models: `apps/server/src/models/`
- DTO + zod schema: `apps/server/src/dtos/`
- Phòng in-memory + persistence: `apps/server/src/store/roomStore.ts`, `apps/server/src/store/mongoStore.ts`
- Nghiệp vụ draft: `apps/server/src/services/roomService.ts` (facade) + `apps/server/src/services/room/` (config, players, spin, ranking)
- Xếp hạng & leaderboard: `apps/server/src/services/leaderboard/`

## External Resources

- [Mongoose Documentation](https://mongoosejs.com/docs/)
- [Zod Documentation](https://zod.dev/)
- [MongoDB Atlas](https://www.mongodb.com/atlas/database)
- [Socket.IO](https://socket.io/docs/v4/)
