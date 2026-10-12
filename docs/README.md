# Tài Liệu Kế Hoạch MongoDB - BanPick System

## 📁 Cấu Trúc Tài Liệu

```
docs/
├── README.md              # Tổng quan & hướng dẫn
├── mongodb-design.md      # Thiết kế MongoDB & Entity definitions
└── dto-design.md          # Data Transfer Objects & validation
```

---

## 📋 Tổng Quan

Dự án này sẽ áp dụng **Dual Storage Strategy**:
- **Redis**: Lưu trạng thái phòng realtime (hot data)
- **MongoDB**: Lưu dữ liệu lâu dài (cold data)

### Thư viện đề xuất
| Thư viện | Mục đích | Lý do |
|---------|---------|-------|
| **Mongoose** | MongoDB ODM | Schema validation, middleware, TypeScript support, phổ biến |
| **Zod** | Validation | Type-safe, runtime validation, integration tốt với TypeScript |
| **Redis** | Cache layer | Low-latency access, perfect cho realtime state |
| **Socket.IO** | Realtime | WebSocket support, rooms, namespaces |

---

## 🗂️ Cấu Trúc Server Mới

```
apps/server/src/
├── models/               # NEW: Mongoose Models
│   ├── index.ts
│   ├── User.model.ts
│   ├── Room.model.ts
│   └── schemas/
│       ├── Player.schema.ts
│       ├── Captain.schema.ts
│       ├── Team.schema.ts
│       ├── DraftState.schema.ts
│       └── MatchSummary.schema.ts
│
├── dtos/                 # NEW: DTOs + Validation
│   ├── index.ts
│   ├── room.dto.ts
│   ├── player.dto.ts
│   ├── response.dto.ts
│   └── validation.ts
│
├── services/
│   ├── roomService.ts    # UPDATED: Use MongoDB
│   └── timerManager.ts
│
├── routes/
│   ├── roomRoutes.ts     # UPDATED: REST + DTO validation
│   └── api/
│       └── v1/
│           ├── roomController.ts
│           └── roomValidator.ts
│
├── store/
│   ├── roomStore.ts      # UPDATED: Redis + MongoDB
│   ├── redisService.ts   # NEW
│   └── mongoService.ts   # NEW
│
└── config.ts             # UPDATED: Add MongoDB/Redis config
```

---

## 🎯 Next Steps - Priority Order

### Phase 1: Setup (Ưu tiên cao)
1. **Install dependencies**
   ```bash
   npm install mongoose zod
   npm install -D @types/mongoose @types/zod
   ```

2. **Cấu hình MongoDB**
   - [ ] Tạo file `src/store/mongoService.ts`
   - [ ] Add `connectMongoDB()` và `closeMongoDB()`
   - [ ] Connect vào `src/index.ts`

3. **Define Models**
   - [ ] Tạo folder `src/models/`
   - [ ] Define `UserSchema` và `UserModel`
   - [ ] Define `RoomSchema` và `RoomModel`
   - [ ] Define reusable schemas (Player, Captain, Team, DraftState, MatchSummary)

4. **Define DTOs**
   - [ ] Tạo folder `src/dtos/`
   - [ ] Define Zod schemas (CreateRoomSchema, JoinRoomSchema, etc.)
   - [ ] Define TypeScript interfaces

---

### Phase 2: Integration (Ưu tiên trung bình)
1. **Implement RoomRepository**
   ```typescript
   // src/repositories/RoomRepository.ts
   export class RoomRepository {
     async findByCode(code: string): Promise<Room | null> {}
     async save(room: Room): Promise<Room> {}
     async delete(code: string): Promise<void> {}
     // ... thêm methods
   }
   ```

2. **Update RoomService**
   - Inject `RoomRepository` vào `RoomService`
   - Replace in-memory operations với MongoDB

3. **Redis Integration**
   - Tạo `RedisService` cho hot cache
   - Implement sync: Redis → MongoDB

---

### Phase 3: Testing & Migration (Ưu tiên thấp)
1. **Unit Tests**
   - Test schemas validation
   - Test repository operations

2. **Integration Tests**
   - Test MongoDB connection
   - Test data sync

3. **Migration Script**
   - Export data từ in-memory store
   - Import vào MongoDB

---

## 📚 Reference Files

- **MongoDB Design**: [mongodb-design.md](./mongodb-design.md)
- **DTO Design**: [dto-design.md](./dto-design.md)
- **Current Types**: `packages/shared/src/types.ts`
- **Room Service**: `apps/server/src/services/roomService.ts`

---

## 🔗 External Resources

- [Mongoose Documentation](https://mongoosejs.com/docs/)
- [Zod Documentation](https://zod.dev/)
- [MongoDB Atlas](https://www.mongodb.com/atlas/database)
- [TypeScript with Mongoose](https://mongoosejs.com/docs/typescript/schemas.html)

---

## 💡 Notes

- Tài liệu này sẽ được cập nhật khi có thay đổi thiết kế
- Mọi thay đổi schema/DTO cần được document rõ ràng
- Comment code đầy đủ cho các business logic phức tạp