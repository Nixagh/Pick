# AutoChess Ban/Pick Arena - Realtime Tournament Draft System

Hệ thống bốc thăm, chọn đội trưởng và Ban/Pick theo thể thức **Snake Draft** thời gian thực (Realtime), phát triển chuyên biệt cho các giải đấu và buổi giao lưu AutoChess / Esports.

Chi tiết kiến trúc, luồng dữ liệu và hiện trạng codebase nằm trong [PROJECT_REVIEW.md](PROJECT_REVIEW.md); tài liệu chuyên đề (MongoDB, DTO, spin method) nằm trong [docs/](docs/).

---

## 🌟 Tính Năng Nổi Bật

1. **Phòng đấu Realtime (WebSocket):**
   - Tạo phòng bằng 1 cú click với mã phòng ngắn gọn 6 ký tự.
   - Sao chép mã phòng hoặc chia sẻ liên kết tức thì.
   - Danh sách người chơi tham gia đồng bộ trực tiếp giữa mọi máy kết nối.

2. **Hỗ trợ Người chơi Thủ công (Manual Players):**
   - Host có thể thêm nhanh người chơi bằng Tên + Điểm MMR/ELO (dành cho các bạn không tiện vào web).

3. **Vòng quay may mắn (The Lucky Spin):**
   - Quay ngẫu nhiên chọn ra **Top $N$ người chơi** (Top 4, 6, 8, 10...) từ toàn bộ danh sách phòng.
   - Hiệu ứng animation hiển thị thẻ người chơi trúng giải kịch tính.

4. **Linh hoạt Cơ chế Chọn Đội Trưởng (Captains):**
   - **Host tự tay chỉ định (HOST_SELECT):** Host click trực tiếp vào thẻ người chơi để gán làm Captain 1 & Captain 2.
   - **Hệ thống ngẫu nhiên (RANDOM):** Tự động chọn 2 Đội trưởng từ Top $N$.

5. **Đấu trường Ban/Pick (Snake Draft Engine):**
   - Áp dụng chuẩn thể thức Snake Draft: `[1, 2, 1, 1, 1]...`
     - Captain A chọn 1 &rarr; Captain B chọn 2 liên tiếp &rarr; Captain A chọn 1 &rarr; Đổi lượt luân phiên.
   - **Kiểm soát quyền hạn (Role Authorization):** Chỉ Captain đang đến lượt mới sáng nút **PICK**, những người còn lại bị khóa tương tác.
   - **Đồng hồ đếm ngược Server-side:** Tránh chênh lệch múi giờ hay lag mạng.
   - **Cơ chế Auto-Pick khi hết giờ:** Nếu Captain không pick kịp, hệ thống tự động pick người chơi điểm thấp nhất (mạnh nhất) còn lại.

6. **Tổng kết & Cân bằng Điểm số Trận đấu:**
   - Tính tổng điểm 2 đội và độ chênh lệch: $\text{Diff} = |\sum \text{Score}_A - \sum \text{Score}_B|$.
   - Tự động gắn nhãn cân bằng:
     - 🟢 **Kèo Cực Cân Bằng (Fair Match)**: $\text{Diff} < 2$
     - 🟡 **Tương Đối Cân Bằng**: $2 \le \text{Diff} \le 5$
     - 🔴 **Có Chênh Lệch Trình Độ (Skill Gap)**: $\text{Diff} > 5$
   - 1-Click sao chép kết quả đã format đẹp để gửi vào Discord / Zalo / Telegram.

---

## 📁 Cấu Trúc Dự Án (Monorepo)

```
BanPick/
├── packages/
│   └── shared/                  # @banpick/shared: Types, Socket Events, Draft Engine logic
├── apps/
│   ├── server/                  # @banpick/server: Node.js Express + Socket.IO Server
│   │   ├── src/
│   │   │   ├── services/        # RoomService (facade), room/ (config·players·spin·ranking), leaderboard/, TimerManager (Auto-pick Daemon)
│   │   │   ├── socket/          # socketHandler.ts (Realtime event dispatcher)
│   │   │   ├── store/           # In-Memory room store + MongoDB persistence
│   │   │   └── routes/          # REST API endpoints (/api/rooms, /api/auth, /api/leaderboard)
│   └── web/                     # @banpick/web: React (Vite) + Tailwind CSS + Zustand
│       └── src/
│           ├── components/      # LobbyView, SpinView, CaptainAssignView, DraftArenaView, SummaryView
│           ├── views/           # Trang độc lập: Leaderboard, History, Account, Admin (views/admin/)
│           ├── store/           # Zustand useRoomStore
│           └── socket.ts        # Socket.io Client
```

