# Kế Hoạch Tính Năng Mới - BanPick AutoChess

## Tổng quan
Tài liệu này mô tả chi tiết các tính năng mới cần triển khai, được sắp xếp theo thứ tự ưu tiên.

---

## 📋 Bảng Ưu Tiên Tổng Thể

| # | Tính năng | Ưu tiên | Mô tả ngắn |
|---|-----------|--------|------------|
| 1 | **Sure Pick cho Host** | CAO | Host có nút chọn chắc chắn cho người chơi vào Top |
| 2 | **Chat System** | CAO | Chat chit khi đang pick (text runner) |
| 3 | **Reroll Clan/Hệ** | TRUNG BÌNH | Tự động roll clan sau khi chọn đội |
| 4 | **Lịch sử trận đấu** | TRUNG BÌNH | Xem lại lịch sử trận đấu đã chơi |

---

## 1. ✅ Sure Pick cho Host (Ưu tiên: CAO)

### Mô tả
Hiện tại `isSurePick` đã có, nhưng chỉ Host có thể set. Cần bổ sung UI để Host dễ dàng chọn "Sure Pick" cho người chơi.

### Chi tiết

#### A. Cấu trúc dữ liệu (đã có)
```typescript
// Player interface - đã có là đủ
interface Player {
  isSurePick?: boolean; // true: Người này chắc chắn được chọn vào Top
}
```

#### B. UI Changes
##### 1. LobbyView - Sure Pick Toggle
- Hiển thị icon Sure Pick bên cạnh mỗi người chơi
- Sure Pick Icon: `CircleCheck` (màu emerald khi active)
- Hover tooltip: "Chọn chắc chắn vào Top"

##### 2. SpinView - Hiển thị Sure Pick
- Sure Pick players có badge đặc biệt
- Sure Pick badge: `bg-emerald-500/20 text-emerald-400` + icon ✅

#### C. Logic
- `isSurePick = true` → người chơi nằm ở đầu danh sách sau Spin
- Nếu không đủ `maxPlayers`, Sure Pick sẽ được giữ lại
- `handleStartSpin()` cần ưu tiên Sure Pick players

#### D. Socket Events (đã có)
```typescript
// UPDATE_PLAYER_PROFILE - đã có surePick field
UPDATE_PLAYER_PROFILE: {
  roomCode: string;
  playerId: string;
  surePick?: boolean;
}
```

#### E. Priority Tasks
1. [x] Thêm Sure Pick icon vào LobbyView (bên cạnh name)
2. [x] Hiển thị Sure Pick badge trên SpinView
3. [x] Ensure Sure Pick logic hoạt động đúng trong Spin

---

## 2. 💬 Chat System - Text Runner (Ưu tiên: CAO)

### Mô tả
Hiển thị tin nhắn chạy trên màn hình khi đang trong vòng Draft. Có thể điều chỉnh:
- Nội dung tin nhắn
- Tốc độ chạy
- Độ mờ (opacity)

### Chi tiết

#### A. Data Structure
```typescript
// apps/shared/src/types.ts
export interface ChatConfig {
  enabled: boolean;           // Bật/tắt chat
  message: string;            // Nội dung tin nhắn
  speed: number;              // Tốc độ (ms/px)
  opacity: number;            // Độ mờ (0-1)
  color: string;              // Màu chữ (hex)
}

export interface RoomConfig {
  // ... existing fields
  chatConfig?: ChatConfig;
}
```

#### B. Component: ChatRunner
```typescript
// apps/web/src/components/ChatRunner.tsx
export const ChatRunner: React.FC = () => {
  const { roomState } = useRoomStore();
  const config = roomState.config.chatConfig;
  
  // Tính toán vị trí dựa trên speed
  // Vị trí = (Date.now() / speed) % (containerWidth + textWidth)
  
  return (
    <div className="fixed top-0 left-0 w-full overflow-hidden z-50">
      <div 
        className="whitespace-nowrap"
        style={{
          animation: `runner ${config.speed}ms linear infinite`,
          opacity: config.opacity,
          color: config.color || '#ffffff'
        }}
      >
        {config.message}
      </div>
    </div>
  );
};
```

