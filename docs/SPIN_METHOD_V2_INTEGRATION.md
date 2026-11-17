# KẾ HOẠCH TÍCH HỢP: NEW SPIN METHOD V2

## TỔNG QUAN
Tích hợp cơ chế spin mới (UFO, Events, Feints) vào hệ thống BanPick AutoChess, thay thế cho SpinView hiện tại.

> **Cập nhật 2026-11-12 — tài liệu này là thiết kế gốc.** Phần code bên dưới vẫn giữ nguyên
> văn phong thiết kế ban đầu (có snippet chưa khớp tên file/thuộc tính thật). Trạng thái hiện tại:
>
> - **7 sự kiện**: `ufo, lightning, sunbeam, police, tornado, skibidi, hunter`. Danh sách + xác suất
>   mặc định ở `packages/shared/src/spinEvents.ts` (`SPIN_EVENT_TYPES`,
>   `DEFAULT_SPIN_EVENT_PROBABILITIES`, `normalizeEventProbabilities`). `spinEngineService.rollEvent`
>   cộng dồn theo đúng thứ tự mảng này nên client và server không lệch bucket.
> - **Phòng/cấu hình cũ chỉ có 5 key** vẫn dùng được: mọi chỗ đọc `eventProbabilities` đều đi qua
>   `normalizeEventProbabilities` (bù key thiếu bằng mặc định, chuẩn hoá tổng về 1.0).
> - **Timeline riêng theo sự kiện**: `SPIN_V2_TIMELINE_OVERRIDES` + `spinTimelineFor(event)` trong
>   `packages/shared/src/spinTimeline.ts`; `getSpinV2DurationMs(feints, winners, event)` để server chờ
>   đúng lúc client xong animation (skibidi cuốn lâu hơn, hunter khoá lâu hơn nhưng nổ nhanh hơn).
> - **Thoại nhân vật**: `packages/shared/src/spinDialogue.ts`, seed do server phát
>   (`SpinResult.dialogueSeed`) nên mọi máy cùng một câu.
> - Code thật: `apps/web/src/components/SpinEventView.tsx`, `components/spin/EventEffects.tsx`
>   (registry `EVENT_EFFECT`, bắt buộc đủ key khi build), `components/spin/SkibidiScene.tsx`,
>   `apps/web/src/lib/sfx.ts` (`capture.skibidi`, `capture.hunter`).

---

## 1. THAY ĐỔI CƠ CHẾ SPIN

### 1.1. So sánh 2 chế độ Spin

| Aspect | Spin truyền thống | New Spin Method V2 |
|--------|-------------------|-------------------|
| **Component** | SpinView | SpinViewV2 (SpinEventView) |
| **Logic** | Fisher-Yates đơn giản | Server-side với events |
| **Events** | Không có | UFO, Lightning, Sunbeam, Police, Tornado, Skibidi, Xạ Thủ |
| **Feints** | Không có | 0-3 lượt nhấp nhả ngẫu nhiên |
| **Theme** | Neutral | 3 themes (Day/Night/Gloomy) |
| **Audio** | Không có | Web Audio API |
| **Speech** | Không có | Web Speech API |

### 1.2. Flow mới

```
LobbyView → [Chọn mode]
    ↓
[Spin Mode] → SpinViewV2 → [Server process]
    ↓
SpinResultPlayerIds được gán
    ↓
CaptainAssignView (như hiện tại)
    ↓
DraftArenaView (như hiện tại)
```

---

## 2. CẤU HÌNH SPIN (Mặc định: TRADITIONAL, hoặc NEW_V2)

### 2.1. RoomConfig mới

```typescript
// apps/shared/src/types.ts
export interface RoomConfig {
  // ... existing fields
  
  // Spin mode selection
  spinMode?: 'TRADITIONAL' | 'NEW_V2';
  
  // Event probabilities (sum = 1.0) — mọi key đều optional vì phòng cũ chỉ có 5 sự kiện
  eventProbabilities?: Partial<Record<PickEventType, number>>;
  
  // Theme
  spinTheme?: 'DAY' | 'NIGHT' | 'GLOOMY';
  
  // Feint settings
  maxFeints?: number;   // 0-3
}
```

### 2.2. Admin Dashboard - Cấu hình mặc định

