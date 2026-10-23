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

Tạo file `.env` trong thư mục `apps/server`:

```env
PORT=4000
CORS_ORIGIN=http://localhost:5000
REDIS_URL=redis://localhost:6379
DATABASE_URL=mongodb://localhost:27017/banpick
MONGO_POOL_SIZE=10
MONGO_TIMEOUT=5000
```

**Lưu ý:** Nếu dùng MongoDB Atlas, thay `DATABASE_URL` bằng connection string từ Atlas.

## 3. Cài đặt Redis (Optional - cho caching)

### Cách 1: Cài Redis locally
- Windows: Download từ https://github.com/microsoftarchive/redis/releases
- macOS: `brew install redis`
- Linux: `sudo apt install redis-server`

### Cách 2: Dùng Docker
```bash
docker run -d -p 6379:6379 --name redis redis
```

## 4. Chạy Server với MongoDB

```bash
cd apps/server
npm run dev
```

Server sẽ tự động kết nối MongoDB khi start.

## 5. Verify Connection

Khi server start thành công, bạn sẽ thấy:
```
MongoDB connected successfully
Server running on port 4000
```

## 6. Các Model đã tạo

### User Model
```typescript
{
  externalId?: string,
  displayName: string,
  score: number,
  avatarUrl?: string,
  createdAt: Date,
  updatedAt: Date
}
```

### Room Model
```typescript
{
  code: string,
  hostId: ObjectId,
  hostDisplayName: string,
  status: 'WAITING' | 'SPINNING' | 'CAPTAIN_PICK' | 'DRAFTING' | 'FINISHED',
  config: RoomConfig,
  players: Player[],
  spinResultPlayerIds: string[],
  captains: Captain[],
  teams: Team[],
  draftState?: DraftState,
  matchSummary?: MatchSummary,
  serverTimeMs: number
}
```

## 7. API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/rooms` | Tạo phòng mới |
| GET | `/api/rooms` | Danh sách phòng đang hoạt động |
| GET | `/api/rooms/:code` | Lấy thông tin phòng |

## 8. Troubleshooting

### MongoDB connection refused
- Đảm bảo MongoDB service đang chạy
- Kiểm tra `DATABASE_URL` trong `.env`
- Với MongoDB Atlas: kiểm tra IP whitelist

### Redis connection failed
- Redis là optional - server vẫn chạy được nếu không có Redis
- Có thể để trống `REDIS_URL`

### Port already in use
- Thay đổi `PORT` trong `.env`