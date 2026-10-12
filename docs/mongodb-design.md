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
├── externalId (string) - userId từ auth system
├── displayName (string)
├── score (number) - MMR/ELO
├── avatarUrl (string)
├── createdAt (Date)
├── updatedAt (Date)
└── rooms (ref: Room[]) - Danh sách phòng đã tham gia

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

### 3.1 Structure Addition

```
apps/server/
├── src/
│   ├── models/              # NEW: Mongoose models
│   │   ├── index.ts         # Export all models
│   │   ├── User.model.ts
│   │   ├── Room.model.ts
│   │   └── schemas/         # Reusable schema definitions
│   │       ├── Player.schema.ts
│   │       ├── Captain.schema.ts
│   │       ├── Team.schema.ts
│   │       ├── DraftState.schema.ts
│   │       └── MatchSummary.schema.ts
│   │
│   ├── dtos/                # NEW: DTO definitions (không hậu tố Dto)
│   │   ├── index.ts
│   │   ├── room.ts
│   │   ├── player.ts
│   │   └── response.ts
│   │
│   ├── services/
│   │   ├── roomService.ts   # UPDATED: Use Room model
│   │   └── timerManager.ts
│   │
│   ├── routes/
│   │   ├── roomRoutes.ts    # UPDATED: REST endpoints with DTO validation
│   │   └── api/
│   │       └── v1/
│   │           ├── roomController.ts
│   │           └── roomValidator.ts
│   │
│   ├── store/
│   │   ├── roomStore.ts     # UPDATED: Use Redis + MongoDB
│   │   ├── redisService.ts  # NEW: Redis service
│   │   └── mongoService.ts  # NEW: MongoDB connection
│   │
│   └── config.ts            # UPDATED: Add MongoDB/Redis config
```

---

## 3. Cấu Trúc Thư Mục Server

### 3.1 Structure Addition

```
apps/server/
├── src/
│   ├── models/              # NEW: Mongoose models
│   │   ├── index.ts         # Export all models
│   │   ├── User.model.ts
│   │   ├── Room.model.ts
│   │   └── schemas/         # Reusable schema definitions
│   │       ├── Player.schema.ts
│   │       ├── Captain.schema.ts
│   │       ├── Team.schema.ts
│   │       ├── DraftState.schema.ts
│   │       └── MatchSummary.schema.ts
│   │
│   ├── dtos/                # NEW: DTO definitions
│   │   ├── index.ts
│   │   ├── room.dto.ts
│   │   ├── player.dto.ts
│   │   └── response.dto.ts
│   │
│   ├── services/
│   │   ├── roomService.ts   # UPDATED: Use Room model
│   │   └── timerManager.ts
│   │
│   ├── routes/
│   │   ├── roomRoutes.ts    # UPDATED: REST endpoints with DTO validation
│   │   └── api/
│   │       └── v1/
│   │           ├── roomController.ts
│   │           └── roomValidator.ts
│   │
│   ├── store/
│   │   ├── roomStore.ts     # UPDATED: Use Redis + MongoDB
│   │   ├── redisService.ts  # NEW: Redis service
│   │   └── mongoService.ts  # NEW: MongoDB connection
│   │
│   └── config.ts            # UPDATED: Add MongoDB/Redis config
```

---

## 4. Connection Pattern: Dual Storage Strategy

### 4.1 Architecture

```
┌─────────────────────────────────────────────────────────┐
│                     Client (WebSocket)                   │
└──────────────────────────────┬──────────────────────────┘
                               │ Realtime Updates
                               ▼
┌─────────────────────────────────────────────────────────┐
│                  Redis (Hot Storage)                    │
│  - Current Room State                                   │
│  - Online Players                                       │
│  - Draft Timer State                                    │
│  - Fast Reads/Writes (< 10ms)                          │
└──────────────────────────────┬──────────────────────────┘
                               │ Periodic Sync / On Change
                               ▼
┌─────────────────────────────────────────────────────────┐
│              MongoDB (Persistent Storage)               │
│  - Historical Rooms (Finished)                         │
│  - User Profiles                                       │
│  - Match History                                       │
│  - Analytics / Reporting                               │
└─────────────────────────────────────────────────────────┘
```