#### C. Host Controls (LobbyView hoặc DraftArenaView)
```typescript
// Button để mở chat config modal
<button onClick={() => setShowingChatConfig(true)}>
  <MessageSquare className="w-5 h-5" />
</button>

// Modal Configuration
<div className="chat-config-modal">
  <input 
    placeholder="Nhập tin nhắn..."
    value={message}
    onChange={e => setMessage(e.target.value)}
  />
  
  <input 
    type="range"
    min="50"
    max="5000"
    value={speed}
    onChange={e => setSpeed(Number(e.target.value))}
  />
  <span>Tốc độ: {speed}ms</span>
  
  <input 
    type="range"
    min="0.1"
    max="1"
    step="0.1"
    value={opacity}
    onChange={e => setOpacity(Number(e.target.value))}
  />
  <span>Độ mờ: {opacity}</span>
  
  <button onClick={saveConfig}>Lưu</button>
</div>
```

#### D. Server Logic
```typescript
// RoomService - updateConfig
public updateConfig(roomCode: string, hostPlayerId: string, partialConfig: Partial<RoomConfig>): RoomState {
  const room = this.roomStore.getRoom(roomCode);
  
  if (partialConfig.chatConfig) {
    room.config.chatConfig = {
      ...room.config.chatConfig,
      ...partialConfig.chatConfig
    };
  }
  
  this.roomStore.saveRoom(room);
  return room;
}
```

#### E. Priority Tasks
1. [x] Tạo `ChatRunner` component
2. [x] Thêm `chatConfig` vào `RoomConfig`
3. [x] Tạo modal config cho Host
4. [x] Save config vào RoomState
5. [x] Apply CSS animation

---

## 3. 🎮 Reroll Clan/Hệ (Ưu tiên: TRUNG BÌNH)

### Mô tả
Sau khi chọn đội xong, Host có thể roll clan/hệ cho **cả 2 đội cùng lúc**. Mỗi lần roll sẽ hiển thị 3 tộc/hệ

### Chi tiết

#### A. Data Structure
```typescript
// apps/shared/src/types.ts
export interface Clan {
  id: string;
  name: string;
  image: string;      // URL hoặc data URL
  description?: string;
}

export interface ClanRollResult {
  rollNumber: number;  // 1, 2, hoặc 3
  team1ClanId: string;
  team2ClanId: string;
  rolledAt: number;
}

export interface MatchSummary {
  // ... existing fields
  clanResults?: ClanRollResult[];
  clanPool?: Clan[];   // Danh sách clan sẵn có
}
```

#### B. JSON Data (do user tạo)
```json
// assets/clans.json
[
  {
    "id": "fire_wolf",
    "name": "Báo Lửa",
    "image": "https://example.com/fire_wolf.png",
    "description": "Sức mạnh hủy diệt"
  },
  {
    "id": "water_whale",
    "name": "Cá Voi Nước",
    "image": "https://example.com/water_whale.png",
    "description": "Khả năng phòng thủ cao"
  },
  {
    "id": "wind_eagle",
    "name": "Đại Bàng Gió",
    "image": "https://example.com/wind_eagle.png",
    "description": "Tốc độ và sự tinh tế"
  },
  {
    "id": "earth_tiger",
    "name": "Hổ Đất",
    "image": "https://example.com/earth_tiger.png",
    "description": "Sức mạnh bền bỉ"
  },
  {
    "id": "lightning_bear",
    "name": "Gấu Sét",
    "image": "https://example.com/lightning_bear.png",
    "description": "Sức mạnh điện năng"
  },
  // ... thêm clan khác
]
```