```typescript
// AdminService - cập nhật
export class AdminService {
  // Save event probabilities to DB
  public async saveSpinConfig(config: SpinConfig): Promise<void> {
    await mongoStore.saveSpinConfig(config);
  }
  
  // Get default spin config
  public async getSpinConfig(): Promise<SpinConfig> {
    return await mongoStore.getSpinConfig() || DEFAULT_SPIN_CONFIG;
  }
}

const DEFAULT_SPIN_CONFIG: SpinConfig = {
  eventProbabilities: DEFAULT_SPIN_EVENT_PROBABILITIES, // ufo .50, skibidi .12, lightning .10,
  //                                                        sunbeam .08, police .08, tornado .07, hunter .05
  defaultSpinMode: 'TRADITIONAL',
  defaultTheme: 'DAY'
};
```

### 2.3. LobbyView UI

```typescript
// Trong phần cấu hình phòng
<div>
  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
    Chế độ quay người vào Top (Spin Mode)
  </label>
  <div className="grid grid-cols-2 gap-2">
    <button
      onClick={() => handleUpdateConfig("spinMode", "TRADITIONAL")}
      className={`p-3 rounded-xl border text-left transition-all ${
        config.spinMode === "TRADITIONAL"
          ? "bg-brand-500/10 border-brand-500 text-white"
          : "bg-slate-950 border-slate-800 text-slate-400"
      }`}
    >
      <div className="text-xs font-bold text-white flex items-center gap-1.5">
        <Sparkles className="w-3.5 h-3.5 text-purple-400" /> Truyền thống
      </div>
      <p className="text-[11px] text-slate-400 mt-1">
        Quay ngẫu nhiên nhanh, không có hiệu ứng
      </p>
    </button>

    <button
      onClick={() => handleUpdateConfig("spinMode", "NEW_V2")}
      className={`p-3 rounded-xl border text-left transition-all ${
        config.spinMode === "NEW_V2"
          ? "bg-emerald-500/10 border-emerald-500 text-white"
          : "bg-slate-950 border-slate-800 text-slate-400"
      }`}
    >
      <div className="text-xs font-bold text-white flex items-center gap-1.5">
        <UFOIcon className="w-3.5 h-3.5 text-emerald-400" /> UFO & Events
      </div>
      <p className="text-[11px] text-slate-400 mt-1">
        Quay có hiệu ứng UFO, Sét, Lốc xoáy...
      </p>
    </button>
  </div>
</div>
```

---

## 3. SERVER-SIDE PROCESSING

### 3.1. SpinEngineService

```typescript
// apps/server/src/services/spinEngineService.ts
export class SpinEngineService {
  
  // Main spin logic - ALL logic on server
  public async startSpin(
    roomCode: string,
    hostPlayerId: string,
    participantIds: string[],
    config: RoomConfig
  ): Promise<{ spinResult: SpinResult; event: PickEvent }> {
    
    const room = this.roomStore.getRoom(roomCode);
    
    // 1. Validate participants
    const validParticipants = room.allPlayers.filter(p => 
      participantIds.includes(p.id)
    );
    
    // 2. Filter sure pick / sure not pick
    const surePickIds = validParticipants
      .filter(p => p.isSurePick)
      .map(p => p.id);
    
    const sureNotPickIds = validParticipants
      .filter(p => !p.isSurePick) // Logic chưa có trường này, có thể thêm
      .map(p => p.id);
    
    // 3. Calculate final pool
    let finalPool = [...validParticipants];
    
    // Ensure sure pick is in pool (if any)
    if (surePickIds.length > 0) {
      finalPool = finalPool.filter(p => surePickIds.includes(p.id));
    }
    
    // 4. Roll event with probabilities
    const event = this.rollEvent(config);
    
    // 5. Select winners using Fisher-Yates
    const maxPlayers = config.maxPlayers || 8;
    const winners = this.selectWinners(finalPool, maxPlayers);
    
    // 6. Generate feints
    const feints = this.generateFeints(winners[0], finalPool, config);
    
    // 7. Build spin result
    const spinResult: SpinResult = {
      winnerIds: winners.map(w => w.id),
      event: event.type,
      feints: feints,
      theme: config.spinTheme || 'DAY'
    };
    
    return { spinResult, event };
  }
  
  // Roll event based on probabilities
  private rollEvent(config: RoomConfig): PickEvent {
    const probs = config.eventProbabilities || DEFAULT_EVENT_PROBS;
    const roll = Math.random();
    
    let cumulative = 0;
    for (const [eventType, prob] of Object.entries(probs)) {
      cumulative += prob;
      if (roll < cumulative) {
        return { type: eventType as PickEventType, prob };
      }
    }
    
    return { type: 'ufo', prob: probs.ufo };
  }
  
  // Generate feints (0-3 random attempts)
  private generateFeints(winner: Player, pool: Player[], config: RoomConfig): Feint[] {
    const maxFeints = config.maxFeints ?? 2;
    const feintCount = Math.floor(Math.random() * (maxFeints + 1));
    
    const feints: Feint[] = [];
    
    // 45% chance to tease winner early (plot twist)
    const willTeaseWinner = feintCount >= 1 && Math.random() < 0.45;
    
    for (let i = 0; i < feintCount; i++) {
      let target: Player;
      
      if (willTeaseWinner && i === 0) {
        target = winner;
      } else {
        const decoys = pool.filter(p => p.id !== winner.id);
        const decoyIdx = Math.floor(Math.random() * decoys.length);
        target = decoys[decoyIdx];
      }
      
      feints.push({
        targetId: target.id,
        timestamp: Date.now() + i * 1000, // 1 second per feint
        isPlotTwist: willTeaseWinner && i === 0
      });
    }
    
    return feints;
  }
  
  // Select winners using Fisher-Yates
  private selectWinners(pool: Player[], count: number): Player[] {
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    return shuffled.slice(0, count);
  }
}
```