### 4.2 Implementation Strategy

#### Phase 1: Setup (Current)
- [ ] Install Mongoose
- [ ] Create MongoDB connection
- [ ] Define User & Room schemas
- [ ] Create base DTO structures

#### Phase 2: Migration (After testing)
- [ ] Add Redis service for hot cache
- [ ] Implement sync between Redis → MongoDB
- [ ] Add background job for archiving old rooms

#### Phase 3: Optimization (Future)
- [ ] Add MongoDB indexes for query performance
- [ ] Implement sharding for large scale
- [ ] Add read replicas for analytics

---

## 5. Mongoose Setup Code

### 5.1 Package Installation
```bash
npm install mongoose
npm install -D @types/mongoose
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
    console.log('✅ MongoDB connected successfully');
  } catch (error) {
    console.error('❌ MongoDB connection error:', error);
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
// Hook để update timestamp tự động
roomSchema.pre('save', function (next) {
  this.serverTimeMs = Date.now();
  next();
});

// Hook sau khi save để sync vào Redis
roomSchema.post('save', async function (doc) {
  // Sync to Redis for fast access
  await redisService.setRoom(doc.code, doc);
});
```

---

## 6. API Endpoints (REST + WebSocket)

### 6.1 REST Endpoints (for Admin/Analytics)
```
GET  /api/v1/rooms              # List rooms (paginated)
GET  /api/v1/rooms/:code        # Get room by code
POST /api/v1/rooms              # Create new room
PATCH /api/v1/rooms/:code       # Update room config
DELETE /api/v1/rooms/:code      # Delete room (admin only)

GET  /api/v1/users              # List users
GET  /api/v1/users/:id          # Get user profile
PATCH /api/v1/users/:id         # Update user profile

GET  /api/v1/analytics/drafts   # Draft history analytics
```

### 6.2 WebSocket Events (Realtime - unchanged)
```
Client → Server:
  JOIN_ROOM, START_SPIN, ASSIGN_CAPTAINS, MAKE_PICK, etc.

Server → Client:
  ROOM_STATE_UPDATE, SPIN_RESULT, TURN_CHANGED, DRAFT_COMPLETE
```

---

## 7. Migration Strategy

### 7.1 From In-Memory → MongoDB

|Phase|Description|Risk|
|---|---|---|
|1|Add MongoDB write-only mode|Low|
|2|Enable Redis cache (read through)|Medium|
|3|Switch to MongoDB primary|Medium|
|4|Remove in-memory store|High (after testing)|

### 7.2 Data Migration Script
```typescript
// migrate-in-memoryto-mongo.ts
import { RoomStore } from './store/roomStore';
import { RoomModel } from './models/Room.model';

const migrate = async () => {
  const roomStore = RoomStore.getInstance();
  const rooms = roomStore.getAllRooms();
  
  for (const room of rooms) {
    await RoomModel.findOneAndUpdate(
      { code: room.code },
      room,
      { upsert: true, returnDocument: 'after' }
    );
  }
  
  console.log(`Migrated ${rooms.length} rooms to MongoDB`);
};
```

---

## 8. Performance Optimization

### 8.1 MongoDB Indexes
```typescript
roomSchema.index({ code: 1 }, { unique: true });
roomSchema.index({ status: 1 });
roomSchema.index({ 'hostId': 1 });
roomSchema.index({ 'players.userId': 1 });
roomSchema.index({ 'matchSummary.finishedAt': -1 });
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
- Data sync between Redis → MongoDB

### 9.3 Test Tools
- `jest` for unit testing
- `mongodb-memory-server` for in-memory MongoDB testing
- `supertest` for API testing

---

## 10. Next Steps

1. Install Mongoose dependencies
2. Create MongoDB connection service
3. Define User & Room schemas
4. Create DTO interfaces
5. Implement RoomRepository (abstract layer)
6. Update RoomService to use repository
7. Add unit/integration tests
8. Deploy to staging with MongoDB Atlas

---

## Tài liệu tham khảo

- [Mongoose Documentation](https://mongoosejs.com/docs/)
- [MongoDB Atlas](https://www.mongodb.com/atlas/database)
- [Mongoose TypeScript Support](https://mongoosejs.com/docs/typescript/schemas.html)