#### C. Component: ClanRerollView
```typescript
// apps/web/src/components/ClanRerollView.tsx
export const ClanRerollView: React.FC = () => {
  const { roomState, currentRole } = useRoomStore();
  const isHost = currentRole === 'HOST';
  
  const [currentRoll, setCurrentRoll] = useState(1);
  const [rolledClans, setRolledClans] = useState<{team1: Clan[]; team2: Clan[]} | null>(null);
  const [selectedClans, setSelectedClans] = useState<{team1: string; team2: string} | null>(null);
  const [finished, setFinished] = useState(false);

  // Load clan pool từ JSON
  const clanPool: Clan[] = useMemo(() => {
    return [
      { id: 'fire_wolf', name: 'Báo Lửa', image: '/clans/fire_wolf.png', description: 'Sức mạnh hủy diệt' },
      { id: 'water_whale', name: 'Cá Voi Nước', image: '/clans/water_whale.png', description: 'Khả năng phòng thủ cao' },
      { id: 'wind_eagle', name: 'Đại Bàng Gió', image: '/clans/wind_eagle.png', description: 'Tốc độ và sự tinh tế' },
      { id: 'earth_tiger', name: 'Hổ Đất', image: '/clans/earth_tiger.png', description: 'Sức mạnh bền bỉ' },
      { id: 'lightning_bear', name: 'Gấu Sét', image: '/clans/lightning_bear.png', description: 'Sức mạnh điện năng' },
    ];
  }, []);

  const handleRoll = () => {
    if (!isHost || finished) return;
    
    // Roll 3 clan cho cả 2 đội
    const shuffled = [...clanPool].sort(() => Math.random() - 0.5);
    const team1Clans = shuffled.slice(0, 3);
    const team2Clans = shuffled.slice(3, 6);
    
    setRolledClans({
      team1: team1Clans,
      team2: team2Clans
    });
    setSelectedClans(null);
  };

  const handleSelectClan = (teamIndex: 1 | 2, clanId: string) => {
    setSelectedClans({
      team1: teamIndex === 1 ? clanId : selectedClans?.team1 || '',
      team2: teamIndex === 2 ? clanId : selectedClans?.team2 || '',
    });
  };

  const handleFinish = () => {
    if (!selectedClans || !rolledClans) return;
    
    // Save clan results
    const result: ClanRollResult = {
      rollNumber: currentRoll,
      team1ClanId: selectedClans.team1,
      team2ClanId: selectedClans.team2,
      rolledAt: Date.now()
    };
    
    // Gửi kết quả lên server
    socket.emit('FINISH_CLAN_REROLL', {
      roomCode: roomState.code,
      result: result
    }, () => {
      setFinished(true);
    });
  };

  // Check if both teams selected
  const canFinish = selectedClans && selectedClans.team1 && selectedClans.team2;

  return (
    <div className="clan-reroll-container">
      <div className="clan-header">
        <h2>🎲 Reroll Clan/Hệ</h2>
        {isHost && !finished && (
          <button 
            onClick={handleRoll} 
            disabled={!!rolledClans}
          >
            Roll Clan (Đợt {currentRoll})
          </button>
        )}
      </div>
      
      {rolledClans ? (
        <div className="clan-selection-grid">
          {/* Team 1 Clans */}
          <div className="team-section">
            <h3>🔵 {roomState.config.team1Name}</h3>
            <div className="clan-cards">
              {rolledClans.team1.map(clan => (
                <ClanCard 
                  key={clan.id} 
                  clan={clan} 
                  selected={selectedClans?.team1 === clan.id}
                  onSelect={() => handleSelectClan(1, clan.id)}
                />
              ))}
            </div>
          </div>
          
          {/* VS Divider */}
          <div className="vs-divider">
            <span>VS</span>
          </div>
          
          {/* Team 2 Clans */}
          <div className="team-section">
            <h3>🔴 {roomState.config.team2Name}</h3>
            <div className="clan-cards">
              {rolledClans.team2.map(clan => (
                <ClanCard 
                  key={clan.id} 
                  clan={clan} 
                  selected={selectedClans?.team2 === clan.id}
                  onSelect={() => handleSelectClan(2, clan.id)}
                />
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="clan-placeholder">
          <p>Chọn clan để bắt đầu...</p>
        </div>
      )}
      
      {/* Selected Clans Preview */}
      {selectedClans && (
        <div className="clan-preview">
          <div className="preview-team">
            <span>🔵 {roomState.config.team1Name}</span>
            <ClanResult clanId={selectedClans.team1} />
          </div>
          <div className="preview-team">
            <span>🔴 {roomState.config.team2Name}</span>
            <ClanResult clanId={selectedClans.team2} />
          </div>
        </div>
      )}
      
      {/* Action Buttons */}
      {isHost && !finished && rolledClans && (
        <div className="clan-actions">
          {canFinish ? (
            <button onClick={handleFinish} className="btn-finish">
              Hoàn tất
            </button>
          ) : (
            <span className="warning">Vui lòng chọn clan cho cả 2 đội</span>
          )}
        </div>
      )}
    </div>
  );
};

const ClanCard: React.FC<{ 
  clan: Clan; 
  selected?: boolean;
  onSelect?: () => void 
}> = ({ clan, selected, onSelect }) => {
  return (
    <div 
      className={`clan-card ${selected ? 'selected' : ''}`}
      onClick={onSelect}
    >
      <img src={clan.image} alt={clan.name} />
      <h4>{clan.name}</h4>
      <p>{clan.description}</p>
      {selected && <div className="checkmark">✓</div>}
    </div>
  );
};

const ClanResult: React.FC<{ clanId: string }> = ({ clanId }) => {
  const clan = useMemo(() => {
    // Find clan from pool
    const pool = [
      { id: 'fire_wolf', name: 'Báo Lửa', image: '/clans/fire_wolf.png' },
      { id: 'water_whale', name: 'Cá Voi Nước', image: '/clans/water_whale.png' },
      { id: 'wind_eagle', name: 'Đại Bàng Gió', image: '/clans/wind_eagle.png' },
      { id: 'earth_tiger', name: 'Hổ Đất', image: '/clans/earth_tiger.png' },
      { id: 'lightning_bear', name: 'Gấu Sét', image: '/clans/lightning_bear.png' },
    ];
    return pool.find(c => c.id === clanId) || { id: clanId, name: 'Unknown', image: '/clans/unknown.png' };
  }, [clanId]);

  return (
    <div className="clan-result-badge">
      <img src={clan.image} alt={clan.name} className="clan-icon" />
      <span>{clan.name}</span>
    </div>
  );
};
```