### 3.2. SpinResult Interface

```typescript
// apps/shared/src/types.ts
export interface PickEvent {
  type: PickEventType;
  prob: number;
  durationMs: number;
}

export interface Feint {
  targetId: string;
  timestamp: number;
  isPlotTwist: boolean;
}

export interface SpinResult {
  winnerIds: string[];
  event: PickEventType;
  feints: Feint[];
  theme: 'DAY' | 'NIGHT' | 'GLOOMY';
}

export interface RoomState {
  // ... existing fields
  
  // Spin state (during spin)
  spinState?: {
    status: 'INIT' | 'RUNNING' | 'FINISHED';
    startTimeMs: number;
    spinResult?: SpinResult;
  };
}
```

### 3.3. Socket Events

```typescript
// events.ts - ClientToServerEvents
interface ClientToServerEvents {
  // ... existing events

  START_SPIN_V2: (
    payload: {
      roomCode: string;
      participantIds?: string[];
    },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;

  // Host xác nhận animation đã chạy xong (server tự chốt theo timeline nếu không nhận được)
  COMPLETE_SPIN_V2_ANIMATION: (
    payload: { roomCode: string },
    callback?: (res: { success: boolean; error?: string }) => void
  ) => void;
}

// ServerToClientEvents
interface ServerToClientEvents {
  // Toàn bộ dữ liệu animation V2 nằm trong ROOM_STATE_UPDATE.spinState.spinResult
  // (event, feints, theme, winnerIds); client tự chạy timeline SPIN_V2_TIMELINE.
  ROOM_STATE_UPDATE: (payload: { state: RoomState }) => void;

  // Phát sau khi server chốt spin (cả TRADITIONAL và NEW_V2)
  SPIN_RESULT: (payload: { topPlayers: Player[]; nextStep: 'HOST_ASSIGN' | 'RANDOM_CAPTAINS' }) => void;
  CAPTAINS_ASSIGNED: (payload: { captains: CaptainInfo[]; draftReady: boolean }) => void;
}
```

---

## 4. CLIENT-SIDE COMPONENT

### 4.1. SpinEventView.tsx

