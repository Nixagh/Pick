# Hướng Dẫn Thiết Lập MongoDB - BanPick System

## 1. Cài đặt MongoDB

### Cách 1: Cài MongoDB Community locally
- Download tại: https://www.mongodb.com/try/download/community
- Cài đặt và khởi động service

### Cách 2: Dùng MongoDB Atlas (Cloud - Free)
1. Truy cập https://www.mongodb.com/atlas/database
2. Đăng ký tài khoản miễn phí
3. Tạo cluster mới (Free M0)
4. Whitespace IP address (0.0.0.0/0)
5. Tạo user và password
6. Copy connection string

## 2. Cấu hình Environment

Tạo file `.env` ở thư mục gốc dự án (`config.ts` gọi `dotenv.config()` nên cả `npm run dev`, `npm start` và PM2 đều đọc file này):

```env
PORT=4000
CORS_ORIGIN=http://localhost:5000
DATABASE_URL=mongodb://localhost:27017/banpick
JWT_SECRET=<chuỗi ngẫu nhiên, bắt buộc khi NODE_ENV=production>
ADMIN_TOKEN=<token cho các API quản trị>
```

**Lưu ý:** Nếu dùng MongoDB Atlas, thay `DATABASE_URL` bằng connection string từ Atlas.

## 3. Chạy Server với MongoDB

```bash
npm run dev:server
```

Server sẽ tự động kết nối MongoDB khi start; các phòng vẫn chạy in-memory và chỉ ghi xuống MongoDB khi trận chuyển sang `FINISHED`.

## 4. Verify Connection

Khi server start thành công, bạn sẽ thấy:
```
MongoDB connected successfully
Server running on port 4000
```

## 5. Các Model đã tạo

Schema đầy đủ nằm trong `apps/server/src/models/`; dưới đây là các collection đang dùng:

| Model | File | Vai trò |
|-------|------|---------|
| `User` | `User.model.ts` | Tài khoản đăng nhập (`username`, `passwordHash`, `role`, `displayName`, `score`, `avatarUrl`, `manualRanking`) |
| `Room` | `Room.model.ts` | Bản snapshot trận đã kết thúc (`status`, `config`, `players`, `captains`, `teams`, `draftState`, `matchSummary`) |
| `Clan` | `Clan.model.ts` | Danh tộc/tộc cho draft |

Xếp hạng của một trận lưu trong `matchSummary.ranking`; mỗi entry mang `userId` để bảng xếp hạng khớp đúng tài khoản sau khi người chơi đổi tên.

## 6. API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/rooms` | Tạo phòng mới |
| GET | `/api/rooms` | Danh sách phòng đang hoạt động |
| GET | `/api/rooms/:code` | Lấy thông tin phòng |
| GET | `/api/rooms/history` | Lịch sử trận đã kết thúc |
| GET | `/api/leaderboard` | Bảng xếp hạng theo tài khoản |
| GET | `/api/leaderboard/cheatsheet` | Dữ liệu lưới cheat sheet |
| GET | `/api/accounts/:id/stats` | Thống kê xếp hạng của một tài khoản |
| POST | `/api/auth/*` | Đăng ký / đăng nhập / hồ sơ |
| * | `/api/admin/*` | Quản trị (cần `ADMIN_TOKEN`) |

## 7. Troubleshooting

### MongoDB connection refused
- Đảm bảo MongoDB service đang chạy
- Kiểm tra `DATABASE_URL` trong `.env`
- Với MongoDB Atlas: kiểm tra IP whitelist

### Port already in use
- Thay đổi `PORT` trong `.env`