#### D. UI Flow
```
DraftArenaView (khi finished)
    ↓
[Finish Button]
    ↓
[Clan Reroll View]
    ↓
Host bấm "Roll Clan"
    ↓
Hiển thị 3 clan cho Team 1 + 3 clan cho Team 2
    ↓
Host chọn 1 clan cho Team 1 và 1 clan cho Team 2
    ↓
[Hoàn tất]
    ↓
Lưu kết quả vào matchSummary.clanResults
```

#### E. Show/Hide Logic
```typescript
// SummaryView - Sau khi finished
const isHost = currentRole === 'HOST';
const clanResults = roomState.matchSummary?.clanResults;

if (!clanResults) {
  // Chưa có clan results - Host sees ClanRerollView, Players see placeholder
  return isHost ? <ClanRerollView /> : <ClanHiddenState />;
}

// Đã có clan results - Hiển thị cho tất cả
return <ClanResultsView clanResults={clanResults} />;
```

#### F. Save to DB
```typescript
// events.ts
interface ClientToServerEvents {
  // ... existing events
  FINISH_CLAN_REROLL: (
    payload: { roomCode: string; result: ClanRollResult },
    callback?: (res: { success: boolean }) => void
  ) => void;
}

// RoomService
public finishClanReroll(roomCode: string, hostPlayerId: string, result: ClanRollResult): RoomState {
  const room = this.roomStore.getRoom(roomCode);
  
  if (!room.matchSummary) {
    throw new Error('Không tìm thấy match summary');
  }
  
  // Initialize clanResults if not exists
  if (!room.matchSummary.clanResults) {
    room.matchSummary.clanResults = [];
  }
  
  room.matchSummary.clanResults.push(result);
  
  this.roomStore.saveRoom(room);
  mongoStore.saveRoomWhenFinished(room);
  
  return room;
}
```

