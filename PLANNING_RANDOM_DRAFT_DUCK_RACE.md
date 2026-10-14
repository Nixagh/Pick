# Kế Hoạch Tính Năng Đua Vịt (Duck Race)

## Mục tiêu
Tạo một tính năng mới **"Đua Vịt"** như một lựa chọn thay thế cho vòng chọn người vào vòng Ban/Pick truyền thống.

## Phân tích yêu cầu

### Context hiện tại
Hiện tại hệ thống BanPick có quy trình:
1. **Spin** - Quay ngẫu nhiên Top N người chơi từ danh sách
2. **Captain Selection** - Chọn 2 đội trưởng (Host chỉ định hoặc Random)
3. **Draft** - Đội trưởng chọn thành viên theo thứ tự Snake Draft

### Mô tả Duck Race
**Đua Vịt** là một chế độ giải trí nơi:
- Mỗi người chơi có 1 con vịt được gắn tên
- Vịt di chuyển ngẫu nhiên hoặc dựa trên điểm số
- Người về đích trước có điểm cao nhất
- Kết quả đua được dùng để chia đội trong vòng Ban/Pick

### Cách thức hoạt động
```
┌─────────────────────────────────────────────┐
│  1. Chọn chế độ:                            │
│     [✓] Chế độ Đua Vịt (Duck Race)          │
│     [ ] Chế độ Trực tiếp (Spin + Captain)  │
├─────────────────────────────────────────────┤
│  2. Nếu chọn Đua Vịt:                       │
│     - Hiển thị giao diện đua vịt            │
│     - Mỗi người chơi có 1 con vịt           │
│     - Vịt di chuyển đến vạch đích           │
│     - Kết quả dựa trên thứ tự về đích       │
├─────────────────────────────────────────────┤
│  3. Sau khi đua xong:                       │
│     - Thứ tự về đích = thứ tự chọn người   │
│     - Người về đích đầu tiên: Captain 1    │
│     - Người về đích thứ 2: Captain 2       │
│     - Các người còn lại: Theo thứ tự       │
└─────────────────────────────────────────────┘
```

### So sánh 2 chế độ

| Tiêu chí | Chế độ Trực tiếp (Spin) | Chế độ Đua Vịt |
|----------|-------------------------|----------------|
| Bước 1 | Quay ngẫu nhiên Top N | Hiển thị Duck Race |
| Bước 2 | Chọn Captain | Xem kết quả đua |
| Bước 3 | Ban/Pick | Ban/Pick theo thứ tự về đích |
| Tính ngẫu nhiên | Cao | Trung bình |
| Giải trí | Thấp | Cao |
| Thời gian | Nhanh | Trung bình |

## Thiết kế kỹ thuật

### Cấu trúc thư mục mới
```
apps/web/src/components/DuckRace/
├── DuckRaceView.tsx        # Giao diện đua vịt
├── DuckComponent.tsx       # Component con vịt
└── DuckRaceEngine.ts       # Logic engine đua vịt
```

### Component mới
**DuckRaceView**
- Hiển thị đường đua với các vịt
- Mỗi vịt có:
  - Tên người chơi
  - Màu tương ứng
  - Biểu tượng vịt
- Nút "Bắt đầu đua"
- Hiển thị tiến trình (progress bar)
- Hiển thị thứ tự về đích
- Sau khi kết thúc: Tự động chuyển sang Captain Selection

### Logic Engine (DuckRaceEngine.ts)
```typescript
export interface Duck {
  id: string;           // playerId
  name: string;         // displayName
  score: number;        // điểm hiện tại
  position: number;     // vị trí hiện tại (0-100%)
  finished: boolean;    // đã về đích chưa
  finishOrder: number;  // thứ tự về đích
}

export function startDuckRace(ducks: Duck[]): void;
export function updateDuckPosition(ducks: Duck[], duckId: string, position: number): Duck[];
export function finishDuckRace(ducks: Duck[]): Duck[];
```

### Tích hợp với hệ thống hiện có

#### Flow mới:
```
LobbyView
  ↓
[Chế độ Đua Vịt]
  ↓
DuckRaceView (thay cho Spin)
  ↓
Kết thúc Duck Race
  ↓
RoomState: status = 'CAPTAIN_PICK'
  ↓
Tự động gán:
  - về đích thứ 1 → Captain 1
  - về đích thứ 2 → Captain 2
  - các người còn lại → spinResultPlayerIds
  ↓
CaptainAssignView (như bình thường)
  ↓
DraftArenaView (như bình thường)
```

#### Cập nhật RoomState
```typescript
// Sau Duck Race xong, roomState sẽ có:
{
  status: 'CAPTAIN_PICK',
  spinResultPlayerIds: [d1.id, d2.id, d3.id, ...], // thứ tự về đích
  captains: [
    { playerId: d1.id, teamIndex: 1 }, // về đích thứ 1
    { playerId: d2.id, teamIndex: 2 }, // về đích thứ 2
  ]
}
```

