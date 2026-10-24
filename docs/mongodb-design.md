# Tài Liệu Thiết Kế MongoDB - BanPick System

## 1. Tổng Quan

### 1.1 Mục tiêu
- Lưu trữ dữ liệu lâu dài cho hệ thống Ban/Pick
- Lưu lịch sử trận đấu, thông tin người chơi
- Hỗ trợ phân tích thống kê sau này

### 1.2 Thư viện đề xuất: **Mongoose**

**Lý do lựa chọn:**
- ODM (Object Document Mapper) phổ biến nhất cho MongoDB trên Node.js
- Schema định nghĩa rõ ràng với validation
- Middleware (hooks) cho lifecycle management
- Support TypeScript qua `@types/mongoose`
- Integration tốt với Express/Node.js hiện tại
- Community lớn, tài liệu đầy đủ
- Support TypeScript Schema definition

**Các thư viện khác (không chọn):**
- `mongodb` (native driver): Quá low-level, không có schema validation
- `Prisma`: Best cho SQL, MongoDB support còn hạn chế
- `Typegoose`: Less phổ biến, ecosystem nhỏ hơn

---

## 2. Cấu Trúc Schema (Entity Definitions)

### 2.1 Database Entities

```
User
├── _id (ObjectId)
├── username (string) - tên đăng nhập, unique + sparse, null với bản ghi cũ
├── passwordHash (string) - không bao giờ trả ra API
├── role (enum: PLAYER, ADMIN)
├── displayName (string)
├── score (number) - MMR/ELO 0..30
├── avatarUrl (string)
├── manualRanking (embedded) - W/L/D + điểm nhập tay bởi admin
├── createdAt (Date)
└── updatedAt (Date)

Room
├── _id (ObjectId)
├── code (string) - Mã phòng 6 ký tự (unique)
├── hostId (ref: User)
├── status (enum: WAITING, SPINNING, CAPTAIN_PICK, DRAFTING, FINISHED)
├── config (embedded object)
│   ├── maxPlayers (number)
│   ├── numCaptains (number)
│   ├── captainSelectionMethod (enum: HOST_SELECT, RANDOM)
│   ├── draftPattern (number[])
│   ├── turnTimeout (number)
│   ├── firstPickCaptainIndex (number)
│   ├── team1Name (string)
│   ├── team2Name (string)
│   └── teamColors ([string, string])
├── players (embedded array)
│   ├── id (string) - unique ID cho player trong room
│   ├── userId (ref: User, nullable)
│   ├── displayName (string)
│   ├── score (number)
│   ├── avatarUrl (string)
│   ├── isManual (boolean)
│   ├── status (enum: IN_WAITING, IN_SPIN_RESULT, CAPTAIN, PICKED, BENCH)
│   ├── isCaptain (boolean)
│   ├── teamId (string)
│   └── pickedAt (Date)
├── spinResultPlayerIds (string[])
├── selectedCaptainIds (string[])
├── availablePlayerIds (string[])
├── captains (array of CaptainInfo)
│   ├── playerId (ref: User)
│   ├── displayName
│   ├── teamIndex
│   ├── score
│   └── avatarUrl
├── teams (embedded array)
│   ├── id (string)
│   ├── teamIndex
│   ├── name
│   ├── captainId
│   ├── players (array of Player references)
│   └── totalScore
├── draftState (embedded object)
│   ├── currentStepIndex
│   ├── currentCaptainIndex
│   ├── currentTurnCaptainId
│   ├── picksRemainingInStep
│   ├── turnDeadlineMs
│   ├── firstPickCaptainIndex
│   └── history (array)
│       ├── captainId
│       ├── pickedPlayerId
│       ├── pickedPlayerName
│       ├── teamIndex
│       ├── timestamp
│       └── isAutoPick
├── matchSummary (embedded object, nullable)
│   ├── teams
│   ├── teamScores
│   ├── scoreDiff
│   ├── balanceTier
│   ├── finishedAt
│   ├── draftHistory
│   └── durationMs
└── serverTimeMs

DraftHistoryEntry (embedded trong Room.draftState.history)
├── captainId (string)
├── pickedPlayerId (string)
├── pickedPlayerName (string)
├── teamIndex (number)
├── timestamp (Date)
└── isAutoPick (boolean)
```

---

## 3. Cấu Trúc Thư Mục Server

