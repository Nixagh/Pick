# TÀI LIỆU THIẾT KẾ KIẾN TRÚC FULLSTACK - HỆ THỐNG BAN/PICK REALTIME

> **Phiên bản:** 1.0.0  
> **Dựa trên đặc tả:** `overview.md`  
> **Mục tiêu:** Xây dựng hệ thống tổ chức giải đấu, bốc thăm người chơi, chọn đội trưởng và thực hiện vòng Ban/Pick (Snake Draft) theo thời gian thực (Realtime), đảm bảo độ trễ thấp, cân bằng chỉ số MMR và trải nghiệm người dùng mượt mà.

---

## 1. TỔNG QUAN KIẾN TRÚC HỆ THỐNG (SYSTEM ARCHITECTURE)

Hệ thống được thiết kế theo kiến trúc **Client - Server Event-Driven** thời gian thực, kết hợp giữa **In-Memory Cache (Redis)** cho các tương tác tức thời (độ trễ < 15ms) và **Relational Database (PostgreSQL)** để lưu trữ bền vững (persistence).

```
                           +----------------------------------------+
                           |       CLIENTS (Web / Mobile Web)       |
                           |   React / Next.js + Tailwind + Zustand |
                           +----------------------------------------+
                                    |                      |
                        HTTPS (REST API)        WSS (Socket.IO Events)
                                    |                      |
                                    v                      v
                           +----------------------------------------+
                           |         BACKEND API & WS GATEWAY       |
                           |       Node.js + NestJS / Fastify       |
                           |  (Socket.IO Server + JWT / Session)   |
                           +----------------------------------------+
                                    |                      |
                      Fast Read/Write State          Persistent Storage
                     Locks / Timers / PubSub         (Match History, ELO)
                                    |                      |
                                    v                      v
                       +-----------------------+  +-------------------+
                       |      REDIS (In-Memory)|  |   POSTGRESQL DB   |
                       | - Room State Cache    |  | - Users           |
                       | - Draft Timer / Locks |  | - Rooms           |
                       | - Socket.io Adapter   |  | - Match Records   |
                       +-----------------------+  +-------------------+
```

### Cấu trúc Dự án Đề xuất (Monorepo Turborepo hoặc Multi-package)

```
banpick-system/
├── apps/
│   ├── web/                     # Frontend Next.js / React Vite + TailwindCSS
│   │   ├── src/
│   │   │   ├── components/      # UI components (Lobby, Wheel, DraftArena, TeamCard)
│   │   │   ├── hooks/           # useSocket, useRoomState, useDraftTimer
│   │   │   ├── stores/          # Zustand store (roomStore, authStore)
│   │   │   └── pages/ (or app/) # Routes: /lobby, /room/[code]
│   └── server/                  # Backend NestJS / Express + Socket.IO
│       ├── src/
│       │   ├── modules/
│       │   │   ├── auth/        # Xác thực, guest session
│       │   │   ├── room/        # REST APIs tạo/quản lý phòng
│       │   │   ├── draft/       # Draft Engine, Snake Pattern logic
│       │   │   └── gateway/     # Socket.io RoomGateway & Event Handlers
│       │   ├── redis/           # Redis Service (Room state cache & lock)
│       │   └── prisma/          # Database schema & migrations
├── packages/
│   └── shared/                  # Chia sẻ Type, Zod Schema & Event Constants
│       ├── src/
│       │   ├── types.ts         # User, Room, Player, DraftState
│       │   ├── events.ts        # WS_CLIENT_EVENTS, WS_SERVER_EVENTS
│       │   └── schemas.ts       # Zod validation schema
├── package.json
└── README.md
```

---

## 2. STACK CÔNG NGHỆ (TECH STACK)