#### G. Priority Tasks
1. [x] Tạo JSON clans (do user cung cấp)
2. [x] Tạo `ClanRerollView` component với UI roll chung
3. [x] Update `ClanRollResult` type (1 kết quả cho cả 2 đội)
4. [x] Host-only logic (hide từ players trong khi chọn)
5. [x] Save clan results to DB


---

## 4. 📜 Lịch sử trận đấu (Ưu tiên: TRUNG BÌNH)

### Mô tả
Màn hình hiển thị danh sách trận đấu đã chơi. Khi click vào trận đấu sẽ hiển thị lại:
- Danh sách người chơi trong phòng
- Thống kê 2 đội
- Danh sách roll clan (nếu có)

### Chi tiết

#### A. Database Schema (RoomRepository)
```typescript
// repositories/RoomRepository.ts
export interface FinishedRoomDoc {
  _id: string;
  code: string;
  hostId: string;
  hostDisplayName: string;
  
  // Players
  allPlayers: {
    id: string;
    displayName: string;
    score: number;
    avatarUrl?: string;
    isCaptain?: boolean;
    teamId?: string;
  }[];
  
  // Teams
  teams: {
    teamIndex: number;
    name: string;
    captainId: string;
    totalScore: number;
    players: string[];  // playerId list
  }[];
  
  // Clan results
  clanResults?: {
    teamIndex: number;
    clanId: string;
    rollNumber: number;
  }[];
  
  // Match summary
  summary: {
    scoreDiff: number;
    balanceTier: 'FAIR' | 'BALANCED' | 'SKILL_GAP';
    finishedAt: number;
  };
  
  createdAt: number;
}
```

#### B. API Endpoint
```typescript
// roomRoutes.ts
roomRouter.get('/history', async (req, res) => {
  try {
    const rooms = await mongoStore.getAllFinishedRooms();
    
    // Format response
    const formatted = rooms.map(r => ({
      id: r._id,
      code: r.code,
      hostDisplayName: r.hostDisplayName,
      finishedAt: r.summary.finishedAt,
      scoreDiff: r.summary.scoreDiff,
      balanceTier: r.summary.balanceTier,
      team1Name: r.teams.find(t => t.teamIndex === 1)?.name,
      team2Name: r.teams.find(t => t.teamIndex === 2)?.name
    }));
    
    return res.json({ rooms: formatted });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

roomRouter.get('/history/:roomId', async (req, res) => {
  try {
    const room = await mongoStore.getRoomById(req.params.roomId);
    return res.json({ room });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});
```