```
apps/server/src/
├── models/                # Mongoose models
│   ├── User.model.ts
│   ├── Room.model.ts
│   ├── Clan.model.ts
│   └── schemas/           # Sub-schema nhúng trong Room
│       ├── Player.schema.ts
│       ├── Captain.schema.ts
│       ├── Team.schema.ts
│       ├── DraftState.schema.ts
│       └── MatchSummary.schema.ts
├── dtos/                  # DTO + zod schema (không hậu tố Dto)
│   ├── room.ts
│   └── validation.ts
├── middleware/             # auth, adminAuth, rateLimit
├── repositories/          # RoomRepository, UserRepository, ClanRepository
├── services/
│   ├── roomService.ts     # facade: xác thực quyền + lưu trữ + điều phối room
│   ├── room/              # logic thuần của phòng: config, players, spin, ranking
│   ├── leaderboard/       # types, accounts, seriesRecords, stats, histories, leaderboard, cheatSheet
│   ├── spinEngineService.ts, spinConfigService.ts, timerManager.ts
│   └── authService.ts, adminService.ts
├── socket/                # socketHandler.ts
├── routes/                # roomRoutes, authRoutes, accountRoutes, leaderboardRoutes, adminRoutes, clanRoutes
├── store/
│   ├── roomStore.ts       # Phòng in-memory (hot state)
│   ├── mongoService.ts    # Kết nối MongoDB
│   └── mongoStore.ts      # Ghi/đọc trận FINISHED
├── utils/                 # password, authCookie, httpError, random, playerName
└── config.ts              # PORT, CORS_ORIGIN, DATABASE_URL, JWT_SECRET, ADMIN_TOKEN
```

---

## 4. Connection Pattern: Dual Storage Strategy

### 4.1 Architecture

```
┌─────────────────────────────────────────────────────────┐
│                     Client (WebSocket)                  │
└──────────────────────────────┬──────────────────────────┘
                               │ Realtime Updates
                               ▼
┌─────────────────────────────────────────────────────────┐
│            In-Memory Room Store (hot state)             │
│  - Current Room State                                   │
│  - Online players / Socket.IO rooms                     │
│  - Draft timer state (auto-pick daemon)                 │
│  - Mất khi restart server                               │
└──────────────────────────────┬──────────────────────────┘
                               │ Chỉ ghi khi trận FINISHED
                               ▼
┌─────────────────────────────────────────────────────────┐
│              MongoDB (Persistent Storage)               │
│  - Historical rooms (FINISHED) + matchSummary.ranking   │
│  - User accounts                                        │
│  - Clans                                                │
│  - Leaderboard / analytics                              │
└─────────────────────────────────────────────────────────┘
```

### 4.2 Implementation Strategy

#### Đã hoàn thành
- [x] Kết nối Mongoose (`store/mongoService.ts`)
- [x] Schema cho User, Room, Clan + các sub-schema nhúng
- [x] DTO và zod validation (`dtos/`)
- [x] Index phục vụ lịch sử trận (`status`, `matchSummary.finishedAt`)
- [x] Bảng xếp hạng suy ra từ `matchSummary.ranking` của các trận đã lưu

#### Cân nhắc sau
- [ ] Archive trận cũ (hiện giữ toàn bộ trong một collection)
- [ ] Read replica cho analytics

---

## 5. Mongoose Setup Code

### 5.1 Package Installation
```bash
npm install mongoose   # đã có trong apps/server/package.json
```

### 5.2 Database Connection (`src/store/mongoService.ts`)
```typescript
import mongoose from 'mongoose';

const MONGO_URI = process.env.DATABASE_URL || 'mongodb://localhost:27017/banpick';

export const connectMongoDB = async (): Promise<void> => {
  try {
    await mongoose.connect(MONGO_URI, {
      maxPoolSize: 10,
      minPoolSize: 2,
      serverSelectionTimeoutMS: 5000,
    });
    console.log('MongoDB connected successfully');
  } catch (error) {
    console.error('MongoDB connection error:', error);
    process.exit(1);
  }
};

export const closeMongoDB = async (): Promise<void> => {
  await mongoose.connection.close();
  console.log('MongoDB connection closed');
};
```

### 5.3 Mongoose Middlewares
```typescript
// Hook cập nhật timestamp trước khi ghi
RoomSchema.pre('save', async function () {
  this.serverTimeMs = Date.now();
  this.updatedAt = new Date();
});
```

---

## 6. API Endpoints (REST + WebSocket)

