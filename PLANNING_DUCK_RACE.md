# Kế Hoạch Tính Năng Đua Vịt (Duck Race)

## Mục tiêu
Tạo một tính năng mới **"Đua Vịt"** để thay thế cho vòng **Spin** trong quy trình Ban/Pick hiện tại.

## Phân tích yêu cầu

### Context hiện tại (Before Duck Race)
```
1. LobbyView → Start Spin
2. SpinView (quay ngẫu nhiên Top N người chơi)
3. CaptainAssignView (chọn Captain)
4. DraftArenaView (Ban/Pick)
```

### Flow mới với Duck Race (After Duck Race)
```
1. LobbyView → Chọn "Chế độ Đua Vịt"
2. DuckRaceView (đua vịt, kết quả = thứ tự người chơi)
3. SpinResult được gán theo thứ tự về đích
4. CaptainAssignView (chọn Captain như hiện tại)
5. DraftArenaView (Ban/Pick)
```

### So sánh hai chế độ

| Stage | Chế độ Trực tiếp (Spin) | Chế độ Đua Vịt |
|-------|-------------------------|----------------|
| **Bước 1: Chọn người vào Top** | `SpinView` - Quay ngẫu nhiên | `DuckRaceView` - Đua vịt |
| **Bước 2: Kết quả** | `spinResultPlayerIds` ngẫu nhiên | `spinResultPlayerIds` theo thứ tự về đích |
| **Bước 3: Captain** | `CaptainAssignView` | `CaptainAssignView` (giống hệt) |
| **Bước 4: Draft** | `DraftArenaView` | `DraftArenaView` (giống hệt) |

### Mục tiêu chính
- Thay thế `SpinView` bằng `DuckRaceView`
- Sau khi đua xong: `spinResultPlayerIds` được gán theo thứ tự về đích
- Phần chọn Captain và Draft hoàn toàn giống như hiện tại

## Thiết kế kỹ thuật

### Cấu trúc file mới
```
apps/web/src/components/DuckRace/
├── DuckRaceView.tsx        # Giao diện đua vịt
├── DuckComponent.tsx       # Component con vịt
└── DuckRaceEngine.ts       # Logic engine đua vịt
```

### Component: DuckRaceView

```typescript
export const DuckRaceView: React.FC = () => {
  // Danh sách người chơi tham gia (đã được spin ra)
  const players = roomState.spinResultPlayerIds.map(id => roomState.allPlayers.find(p => p.id === id));
  
  // State của mỗi con vịt
  const [ducks, setDucks] = useState<Duck[]>(players.map(p => ({
    id: p.id,
    name: p.displayName,
    position: 0,
    finished: false,
    finishOrder: 0
  })));
  
  return (
    <div>
      {/* Giao diện đua vịt */}
      <button onClick={startDuckRace}>Bắt đầu đua</button>
      
      {ducks.map(duck => (
        <DuckComponent 
          key={duck.id} 
          duck={duck} 
          onPositionChange={updatePosition}
          onFinish={handleFinish}
        />
      ))}
      
      {/* Hiển thị thứ tự về đích */}
      <div>
        {ducks.filter(d => d.finished).sort((a, b) => a.finishOrder - b.finishOrder).map(duck => (
          <div>{duck.name} - Thứ {duck.finishOrder}</div>
        ))}
      </div>
    </div>
  );
};
```

### Logic Engine: DuckRaceEngine.ts

```typescript
export interface Duck {
  id: string;           // playerId
  name: string;         // displayName
  score: number;        // điểm của người chơi
  position: number;     // vị trí hiện tại (0-100%)
  finished: boolean;    // đã về đích chưa
  finishOrder: number;  // thứ tự về đích
}

export function startDuckRace(ducks: Duck[]): Promise<Duck[]> {
  // Start animation, return ducks
}

export function updatePosition(
  ducks: Duck[], 
  duckId: string, 
  position: number
): Duck[] {
  // Update position of specific duck
}

export function handleFinish(
  ducks: Duck[], 
  duckId: string
): Duck[] {
  // Mark duck as finished, assign finishOrder
  const duck = ducks.find(d => d.id === duckId);
  if (duck && !duck.finished) {
    duck.finished = true;
    duck.finishOrder = ducks.filter(d => d.finished).length;
  }
  return ducks;
}

export function getFinalOrder(ducks: Duck[]): Duck[] {
  // Sort ducks by finishOrder
  return ducks.filter(d => d.finished).sort((a, b) => a.finishOrder - b.finishOrder);
}
```