```typescript
// apps/web/src/components/SpinEventView.tsx
export const SpinEventView: React.FC = () => {
  const { roomState } = useRoomStore();
  const spinState = roomState?.spinState;
  
  const [feintIndex, setFeintIndex] = useState(0);
  const [abducting, setAbducting] = useState(false);
  
  // Load event config from server
  useEffect(() => {
    if (spinState?.spinResult) {
      // Initialize event with feints
      const { event, feints, theme } = spinState.spinResult;
      initEvent(event, feints, theme);
    }
  }, [spinState]);
  
  // Process feints
  useEffect(() => {
    if (feintIndex < spinState?.spinResult?.feints.length) {
      const timeout = setTimeout(() => {
        processNextFeint();
      }, 1500); // 1.5 seconds between feints
      return () => clearTimeout(timeout);
    }
  }, [feintIndex]);
  
  const processNextFeint = () => {
    const feints = spinState?.spinResult?.feints || [];
    const feint = feints[feintIndex];
    
    // Show feint animation
    setAbducting(true);
    
    // Wait for abduction
    setTimeout(() => {
      setAbducting(false);
      setFeintIndex(prev => prev + 1);
    }, 1000);
  };
  
  return (
    <div className={`spin-event-container theme-${spinState?.spinResult?.theme}`}>
      {/* Background Theme */}
      <div className="spin-background">
        {spinState?.spinResult?.theme === 'GLOOMY' && <StormClouds />}
        {spinState?.spinResult?.theme === 'NIGHT' && <NightSky />}
        <Characters />
      </div>
      
      {/* Event Overlay */}
      {abducting && (
        <EventAnimation 
          type={spinState?.spinResult?.event} 
          targetId={feints[feintIndex]?.targetId}
        />
      )}
      
      {/* Status */}
      <div className="spin-status">
        <h2>Đang chọn người...</h2>
        <div className="feint-indicator">
          {feints.map((_, idx) => (
            <div 
              key={idx} 
              className={`feint-dot ${idx < feintIndex ? 'done' : idx === feintIndex ? 'active' : ''}`}
            />
          ))}
        </div>
      </div>
    </div>
  );
};

const EventAnimation: React.FC<{ type: PickEventType; targetId: string }> = ({ type, targetId }) => {
  switch (type) {
    case 'ufo':
      return <UFOEffect targetId={targetId} />;
    case 'lightning':
      return <LightningEffect targetId={targetId} />;
    case 'sunbeam':
      return <SunbeamEffect targetId={targetId} />;
    case 'police':
      return <PoliceEffect targetId={targetId} />;
    case 'tornado':
      return <TornadoEffect targetId={targetId} />;
    default:
      return null;
  }
};
```

---

## 5. THEMES

### 5.1. Theme Config

```typescript
// Theme constants
export const THEMES = {
  DAY: {
    background: 'linear-gradient(to bottom, #87CEEB, #E0F7FA)',
    textColor: '#1a202c',
    ufoColor: '#fbbf24',
    lightningColor: '#facc15',
    sunbeamColor: '#f59e0b',
    policeColor: '#3b82f6',
    tornadoColor: '#2dd4bf'
  },
  NIGHT: {
    background: 'linear-gradient(to bottom, #1e3a8a, #0f172a)',
    textColor: '#e2e8f0',
    ufoColor: '#a855f7',
    lightningColor: '#eab308',
    sunbeamColor: '#f59e0b',
    policeColor: '#3b82f6',
    tornadoColor: '#67e8f9'
  },
  GLOOMY: {
    background: 'linear-gradient(to bottom, #4a0404, #1c1917)',
    textColor: '#9ca3af',
    ufoColor: '#dc2626',
    lightningColor: '#ef4444',
    sunbeamColor: '#7c2d12',
    policeColor: '#ef4444',
    tornadoColor: '#a855f7'
  }
};
```

---

## 6. AUDIO & SPEECH SYNTHESIS

### 6.1. SoundManager

```typescript
// apps/web/src/utils/soundManager.ts
export class SoundManager {
  private ctx: AudioContext | null = null;
  
  public playEventSound(event: PickEventType, subtype?: string) {
    // Implementation as per New spin method.md
    // See section 4.2 for full sound synthesis
  }
  
  public speakWinnerNames(names: string[]) {
    // Web Speech API implementation
  }
}

export const soundManager = new SoundManager();
```

---

## 7. ADMIN DASHBOARD

### 7.1. Spin Configuration Tab

```typescript
// AdminView.tsx
<div className="admin-tab">
  <h3>Cấu hình Spin Method V2</h3>
  
  {/* Event Probabilities */}
  <div className="prob-config">
    <label>Phân phối xác suất sự kiện</label>
    <input 
      type="number" 
      step="0.01"
      value={config.eventProbabilities.ufo}
      onChange={e => updateProb('ufo', parseFloat(e.target.value))}
    />
    {/* ... similar for other events */}
  </div>
  
  {/* Default Settings */}
  <div className="default-config">
    <label>Chế độ mặc định</label>
    <select value={config.defaultSpinMode}>
      <option value="TRADITIONAL">TRADITIONAL</option>
      <option value="NEW_V2">NEW_V2</option>
    </select>
    
    <label>Theme mặc định</label>
    <select value={config.defaultTheme}>
      <option value="DAY">Ngày</option>
      <option value="NIGHT">Đêm</option>
      <option value="GLOOMY">Âm u</option>
    </select>
  </div>
  
  <button onClick={saveConfig}>Lưu cấu hình</button>
</div>
```