### Socket Events mới
```typescript
// Client -> Server
- "START_DUCK_RACE" : { roomCode: string }
- "DUCK_RACE_FORCE_END" : { roomCode: string }

// Server -> Client  
- "DUCK_RACE_STARTED" : { ducks: DuckInfo[] }
- "DUCK_RACE_PROGRESS_UPDATE" : { duckId: string, position: number }
- "DUCK_RACE_RESULT" : { results: DuckResult[] } // thứ tự về đích
- "DUCK_RACE_COMPLETE" : { captain1Id: string, captain2Id: string }
```

### Backend Service mới
```typescript
// apps/server/src/services/duckRaceService.ts
export class DuckRaceService {
  private ducks: Record<string, Duck[]>;

  // Bắt đầu đua mới cho room
  startDuckRace(roomCode: string, playerIds: string[]): void;
  
  // Cập nhật vị trí vịt
  updatePosition(roomCode: string, playerId: string, position: number): void;
  
  // Người chơi về đích
  finishDuck(roomCode: string, playerId: string): void;
  
  // Kết thúc đua và gán Captain
  endDuckRace(roomCode: string): void;
}
```

## UI/UX Design

### Giao diện Duck Race
```
┌─────────────────────────────────────────────┐
│  🦆 ĐUA VỊT - AUTOCHESS                     │
│                                             │
│  [Bắt đầu đua]                             │
│                                             │
│  ┌─────────────────────────────────────┐  │
│  │  🦆 Hoàng Bách (24)  >───────       │  │
│  │  🦆 Nguyễn A (22)   >────            │  │
│  │  🦆 Trần B (20)     >───────         │  │
│  │  🦆 Lê C (18)       >──              │  │
│  │  🦆 Phạm D (15)     >──────          │  │
│  │  🦆 Ngô E (12)      >────            │  │
│  │  🦇 Vạch đích ────────────────────── │  │
│  └─────────────────────────────────────┘  │
│                                             │
│  Thứ tự về đích:                           │
│  1st: Hoàng Bách  🥇                       │
│  2nd: Trần B       🥈                      │
│  3rd: Nguyễn A    🥉                      │
│  ...                                        │
└─────────────────────────────────────────────┘
```

### Cấu hình trong LobbyView
```typescript
// Trong phần Captain Selection Mode, thêm:
<div>
  <label>Hình thức chọn Đội trưởng (Captains)</label>
  <div className="grid grid-cols-2 gap-2">
    {/* Mode truyền thống - Spin + Captain */}
    <button onClick={() => updateConfig("captainSelectionMethod", "RANDOM")}>
      Spin ngẫu nhiên
    </button>
    
    {/* Mode mới - Đua Vịt */}
    <button onClick={() => setDraftMode("DUCK_RACE")}>
      🦆 Đua Vịt
    </button>
  </div>
</div>
```

## Trình tự triển khai

### Phase 1: Duck Race Core (Ưu tiên cao)
1. Tạo `DuckComponent.tsx` - Component con vịt
2. Tạo `DuckRaceEngine.ts` - Logic di chuyển vịt
3. Tạo `DuckRaceView.tsx` - Giao diện đua vịt
4. Tích hợp vào LobbyView với chế độ mới
5. Tạo DuckRaceService ở server
6. Sync kết quả về Captain Selection

### Phase 2: Integration Testing
- [ ] Duck Race bắt đầu từ LobbyView
- [ ] Kết thúc Duck Race chuyển sang Captain Assign
- [ ] Captain đúng theo thứ tự về đích
- [ ] Draft hoạt động bình thường sau đó

### Phase 3: Advanced Features (Tùy chọn)
1. Animations mượt mà hơn cho vịt
2. Hiển thị thứ tự về đích theo thời gian thực
3. Tùy chọn: Quy định thứ tự Captain dựa trên điểm số
4. Hiển thị thông báo khi về đích
5. Confetti celebration khi đua xong

## Tài nguyên cần thiết

### Library có sẵn
- canvas-confetti (đã có)

### CSS/Animation
- Sử dụng CSS transitions cho di chuyển vịt
- Không cần library phụ

### Thiết kế lại Socket Events
Xem file `apps/server/src/socket/socketHandler.ts` để cập nhật
Xem file `apps/shared/src/events.ts` để thêm events mới

### Kiểm thử
- [ ] Vịt di chuyển đúng cách
- [ ] Kết thúc Duck Race tự động chuyển sang Captain Assign
- [ ] Captain được gán đúng theo thứ tự về đích
- [ ] Draft hoạt động bình thường với Captain mới

## Ghi chú
- Duck Race chỉ thay thế phần "Spin và chọn Captain"
- Phần Draft vẫn giữ nguyên như hiện tại
- Có thể tích hợp với CaptainSelectionMethod future (RANDOM_SAME_TIER)
- Tên file: DUCK_RACE_MODE.md hoặc tương tự