### Backend Service: DuckRaceService.ts

```typescript
// apps/server/src/services/duckRaceService.ts
export class DuckRaceService {
  private ducks: Record<string, Duck[]> = {};

  // Bắt đầu đua mới cho room
  startDuckRace(roomCode: string, playerIds: string[]): void {
    const room = roomService.getRoom(roomCode);
    const ducks = playerIds.map(id => {
      const player = room.allPlayers.find(p => p.id === id);
      return {
        id: player!.id,
        name: player!.displayName,
        position: 0,
        finished: false,
        finishOrder: 0
      };
    });
    this.ducks[roomCode] = ducks;
    // Broadcast ducks to all clients
    socket.io.to(roomCode).emit('DUCK_RACE_STARTED', { ducks });
  }

  // Cập nhật vị trí vịt (client -> server)
  updatePosition(roomCode: string, playerId: string, position: number): void {
    const ducks = this.ducks[roomCode];
    const duck = ducks.find(d => d.id === playerId);
    if (duck) {
      duck.position = position;
      // Broadcast position update
      socket.io.to(roomCode).emit('DUCK_RACE_PROGRESS', { duckId: playerId, position });
    }
  }

  // Người chơi về đích (client -> server)
  finishDuck(roomCode: string, playerId: string): void {
    const ducks = this.ducks[roomCode];
    const duck = ducks.find(d => d.id === playerId);
    if (duck && !duck.finished) {
      duck.finished = true;
      duck.finishOrder = ducks.filter(d => d.finished).length + 1;
      
      // Broadcast finish result
      socket.io.to(roomCode).emit('DUCK_RACE_FINISH', { 
        duckId: playerId, 
        finishOrder: duck.finishOrder 
      });
      
      // Check if all ducks finished
      if (ducks.filter(d => d.finished).length === ducks.length) {
        // Khi tất cả về đích, gán spinResultPlayerIds theo thứ tự
        this.finalizeDuckRace(roomCode);
      }
    }
  }

  // Kết thúc đua và gán spinResultPlayerIds
  finalizeDuckRace(roomCode: string): void {
    const room = roomService.getRoom(roomCode);
    const ducks = this.ducks[roomCode];
    
    // Sắp xếp theo thứ tự về đích
    const finalOrder = ducks.sort((a, b) => a.finishOrder - b.finishOrder);
    
    // Gán spinResultPlayerIds
    room.spinResultPlayerIds = finalOrder.map(d => d.id);
    
    // Store để CaptainAssignView có thể lấy
    room.duckRaceResults = finalOrder;
    
    roomService.completeSpin(roomCode); // Chuyển sang CAPTAIN_PICK
  }
}
```

### Socket Events mới

```typescript
// events.ts - ClientToServerEvents
interface ClientToServerEvents {
  // ... existing events
  
  // Duck Race events
  START_DUCK_RACE: (data: { roomCode: string }, ack?: (res: any) => void) => void;
  DUCK_RACE_PROGRESS: (data: { roomCode: string; duckId: string; position: number }) => void;
  DUCK_RACE_FINISH: (data: { roomCode: string; duckId: string }) => void;
}

// ServerToClientEvents
interface ServerToClientEvents {
  // ... existing events
  
  // Duck Race events
  DUCK_RACE_STARTED: (data: { ducks: Duck[] }) => void;
  DUCK_RACE_PROGRESS: (data: { duckId: string; position: number }) => void;
  DUCK_RACE_FINISH: (data: { duckId: string; finishOrder: number }) => void;
  DUCK_RACE_COMPLETE: (data: { results: Duck[] }) => void;
}
```

### RoomState mới

```typescript
// types.ts - Updated RoomState
export interface RoomState {
  // ... existing fields
  
  // Kết quả Duck Race (nếu có)
  duckRaceResults?: Duck[];
  
  // Flag để biết đang ở chế độ Duck Race
  isDuckRaceMode?: boolean;
}
```

### LobbyView - Thêm lựa chọn Duck Race