| Lớp (Layer) | Công nghệ đề xuất | Lý do lựa chọn |
| :--- | :--- | :--- |
| **Frontend** | **React (Next.js 14+ hoặc Vite) + TypeScript** | Tốc độ phát triển nhanh, SSR hoặc SPA mượt mà cho trải nghiệm phòng đấu realtime. |
| **UI & Styling** | **Tailwind CSS + shadcn/ui + Framer Motion** | Tạo hiệu ứng quay lồng/mở thẻ (card spin reveal), đếm ngược và animation đổi lượt sinh động. |
| **Realtime Client** | **Socket.io-client** | Tự động reconnect, fallback HTTP long-polling, heartbeat ping/pong ổn định. |
| **State Management** | **Zustand** | Siêu nhẹ, xử lý các bản tin socket update liên tục mà không gây re-render toàn app. |
| **Backend Engine** | **NestJS (Node.js) + TypeScript** | Cấu trúc module rõ ràng, tích hợp sẵn `@nestjs/websockets` (Socket.IO Adapter) chuyên nghiệp. |
| **Realtime & Queue**| **Socket.IO + Redis Adapter** | Hỗ trợ Rooms, Broadcasting và khả năng mở rộng scale đa instance server thông qua Redis Pub/Sub. |
| **In-Memory Cache** | **Redis (ioredis / Upstash)** | Lưu State máy trạng thái (Draft State), Timer đếm ngược và Redis Distributed Lock tránh duplicate pick. |
| **Database & ORM** | **PostgreSQL + Prisma ORM** | CSDL quan hệ chuẩn ACID, bảo toàn tính toàn vẹn dữ liệu cho điểm rank, lịch sử trận và hồ sơ người chơi. |

---

## 3. THIẾT KẾ CƠ SỞ DỮ LIỆU (DATABASE SCHEMA - PRISMA ORM)

```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

generator client {
  provider = "prisma-client-js"
}

enum RoomStatus {
  WAITING        // Phòng chờ, người chơi đang tham gia / thêm manual
  SPINNING       // Đang quay chọn top N người chơi
  CAPTAIN_PICK   // Host đang chỉ định Captain hoặc quay Captain
  DRAFTING       // Đang trong vòng chọn Snake Draft
  FINISHED       // Đã hoàn tất chia đội, tổng kết điểm
  ABORTED        // Phòng bị hủy bởi host
}

enum CaptainSelectionMethod {
  HOST_SELECT    // Host tự tay gán vai trò Captain
  RANDOM         // Hệ thống quay ngẫu nhiên từ Top N
}

enum PlayerStatus {
  IN_WAITING     // Đang trong phòng chờ
  IN_SPIN_RESULT // Đã trúng vào Top N người chơi
  CAPTAIN        // Được chọn làm Captain
  PICKED         // Đã được Captain chọn vào đội
  BENCH          // Không trúng Top N (dự bị / khán giả)
}

model User {
  id           String        @id @default(uuid())
  username     String        @unique
  displayName  String
  avatarUrl    String?
  rating       Float         @default(1000.0) // Điểm MMR/Rank
  totalMatches Int           @default(0)
  createdAt    DateTime      @default(now())
  updatedAt    DateTime      @updatedAt

  hostedRooms  Room[]        @relation("HostRooms")
  roomPlayers  RoomPlayer[]
}

model Room {
  id                     String                 @id @default(uuid())
  code                   String                 @unique @db.VarChar(8) // Mã 6-8 ký tự viết hoa
  hostId                 String
  host                   User                   @relation("HostRooms", fields: [hostId], references: [id])
  status                 RoomStatus             @default(WAITING)
  
  // Cấu hình phòng
  maxPlayers             Int                    @default(8)
  numCaptains            Int                    @default(2)
  captainSelectionMethod CaptainSelectionMethod @default(HOST_SELECT)
  draftPattern           Json                   @default("[1, 2, 1, 1, 1]") // Mảng số lượt chọn
  turnTimeout            Int                    @default(30) // Giây/lượt

  createdAt              DateTime               @default(now())
  updatedAt              DateTime               @updatedAt

  players                RoomPlayer[]
  teams                  Team[]
  matchResult            MatchResult?

  @@index([code])
  @@index([status])
}

model RoomPlayer {
  id          String       @id @default(uuid())
  roomId      String
  room        Room         @relation(fields: [roomId], references: [id], onDelete: Cascade)
  userId      String?      // Null nếu là người chơi thêm bằng tay (Text)
  user        User?        @relation(fields: [userId], references: [id])
  
  displayName String
  avatarUrl   String?
  score       Float        @default(1000.0)
  isManual    Boolean      @default(false)
  status      PlayerStatus @default(IN_WAITING)

  teamId      String?
  team        Team?        @relation(fields: [teamId], references: [id])
  isCaptain   Boolean      @default(false)
  pickedAt    DateTime?

  createdAt   DateTime     @default(now())

  @@index([roomId])
  @@index([teamId])
}

model Team {
  id          String       @id @default(uuid())
  roomId      String
  room        Room         @relation(fields: [roomId], references: [id], onDelete: Cascade)
  teamIndex   Int          // 1, 2, ...
  teamName    String       // Ví dụ: "Đội Captain A"
  captainId   String       @unique // ID của RoomPlayer làm đội trưởng
  totalScore  Float        @default(0.0)

  players     RoomPlayer[]
  createdAt   DateTime     @default(now())
}

model MatchResult {
  id          String   @id @default(uuid())
  roomId      String   @unique
  room        Room     @relation(fields: [roomId], references: [id], onDelete: Cascade)
  teamAScore  Float
  teamBScore  Float
  scoreDiff   Float
  rawLog      Json     // Lưu toàn bộ timeline quá trình draft
  createdAt   DateTime @default(now())
}
```