#### C. Component: HistoryView
```typescript
// apps/web/src/views/HistoryView.tsx
export const HistoryView: React.FC = () => {
  const [history, setHistory] = useState<FinishedRoom[]>([]);
  const [selectedRoom, setSelectedRoom] = useState<FinishedRoom | null>(null);

  useEffect(() => {
    fetch('/api/rooms/history')
      .then(res => res.json())
      .then(data => setHistory(data.rooms));
  }, []);

  const handleRoomClick = (roomId: string) => {
    fetch(`/api/rooms/history/${roomId}`)
      .then(res => res.json())
      .then(data => setSelectedRoom(data.room));
  };

  return (
    <div className="history-view">
      <h2>📋 Lịch sử trận đấu</h2>
      
      <div className="history-list">
        {history.map(room => (
          <div 
            key={room.id} 
            className="history-item"
            onClick={() => handleRoomClick(room.id)}
          >
            <div className="history-header">
              <span> Phòng {room.code} </span>
              <span> {new Date(room.finishedAt).toLocaleDateString()} </span>
            </div>
            <div className="history-summary">
              {room.team1Name} vs {room.team2Name}
              <span> | {room.scoreDiff} MMR diff</span>
            </div>
          </div>
        ))}
      </div>

      {selectedRoom && (
        <RoomDetailModal 
          room={selectedRoom}
          onClose={() => setSelectedRoom(null)}
        />
      )}
    </div>
  );
};
```

#### D. Room Detail Modal
```typescript
// apps/web/src/components/RoomDetailModal.tsx
export const RoomDetailModal: React.FC<{ room: FinishedRoom; onClose: () => void }> = ({ room, onClose }) => {
  const team1 = room.teams.find(t => t.teamIndex === 1);
  const team2 = room.teams.find(t => t.teamIndex === 2);
  const clanResults = room.clanResults || [];

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={e => e.stopPropagation()}>
        <h2> Chi tiết phòng {room.code} </h2>
        
        {/* Teams Stats */}
        <div className="teams-compare">
          <TeamStats team={team1} />
          <TeamStats team={team2} />
        </div>
        
        {/* Clan Results */}
        {clanResults.length > 0 && (
          <div className="clan-results">
            <h3> Clan Results: </h3>
            <div className="clan-grid">
              {clanResults.map((cr, i) => (
                <ClanResultCard key={i} result={cr} />
              ))}
            </div>
          </div>
        )}
        
        {/* All Players */}
        <div className="all-players">
          <h3> Tất cả người chơi: </h3>
          <div className="player-grid">
            {room.allPlayers.map(player => (
              <PlayerCard key={player.id} player={player} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
```

#### E. Priority Tasks
1. [x] Update RoomRepository để lưu clan results
2. [x] Create `/api/rooms/history` endpoint
3. [x] Create `HistoryView` component
4. [x] Create `RoomDetailModal` component
5. [x] Link từ Footer hoặc Header

---

## Trình tự triển khai đề xuất

### Phase 1: Sure Pick + Chat (Tuần 1)
- [x] Implement Sure Pick UI hoàn chỉnh
- [x] Implement Chat Runner component
- [x] Test Sure Pick trong Spin logic

### Phase 2: Clan Reroll (Tuần 2)
- [x] Tạo JSON clans
- [x] Implement ClanRerollView
- [x] Test Host-only mode
- [x] Save clan results to DB

### Phase 3: History (Tuần 3)
- [x] Update RoomRepository
- [x] Create HistoryView
- [x] Test view lịch sử trận đấu

---

## Ghi chú kỹ thuật

### Storage
- **Room Config**: lưu trong RoomState (memory)
- **Clan Results**: lưu vào `matchSummary.clanResults`
- **History**: lưu vào MongoDB (`finished_rooms` collection)

### Socket Events cần thêm
```typescript
// events.ts
interface ClientToServerEvents {
  // Clan reroll
  REROLL_CLAN: (payload: { roomCode: string; teamIndex: number }) => void;
  SELECT_CLAN: (payload: { roomCode: string; teamIndex: number; clanId: string }) => void;
}

interface ServerToClientEvents {
  CLAN_REROLL_RESULT: (payload: { teamIndex: number; clans: Clan[] }) => void;
  CLAN_SELECTED: (payload: { teamIndex: number; clanId: string }) => void;
}
```

### Performance
- Chat runner: dùng CSS animation, không dùng React state updates
- Clan roll: chỉ gửi kết quả khi host finish, không broadcast từng clan
- History: lazy load khi click vào