---

## 🚀 Hướng Dẫn Cài Đặt & Chạy Ứng Dụng

### Yêu cầu môi trường
- **Node.js:** phiên bản 18+ (khuyên dùng Node 20 hoặc 22, hiện tại tương thích cả Node 25)
- **npm:** phiên bản 9+

### 1. Cài đặt các thư viện (Dependencies)
Tại thư mục gốc của dự án, chạy:
```bash
npm install
```

### 2. Biên dịch thư viện dùng chung (@banpick/shared)
```bash
npm run build --workspace=@banpick/shared
```

### 3. Chạy môi trường Phát triển (Development)
Chạy đồng thời cả Server Backend (Port 4000) và Web Frontend (Port 5000):
```bash
npm run dev
```

Hoặc chạy riêng lẻ từng app trong các terminal khác nhau:
- **Chạy Server:**
  ```bash
  npm run dev:server
  ```
  *(Server sẽ chạy tại `http://localhost:4000`)*

- **Chạy Web Client:**
  ```bash
  npm run dev:web
  ```
  *(Truy cập giao diện tại `http://localhost:5000`)*

---

## 🛠️ Quy Trình Thử Nghiệm Nhanh (Testing Flow)

1. Mở trình duyệt truy cập `http://localhost:5000`.
2. Bấm **"Tạo phòng mới"**, nhập tên Host (ví dụ: `Hoàng Bách (Host)`).
3. Tại giao diện phòng chờ:
   - Dùng form **"Thêm người chơi thủ công"** để thêm nhanh các người chơi khác:
     - `Player 2` (Điểm: 24)
     - `Player 3` (Điểm: 18)
     - `Player 4` (Điểm: 22)
     - `Player 5` (Điểm: 19)
     - `Player 6` (Điểm: 16)
     - `Player 7` (Điểm: 21)
     - `Player 8` (Điểm: 17)
   - Hoặc mở thêm tab ẩn danh (Incognito), chọn **"Gia nhập phòng"** và nhập mã phòng để thử nghiệm kết nối realtime từ 2 người dùng khác nhau.
4. Bấm **"Bắt đầu Quay Danh Sách"** &rarr; Xem hiệu ứng quay chọn Top 8.
5. Chọn 2 Đội trưởng & Bấm **"Xác nhận & Bắt đầu Ban/Pick"**.
6. Thực hiện lượt chọn theo Snake Draft &rarr; Xem thanh tiến trình chuyển đổi và tổng điểm nhảy số realtime.
7. Xem kết quả tổng kết trận đấu, độ chênh lệch điểm và sao chép kết quả!

---

## 🛡️ Sẵn Sàng Cho Production

Khi cần triển khai trên server production:
1. Thêm biến môi trường `.env` ở thư mục gốc (PM2 và `npm start` đều đọc file này):
   ```env
   PORT=4000
   CORS_ORIGIN=https://your-domain.com
   DATABASE_URL=mongodb+srv://user:password@cluster.example.net/banpick
   JWT_SECRET=<chuỗi ngẫu nhiên dài, bắt buộc ở production>
   ADMIN_TOKEN=<token cho các API quản trị>
   # Đặt false nếu server chỉ chạy HTTP (không có TLS), mặc định bật ở production.
   # HTTPS_ENABLED=false
   # Thư mục lưu nhạc nền admin tải lên (mặc định apps/server/uploads/bgm).
   # BGM_UPLOAD_DIR=/var/lib/banpick/bgm
   # Giới hạn dung lượng mỗi tệp nhạc, tính bằng MB (mặc định 30).
   # BGM_MAX_FILE_MB=30
   # Thư mục lưu ảnh icon huy hiệu admin tải lên (mặc định apps/server/uploads/badges).
   # BADGE_UPLOAD_DIR=/var/lib/banpick/badges
   # Giới hạn dung lượng mỗi ảnh huy hiệu, tính bằng MB (mặc định 1).
   # BADGE_MAX_FILE_MB=1
   ```
2. Build toàn bộ workspace:
   ```bash
   npm run build
   ```
