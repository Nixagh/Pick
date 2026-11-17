# Tài Liệu Thiết Kế DTO - BanPick System

## 1. Tổng Quan

DTO là các định nghĩa dùng để:
- **Validate input** từ client (zod, runtime)
- **Derive type** TypeScript từ schema để route/service dùng chung một nguồn định nghĩa
- Kiểu dữ liệu chia sẻ giữa client và server nằm ở `@banpick/shared` (`packages/shared/src/types.ts`), không khai báo lại trong server

**Lưu ý:** Đặt tên DTO không có hậu tố `Dto` (theo yêu cầu project).

---

## 2. Cấu Trúc Thư Mục DTOs

```
apps/server/src/dtos/
├── room.ts          # zod schema cho patch cấu hình phòng
└── validation.ts    # validateDto() + ValidationError
```

Không có barrel `index.ts`: import trực tiếp file cần dùng, ví dụ
`import { RoomConfigPatchSchema } from '../dtos/room';`

---

## 3. Input Validation

Toàn bộ input nghiệp vụ đi qua `RoomConfigPatchSchema` (REST) và `UpdateRoomConfigSchema` (socket):

```typescript
// dtos/room.ts
export const RoomConfigPatchSchema = z.object({
  maxPlayers: z.number().int().min(2).max(20).optional(),
  numCaptains: z.number().int().min(2).max(10).optional(),
  captainSelectionMethod: z.enum(['HOST_SELECT', 'RANDOM', 'RANDOM_SAME_TIER']).optional(),
  draftPattern: z.array(z.number().int().min(1).max(20)).min(1).max(20).optional(),
  turnTimeout: z.number().int().min(0).max(600).optional(),
  firstPickCaptainIndex: z.number().int().min(0).max(1).optional(),
  team1Name: z.string().max(50).optional(),
  team2Name: z.string().max(50).optional(),
  teamColors: z.tuple([z.string().min(1).max(20), z.string().min(1).max(20)]).optional(),
  spinMode: z.enum(['TRADITIONAL', 'NEW_V2']).optional(),
  spinTheme: z.enum(['DAY', 'NIGHT', 'GLOOMY']).optional(),
  // 7 sự kiện, mỗi key optional để host/client cũ chỉ gửi 5 key vẫn patch được
  eventProbabilities: z.object({ /* ufo, lightning, sunbeam, police, tornado, skibidi, hunter: 0..1, optional */ }).optional(),
}).strict();

export type RoomConfigPatch = z.infer<typeof RoomConfigPatchSchema>;

// Bản vá phải có ít nhất một field
export const UpdateRoomConfigSchema = RoomConfigPatchSchema.refine(...);
```

`.strict()` từ chối field lạ, nên client không thể âm thầm ghi dữ liệu ngoài schema.

Các field cân bằng lượt chơi chỉ dành cho admin (`playerSelectionWeights`, `playerSelectionZeroGuarantee`,
cùng `playerSelectionWindowSize`/`playerSelectionFullWindowPolicy` snapshot từ SpinConfig) **cố ý không
khai báo** trong schema này — host patch sẽ bị `.strict()` từ chối. Chúng chỉ được đặt qua
`POST /api/admin/spin-config` và snapshot vào phòng lúc tạo (xem `selection-weight-config-plan.md`).

Các payload còn lại (tạo phòng, vào phòng, gán đội trưởng, pick) được validate ngay trong
`roomService` / `socketHandler` bằng guard nghiệp vụ (quyền host/captain, trạng thái phòng,
giới hạn chỗ) thay vì schema riêng.

---

## 4. Validation Helper

```typescript
// dtos/validation.ts
export const validateDto = <T>(schema: ZodSchema<T>, data: unknown): T => { /* parse + map ZodError */ };

export class ValidationError extends Error {
  constructor(message: string, public errors: Array<{ field: string; message: string }>) { /* ... */ }
}
```

`ZodError.issues` được chuyển thành `{ field, message }`; message trả về client lấy theo field đầu tiên
để toast ngắn gọn, danh sách đầy đủ ghi log server.

### 4.1 Usage in REST

```typescript
// routes/roomRoutes.ts
const validatedConfig = config === undefined ? undefined : validateDto(RoomConfigPatchSchema, config);
```

### 4.2 Usage in Socket

```typescript
// socket/socketHandler.ts
const validatedConfig = validateDto(UpdateRoomConfigSchema, config);
```

---

## 5. Response Types

Server không có tầng response DTO riêng: `roomService` trả thẳng object phòng theo kiểu
`Room` / `DraftState` / `MatchSummary` / `Player` từ `@banpick/shared`, và các API lịch sử/leaderboard
trả view object do service build (`services/leaderboard`, `accountRoutes`). Lý do:

- Một nguồn định nghĩa duy nhất cho client và server, tránh lớp map thủ công dễ lệch.
- Sub-schema Mongoose (`models/schemas/*.schema.ts`) đã ràng buộc dữ liệu khi ghi.

---

## 6. Best Practices

### 6.1 Naming Convention
- Zod schema: `PascalCase` + hậu tố `Schema` (`RoomConfigPatchSchema`)
- Type suy ra từ schema: `z.infer<...>` đặt tên không có hậu tố (`RoomConfigPatch`)
- Không có hậu tố `Dto` trong tên file/tên type

### 6.2 Validation Rules
- Dải điểm `score`: `0..30` (int)
- `maxPlayers`: `2..20`, `numCaptains`: `2..10`
- `turnTimeout`: `0..600` giây (0 = không giới hạn)
- Xác suất event spin: `0..1`
- Schema input luôn `.strict()` với object do người dùng gửi lên

### 6.3 Data Transformation
- Không dùng `class-validator` / `class-transformer`: toàn bộ validation là zod runtime
- Chỉ chuyển đổi khi cần (ví dụ `pickedAt: Date -> number` khi chốt kết quả)

---

## 7. Testing DTOs

- `apps/server/test/roomService.test.cjs` kiểm thị `validateDto`, `UpdateRoomConfigSchema`,
  `ValidationError` bằng `node --test` trên bản build `dist`
- Thêm schema mới: viết test cho cả nhánh hợp lệ và nhánh bị từ chối (field lạ, ngoài dải)