### 6.1 REST Endpoints (for Admin/Analytics)
```
# Phòng đấu (mounted ở /api/rooms)
GET    /api/rooms                     # Danh sách phòng đang hoạt động
POST   /api/rooms                     # Tạo phòng mới
GET    /api/rooms/:code               # Lấy thông tin phòng
GET    /api/rooms/history             # Lịch sử trận đã kết thúc
GET    /api/rooms/history/:roomId     # Chi tiết một trận đã lưu
PATCH  /api/rooms/history/:roomId/result  # Sửa kết quả trận
DELETE /api/rooms/history/:roomId     # Xóa trận khỏi lịch sử

# Tài khoản & xếp hạng
GET    /api/leaderboard               # Bảng xếp hạng theo tài khoản
GET    /api/leaderboard/cheatsheet    # Dữ liệu lưới cheat sheet
GET    /api/accounts/me/stats         # Thống kê của tài khoản đang đăng nhập
GET    /api/accounts/:id/stats        # Thống kê của một tài khoản

# Quản trị (cần ADMIN_TOKEN)
GET    /api/admin/users               # Danh sách tài khoản (phân trang)
PATCH  /api/admin/users/:id           # Sửa điểm / hồ sơ tài khoản
PUT    /api/admin/users/:id/manual-ranking  # Nhập W/L/D + điểm thủ công
PUT    /api/admin/rooms/:code/ranking/:round    # Sửa xếp hạng trận đã lưu
GET    /api/admin/spin-config         # Cấu hình vòng quay
```

### 6.2 WebSocket Events (Realtime - unchanged)
```
Client → Server:
  JOIN_ROOM, START_SPIN, ASSIGN_CAPTAINS, MAKE_PICK, etc.

Server → Client:
  ROOM_STATE_UPDATE, SPIN_RESULT, TURN_CHANGED, DRAFT_COMPLETE
```

---

## 7. Mô Hình Persistence Hiện Tại

Không có bước "switch sang MongoDB primary": hệ thống giữ hai tầng ngay từ đầu và tầng in-memory là chủ đích.

| Tầng | Nơi chứa | Dữ liệu | Tuổi thọ |
|------|----------|---------|----------|
| Hot state | `store/roomStore.ts` (RAM) | Phòng đang chờ/quay/draft, timer, kết nối socket | Mất khi restart |
| Persistent | MongoDB qua `store/mongoStore.ts` | Snapshot phòng khi trận chuyển sang `FINISHED` | Lâu dài |

Vì vậy thứ cần đảm bảo không phải migration mà là chất lượng bản ghi: xếp hạng nằm trong `matchSummary.ranking` (3 vòng đã khóa, mỗi entry mang `userId`), và lịch sử có thể sửa qua `/api/rooms/history/:roomId/result` 

---

## 8. Performance Optimization

### 8.1 MongoDB Indexes
```typescript
// apps/server/src/models/Room.model.ts
RoomSchema.index({ status: 1 });
RoomSchema.index({ 'hostId': 1 });
RoomSchema.index({ 'matchSummary.finishedAt': -1 });
// Phục vụ danh sách/tìm kiếm lịch sử: lọc status rồi sắp theo thời điểm kết thúc
RoomSchema.index({ status: 1, 'matchSummary.finishedAt': -1, createdAt: -1 });

// apps/server/src/models/User.model.ts
// `username` unique + sparse (tài khoản khách không có username không bị xung đột)
```

### 8.2 Query Optimization
```typescript
// Use projection to limit fields
const room = await RoomModel.findOne({ code })
  .select('-__v -players.avatarUrl') // Exclude large fields
  .lean(); // Return plain objects, faster

// Use population only when needed
const room = await RoomModel.findById(id)
  .populate('hostId', 'displayName score') // Select specific fields
  .exec();
```

---

## 9. Testing Strategy

### 9.1 Unit Tests
- Schema validation
- Model methods
- DTO validation

### 9.2 Integration Tests
- MongoDB connection
- Room CRUD operations
- Ghi/nọc snapshot trận `FINISHED` và `matchSummary.ranking`

### 9.3 Test Tools
- `node --test` (test runner mặc định của Node) chạy trên `apps/server/dist` đã biên dịch
- Test fixtures dựng phòng/xếp hạng in-memory, không chạm DB thật: `apps/server/test/*.test.cjs`
- CI: `.github/workflows/ci.yml` gọi `npm test` (build shared + server trước khi test)

---

## 10. Việc còn lại

Phần lớn mục tiêu của tài liệu này đã hoàn thành (models, repositories, DTO, chỉ mục, CI). Các hướng đi tiếp theo được theo dõi ở [PLANNING_NEW_FEATURES.md](../PLANNING_NEW_FEATURES.md) và hiện trạng codebase trong [PROJECT_REVIEW.md](../PROJECT_REVIEW.md).

---

## Tài liệu tham khảo

- [Mongoose Documentation](https://mongoosejs.com/docs/)
- [MongoDB Atlas](https://www.mongodb.com/atlas/database)
- [Mongoose TypeScript Support](https://mongoosejs.com/docs/typescript/schemas.html)