---

## 4. QUẢN LÝ REALTIME STATE & BỘ NHỚ ĐỆM (REDIS SCHEMA)

Trong suốt quá trình từ `WAITING` đến `FINISHED`, dữ liệu thay đổi liên tục theo từng mili-giây. Dữ liệu này được cache trong Redis với thời gian sống (TTL = 24h sau khi kết thúc).

### Cấu trúc Key trong Redis:
1. **`room:{roomCode}:state`** (Hash hoặc JSON String):
   ```json
   {
     "roomId": "uuid",
     "code": "XYZ888",
     "hostId": "uuid-host",
     "status": "DRAFTING",
     "config": {
       "maxPlayers": 8,
       "numCaptains": 2,
       "captainSelectionMethod": "HOST_SELECT",
       "draftPattern": [1, 2, 1, 1, 1],
       "turnTimeout": 30
     },
     "selectedTopPlayerIds": ["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8"],
     "availablePlayerIds": ["p3", "p4", "p5", "p6", "p7", "p8"],
     "captains": [
       { "id": "p1", "displayName": "Captain A", "teamIndex": 1, "score": 1250 },
       { "id": "p2", "displayName": "Captain B", "teamIndex": 2, "score": 1180 }
     ],
     "teams": {
       "1": { "captainId": "p1", "playerIds": ["p1"], "totalScore": 1250 },
       "2": { "captainId": "p2", "playerIds": ["p2"], "totalScore": 1180 }
     },
     "draftState": {
       "currentTurnIndex": 0,            // Index trong draftPattern (0 -> 4)
       "currentCaptainIndex": 0,         // Đội trưởng đang chọn (0: Captain A, 1: Captain B)
       "currentTurnCaptainId": "p1",
       "picksRemainingThisTurn": 1,     // Số lượt còn lại trong step này
       "turnDeadline": 1728562300000,    // Unix timestamp (ms) khi hết giờ
       "draftHistory": [
         { "captainId": "p1", "pickedPlayerId": "p3", "timestamp": 1728562275000 }
       ]
     }
   }
   ```
2. **`lock:room:{roomCode}:pick`** (String, TTL 2s):
   - Mutex lock sử dụng `SET lock:room:XYZ888:pick 1 NX EX 2` để đảm bảo 2 request pick cùng một lúc không chọn đè hoặc chọn trùng người chơi.

---

## 5. THIẾT KẾ REST API & WEBSOCKET PROTOCOL

### 5.1. REST API Endpoints (Khởi tạo và truy vấn phòng)