---

## 8. MÓNG MẢNG CƠ SỞ DỮ LIỆU

### 8.1. SpinConfig Collection

```typescript
// apps/server/src/models/SpinConfig.model.ts (mô phỏng theo bản đã triển khai)
export interface ISpinConfig extends Document {
  key: string;                       // 'default'
  eventProbabilities: {
    ufo: number;
    lightning: number;
    sunbeam: number;
    police: number;
    tornado: number;
    skibidi?: number;                // thêm sau này -> không required, có default khi ghi
    hunter?: number;
  };
  defaultSpinMode: 'TRADITIONAL' | 'NEW_V2';
  defaultTheme: 'DAY' | 'NIGHT' | 'GLOOMY';
  selectionHistoryWindow: number;    // 1..20
  selectionFullWindowPolicy: 'ALLOW' | 'REST';
  selectionWeights?: number[];       // % theo k=1..N, admin chỉnh được (2026-11-17); thiếu → sinh từ 0.65^k, sàn 15%
  selectionZeroGuarantee?: boolean;  // bật: k=0 được ưu tiên cứng vào Top (default false)
}
```

Bản ghi cũ (5 key) không cần migration: `spinConfigService.hydrate` đọc DB rồi đưa qua
`normalizeEventProbabilities`, nên cache trong RAM luôn đủ 7 key và tổng bằng 1.0.

---

## 9. TRÌNH TỰ TRIỂN KHAI

### Phase 1: Server Backend (Ưu tiên cao)
1. [ ] Tạo `SpinEngineService`
2. [ ] Implement `startSpinV2` logic
3. [ ] Tạo socket events mới
4. [ ] Update roomService để dùng spin engine mới
5. [ ] Test spin logic trên server

### Phase 2: Client UI (Ưu tiên cao)
1. [ ] Tạo `SpinEventView.tsx` với 3 themes
2. [ ] Implement event animations (UFO, Lightning, etc.)
3. [ ] Tích hợp soundManager
4. [ ] Test hiệu ứng trên client

### Phase 3: Admin Dashboard
1. [ ] Thêm tab Cấu hình Spin vào AdminView
2. [ ] Tạo UI edit event probabilities
3. [ ] Lưu config vào DB
4. [ ] Test admin chỉnh sửa

### Phase 4: Integration Testing
1. [ ] Test full flow từ LobbyView đến SpinEventView
2. [ ] Test đồng bộ giữa client và server
3. [ ] Test themes
4. [ ] Test feints và plot twists

---

## 10. LƯU Ý QUAN TRỌNG

### Server-side là trung tâm
- **Tất cả logic**: chọn người, roll event, generate feints đều xử lý ở server
- **Client chỉ render**: nhận dữ liệu từ server và hiển thị
- **Đảm bảo đồng bộ**: toàn bộ màn hình đều cùng trạng thái

### Performance
- Animation dùng CSS keyframes (không React state)
- Audio dùng Web Audio API (zero-asset)
- Speech dùng Web Speech API (built-in)

### Security
- Server validate participant IDs
- Server validate event probabilities sum = 1.0
- Host có quyền start spin
- Players không thể modify results

---

## 11. SO SÁNH VỚI PLANNING FILE

### Trong PLANNING_NEW_FEATURES.md
- Tính năng "Reroll Clan/Hệ" vẫn giữ nguyên
- Spin method mới là **thay thế SpinView**, không phải thay thế Clan Reroll
- Hai tính năng độc lập, có thể chạy song song

### Về Duck Race (tài liệu kế hoạch đã bỏ)

Hai bản kế hoạch Duck Race đã được xóa khỏi repo vì chưa có code và chưa nằm trong phạm vi. Ý tưởng vẫn còn giá trị tham khảo:
- Duck Race là **thay thế SpinView** giống New Spin Method V2
- Chọn giữa Duck Race OR New Spin Method V2, không làm cả hai cùng lúc

```
LobbyView
    ↓
[Chọn chế độ quay]
    ├─→ TRADITIONAL → SpinView (hiện tại)
    ├─→ DUCK_RACE → (chưa triển khai)
    └─→ NEW_V2 → SpinEventView (tài liệu này)
    ↓
SpinResultPlayerIds được gán
    ↓
CaptainAssignView (như hiện tại)
    ↓
DraftArenaView (như hiện tại)
```