```typescript
// Trong LobbyView, thêm toggle hoặc button mới:
<div>
  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
    Chế độ chọn người vào vòng Ban/Pick
  </label>
  <div className="grid grid-cols-2 gap-2">
    {/* Chế độ hiện tại - Spin ngẫu nhiên */}
    <button
      type="button"
      disabled={!isHost}
      onClick={() => handleStartSpin()}
      className={`p-3 rounded-xl border text-left transition-all ${
        !isDuckRaceMode
          ? "bg-brand-500/10 border-brand-500 text-white shadow-lg shadow-brand-500/10"
          : "bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700"
      }`}
    >
      <div className="text-xs font-bold text-white flex items-center gap-1.5">
        <Sparkles className="w-3.5 h-3.5 text-purple-400" /> Spin ngẫu nhiên
      </div>
      <p className="text-[11px] text-slate-400 mt-1">
        Quay ngẫu nhiên Top N người chơi
      </p>
    </button>

    {/* Chế độ mới - Đua Vịt */}
    <button
      type="button"
      disabled={!isHost}
      onClick={() => startDuckRaceMode()}
      className={`p-3 rounded-xl border text-left transition-all ${
        isDuckRaceMode
          ? "bg-emerald-500/10 border-emerald-500 text-white shadow-lg shadow-emerald-500/10"
          : "bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700"
      }`}
    >
      <div className="text-xs font-bold text-white flex items-center gap-1.5">
        <DuckIcon className="w-3.5 h-3.5 text-emerald-400" /> Đua Vịt
      </div>
      <p className="text-[11px] text-slate-400 mt-1">
        Đua vịt để chọn thứ tự vào vòng Ban/Pick
      </p>
    </button>
  </div>
</div>
```

### Trình tự triển khai

#### Phase 1: Basic Duck Race (Ưu tiên cao)
1. Tạo `DuckComponent.tsx` - Component con vịt với animation
2. Tạo `DuckRaceEngine.ts` - Logic di chuyển và xếp hạng
3. Tạo `DuckRaceView.tsx` - Giao diện đua vịt
4. Tạo `DuckRaceService.ts` ở server
5. Thêm socket events mới
6. Tích hợp vào LobbyView (nút chọn chế độ)
7. Khi đua xong: gán `spinResultPlayerIds` theo thứ tự về đích

#### Phase 2: Integration Testing
- [ ] Duck Race bắt đầu từ LobbyView
- [ ] Sau khi đua xong, `spinResultPlayerIds` đúng thứ tự
- [ ] `CaptainAssignView` hoạt động bình thường
- [ ] `DraftArenaView` hoạt động bình thường

#### Phase 3: Advanced Features (Tùy chọn)
1. Hiển thị thứ tự về đích theo thời gian thực
2. Confetti celebration khi đua xong
3. Tùy chọn "Fast mode" (đua nhanh)
4. Hiển thị điểm số của mỗi người chơi

## Ghi chú quan trọng

### Flow hoàn chỉnh (Duck Race Mode)
```
LobbyView (isDuckRaceMode = true)
    ↓
DuckRaceView (thay cho SpinView)
    ↓
Kết thúc Duck Race
    ↓
RoomState.spinResultPlayerIds = thứ tự về đích
RoomState.status = 'CAPTAIN_PICK'
    ↓
CaptainAssignView (giống như hiện tại)
    ↓
DraftArenaView (giống như hiện tại)
```

### Điểm khác biệt chính
| Aspect | Spin Mode | Duck Race Mode |
|--------|-----------|----------------|
| Bước 1: Chọn người | SpinView | DuckRaceView |
| Bước 2: Kết quả | Ngẫu nhiên | Theo thứ tự về đích |
| Bước 3: Captain | CaptainAssignView | CaptainAssignView (giống hệt) |
| Bước 4: Draft | DraftArenaView | DraftArenaView (giống hệt) |

### Tái sử dụng component hiện có
- `CaptainAssignView` - Không cần sửa
- `DraftArenaView` - Không cần sửa
- `PlayerTierBadge` - Không cần sửa
- `PlayerAvatar` - Không cần sửa

### Chỉ cần tạo mới
- `DuckRaceView.tsx`
- `DuckComponent.tsx`
- `DuckRaceEngine.ts`
- `DuckRaceService.ts`
- Socket events mới