| Method | Endpoint | Quyền | Mô tả |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/rooms` | User / Host | Tạo phòng mới với cấu hình tùy chỉnh (`draftPattern`, `turnTimeout`,...) |
| `GET` | `/api/rooms/:code` | Public | Lấy thông tin cơ bản phòng trước khi join |
| `GET` | `/api/rooms/:code/history`| Public | Lấy lại lịch sử kết quả trận đấu sau khi hoàn tất |
| `POST` | `/api/users/guest` | Public | Tạo profile Guest nhanh (Tên + Avatar ngẫu nhiên) để tham gia ngay |

### 5.2. WebSocket Events Matrix

Tất cả kết nối vào Socket.IO đều join vào room socket theo mã phòng: `socket.join(roomCode)`.

#### A. Client -> Server (Actions từ người dùng)

| Tên Event | Payload | Quyền hạn | Mô tả |
| :--- | :--- | :--- | :--- |
| `JOIN_ROOM` | `{ roomCode: string, userId?: string, displayName: string, avatarUrl?: string }` | Bất kỳ | Kết nối vào phòng, lưu socket mapping |
| `ADD_MANUAL_PLAYER`| `{ roomCode: string, displayName: string, score: number }` | **Chỉ Host** | Thêm người chơi dạng text vào danh sách chờ |
| `REMOVE_PLAYER` | `{ roomCode: string, playerId: string }` | **Chỉ Host** | Đuổi hoặc xóa người chơi khỏi danh sách chờ |
| `START_SPIN` | `{ roomCode: string }` | **Chỉ Host** | Bắt đầu quay ngẫu nhiên top $N$ người chơi |
| `ASSIGN_CAPTAINS` | `{ roomCode: string, captainPlayerIds: string[] }` | **Chỉ Host** | Xác nhận chỉ định $K$ Đội trưởng (khi chọn thủ công) |
| `START_DRAFT` | `{ roomCode: string }` | **Chỉ Host** | Kích hoạt vòng Ban/Pick sau khi chốt Captains |
| `MAKE_PICK` | `{ roomCode: string, selectedPlayerId: string }` | **Chỉ Captain hiện tại** | Chọn 1 người chơi từ danh sách khả dụng |

#### B. Server -> Client (Broadcasting Events)

| Tên Event | Payload | Mô tả |
| :--- | :--- | :--- |
| `ROOM_STATE_UPDATE`| `{ roomState: RoomState, role: 'HOST'\|'CAPTAIN'\|'PLAYER' }` | Đồng bộ toàn bộ trạng thái phòng khi có thay đổi hoặc khi reconnect |
| `SPIN_STARTED` | `{ durationMs: number }` | Báo cho Client kích hoạt animation quay lồng/xáo trộn thẻ |
| `SPIN_RESULT` | `{ topPlayers: Player[], nextStep: 'HOST_ASSIGN'\|'RANDOM_CAPTAINS' }`| Kết quả Top $N$ người chơi |
| `CAPTAINS_ASSIGNED`| `{ captains: CaptainInfo[], draftReady: boolean }` | Danh sách các Đội trưởng và đội hình ban đầu |
| `TURN_STARTED` | `{ captainId: string, teamIndex: number, picksLeft: number, deadlineMs: number }` | Chuyển lượt chọn mới kèm mốc thời gian hết giờ |
| `PICK_SUCCESS` | `{ captainId: string, pickedPlayer: Player, remainingPlayers: Player[], nextTurn: TurnInfo }` | Xác nhận pick thành công, cập nhật đội hình realtime |
| `DRAFT_COMPLETE` | `{ teams: TeamResult[], scoreDiff: number, isBalanced: boolean }` | Vòng draft kết thúc, trả về thống kê điểm số |
| `ERROR_EVENT` | `{ code: string, message: string }` | Báo lỗi nghiệp vụ (Không phải lượt, người chơi đã bị chọn,...) |

---

## 6. THUẬT TOÁN & LOGIC LÕI (CORE ENGINES)

### 6.1. Snake Draft Pattern Engine
Theo cấu hình mảng `draftPattern`, ví dụ: `[1, 2, 1, 1, 1]` cho 2 Captain (A & B):
- **Bước 0:** Captain A chọn 1 người.
- **Bước 1:** Captain B chọn 2 người liên tiếp.
- **Bước 2:** Captain A chọn 1 người.
- **Bước 3:** Captain B chọn 1 người.
- **Bước 4:** Captain A chọn 1 người.

```typescript
// Shared Draft Logic
export function resolveNextTurn(
  pattern: number[],
  currentStepIndex: number,
  picksRemainingInStep: number,
  totalCaptains: number = 2
) {
  // Nếu vẫn còn lượt chọn trong step hiện tại (ví dụ step 1 có 2 pick)
  if (picksRemainingInStep > 1) {
    return {
      stepIndex: currentStepIndex,
      captainIndex: currentStepIndex % totalCaptains,
      picksLeft: picksRemainingInStep - 1,
      isFinished: false
    };
  }

  // Chuyển sang step tiếp theo trong pattern
  const nextStepIndex = currentStepIndex + 1;
  if (nextStepIndex >= pattern.length) {
    return { isFinished: true, stepIndex: nextStepIndex, captainIndex: -1, picksLeft: 0 };
  }

  return {
    stepIndex: nextStepIndex,
    captainIndex: nextStepIndex % totalCaptains, // 0: Đội A, 1: Đội B
    picksLeft: pattern[nextStepIndex],
    isFinished: false
  };
}
```

### 6.2. Server-side Turn Timeout & Auto-Pick Daemon
Tránh tình trạng Captain treo máy hoặc mạng chập chờn làm gián đoạn phòng đấu:
1. Khi phát event `TURN_STARTED`, Server tạo một hẹn giờ (Timer hoặc Redis Key Expiration / Node.js `setTimeout`).
2. Nếu hết $T$ giây (`turnTimeout`) mà Server chưa nhận được `MAKE_PICK` hợp lệ:
   - Server tự động lấy người chơi có điểm số cao nhất (hoặc ngẫu nhiên) trong `availablePlayerIds`.
   - Tiến hành gán tự động vào đội và phát event `PICK_SUCCESS` với cờ `isAutoPick: true`.
   - Chuyển lượt bình thường.

### 6.3. Tính toán Cân bằng Điểm số (MMR / Total Score Delta)
Khi vòng Draft hoàn tất:
$$\text{Total Score}_{\text{Team } k} = \sum_{p \in \text{Team } k} \text{Score}_p$$
$$\text{Diff} = \left| \text{Total Score}_{\text{Team 1}} - \text{Total Score}_{\text{Team 2}} \right|$$

Server sẽ phân loại độ cân bằng trận đấu dựa trên $\text{Diff}$ để hiển thị huy hiệu:
- $\text{Diff} < 50$: **Cực kỳ Cân bằng (Fair Match)** 🟢
- $50 \le \text{Diff} \le 150$: **Cân bằng (Balanced)** 🟡
- $\text{Diff} > 150$: **Chênh lệch Trình độ (Skill Gap)** 🔴

---

## 7. THIẾT KẾ GIAO DIỆN & TRẢI NGHIỆM NGƯỜI DÙNG (FRONTEND UX/UI)

### 7.1. Phân quyền Hiển thị trên Giao diện (Role-Based Matrix)

| Màn hình / Tính năng | Host | Captain đang đến lượt | Captain chờ lượt / Player |
| :--- | :--- | :--- | :--- |
| **Nút Thêm người thủ công** | Hiển thị & Thao tác | Ẩn | Ẩn |
| **Nút Bấm "Quay danh sách"** | Hiển thị & Kích hoạt | Ẩn | Ẩn (Thấy hiệu ứng quay) |
| **Chỉ định Captain** | Chọn card người chơi | Ẩn | Thấy thông báo "Host đang chọn..." |
| **Thẻ danh sách người chơi chờ pick** | Chỉ xem (Disabled) | **Clickable + Nút Pick** | Khóa (Disabled) + Badge lượt |
| **Thanh đếm ngược lượt (Timer)** | Hiển thị | Hiển thị (Nhấp nháy đỏ khi < 5s) | Hiển thị |

### 7.2. Các Giai đoạn Giao diện (Screen States)
1. **Lobby & Waiting Room:**
   - Cột trái: QR Code + Mã phòng + Nút Share Link.
   - Cột giữa: Danh sách người chơi đã vào + Form thêm nhanh người chơi thủ công (Tên, Điểm).
   - Cột phải: Bảng cấu hình phòng (Số người chơi, số Captain, Cơ chế chọn Captain, Snake Pattern).
2. **Quay số (The Spin & Reveal Phase):**
   - Vòng quay / Hiệu ứng thẻ lật (Card Reveal Animation) với âm thanh kịch tính.
   - Hiển thị Top $N$ người được chọn vào vòng thi đấu chính thức.
3. **Chỉ định Captain (Captain Assignment Modal/View):**
   - Nếu `HOST_SELECT`: Host click trực tiếp vào 2 thẻ người chơi để gán `[Captain Team 1]` và `[Captain Team 2]`. Khi đủ 2 người, nút **"Bắt đầu Vòng Draft"** phát sáng.
   - Nếu `RANDOM`: Hệ thống tự động highlight ngẫu nhiên 2 thẻ kèm hiệu ứng vương miện (Crown Icon).
4. **Đấu trường Ban/Pick (The Draft Arena):**
   - Header: Thanh tiến trình Snake Draft `[A] -> [B, B] -> [A] -> [B] -> [A]`, đồng hồ đếm ngược $30s$.
   - Bên trái: Đội A (Avatar Captain, danh sách thành viên đã pick, tổng điểm hiện tại).
   - Trung tâm: **Bể Người Chơi Khả Dụng (Player Pool)** - Card hiển thị Avatar, Tên, Điểm Rating.
   - Bên phải: Đội B (Avatar Captain, danh sách thành viên đã pick, tổng điểm hiện tại).
5. **Tổng kết Trận đấu (Match Summary):**
   - Hiển thị 2 đội hình hoàn chỉnh đối đầu (VS).
   - Biểu đồ so sánh điểm trung bình, tổng điểm và chênh lệch điểm số $\Delta \text{Score}$.
   - Nút "Copy Kết quả" hoặc "Tạo phòng mới".

---

## 8. XỬ LÝ NGOẠI LỆ & TÍNH ỔN ĐỊNH CAO (EDGE CASES)

1. **Host bị rớt mạng:**
   - Server vẫn duy trì Room State trong Redis.
   - Nếu Host không reconnect lại trong 60 giây, Server có thể tự động ủy quyền quyền Host tạm thời cho người chơi đầu tiên trong phòng.
2. **Captain rớt mạng trong lượt pick:**
   - Đồng hồ đếm ngược vẫn chạy bình thường.
   - Khi Captain reconnect, socket mới sẽ nhận được `ROOM_STATE_UPDATE` và khôi phục ngay trạng thái nút Pick và thời gian còn lại của lượt.
   - Nếu hết giờ mà chưa vào lại, Auto-pick Engine sẽ tự động chọn để không làm treo cả phòng.
3. **Chống Click Đúp / Race Condition:**
   - Áp dụng Redis Distributed Lock (`lock:room:{code}:pick`) với TTL ngắn (2s).
   - Xác thực idempotency: Kiểm tra trạng thái `player.status == IN_SPIN_RESULT` trước khi cập nhật sang `PICKED`.
4. **Đồng bộ thời gian Timer tuyệt đối:**
   - Server không gửi `remainingSeconds` mà gửi `turnDeadline: UnixTimestampMs`.
   - Client tính toán thời gian còn lại: $\max(0, \lfloor(\text{deadline} - \text{serverTimeOffset} - \text{now()})/1000\rfloor)$, loại bỏ hoàn toàn độ trễ mạng hay lệch giờ máy client.

---

## 9. LỘ TRÌNH TRIỂN KHAI (IMPLEMENTATION ROADMAP)

- [ ] **Giai đoạn 1: Khởi tạo Project & Shared Schema**
  - Setup Turborepo (Client Next.js + Server NestJS/Express + Shared Types/Zod).
  - Viết Prisma schema và migrate PostgreSQL.
- [ ] **Giai đoạn 2: Backend Core & Realtime Engine**
  - Xây dựng Redis State Manager cho Room & Draft.
  - Implement Socket.IO Gateway xử lý toàn bộ các Event từ `JOIN_ROOM` đến `MAKE_PICK`.
  - Viết Worker / Daemon Auto-Pick Timeout.
- [ ] **Giai đoạn 3: Frontend Draft Arena & Animations**
  - Thiết kế UI Tailwind + shadcn/ui cho Lobby, Wheel Spin và Draft Board.
  - Tích hợp Zustand store và Socket.io client.
  - Xây dựng cơ chế Authorization UI (chỉ cho phép Captain hiện tại pick).
- [ ] **Giai đoạn 4: Kiểm thử Realtime & Tối ưu hóa**
  - Viết kịch bản test mô phỏng 8 người chơi kết nối đồng thời.
  - Test trường hợp rớt mạng, reconnect và hết thời gian đếm ngược.
