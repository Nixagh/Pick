Để triển khai ứng dụng Ban/Pick người chơi realtime theo đúng các yêu cầu của bạn, dưới đây là đề xuất về **Kiến trúc Hệ thống**, **Stack Công nghệ**, **Thiết kế Cơ sở dữ liệu** và **Luồng Xử lý Chi tiết**.

---

### 1. Kiến trúc Hệ thống & Stack Công nghệ Đề xuất

#### **Frontend (Giao diện người dùng)**

* **Framework:** React Native / Flutter (nếu làm App mobile) hoặc React.js / Next.js / Vue.js (nếu làm Web App). Web App thường tiện hơn cho mô hình phòng chờ realtime vì người chơi chỉ cần mở link/QR code để vào.
* **State Management:** Redux Toolkit / Zustand hoặc React Query để quản lý trạng thái client.
* **Realtime Client:** Socket.IO Client hoặc WebSocket API native.

#### **Backend (Xử lý nghiệp vụ & Realtime)**

* **Language/Framework:** Node.js (NestJS / Express) hoặc Go (Golang). Node.js rất mạnh về xử lý sự kiện realtime bất đồng bộ.
* **Realtime Engine:** **Socket.IO** hoặc **WebSockets (ws)**. Socket.IO hỗ trợ tính năng "Room" có sẵn, rất phù hợp cho mô hình các phòng Ban/Pick độc lập.
* **State/Cache Engine:** **Redis**. Dùng để lưu trữ trạng thái phòng (Room State) tức thời (ai đang trong lượt pick, timer đếm ngược, danh sách đã pick) giúp đọc/ghi với độ trễ tối thiểu (< 10ms).

#### **Database (Cơ sở dữ liệu)**

* **Database:** PostgreSQL hoặc MongoDB để lưu thông tin người dùng, lịch sử trận đấu, bảng xếp hạng điểm MMR/ELO.

---

### 2. Thiết kế Cơ sở dữ liệu (Database Schema)

#### **Bảng `Users` (Người chơi)**

* `id`: UUID (PK)
* `username`: String
* `avatar_url`: String
* `score`: Float (Số điểm trung bình/skill rating)

#### **Bảng `Rooms` (Phòng Ban/Pick)**

* `id`: UUID (PK)
* `code`: String (Mã phòng 6 ký tự để gia nhập)
* `status`: Enum (`WAITING`, `SPINNING`, `DRAFTING`, `FINISHED`)
* `config`: JSON (Chứa thông tin cấu hình)
* `max_players`: Int (Mặc định: 8)
* `num_captains`: Int (Mặc định: 2)
* `draft_pattern`: Array (Mặc định: `[1, 2, 1, 1, 1]`)
* `turn_timeout`: Int (Số giây cho mỗi lượt chọn, ví dụ: 30s)



#### **Bảng `Room_Players` (Danh sách tham gia phòng)**

* `room_id`: UUID
* `user_id`: UUID (Null nếu là người chơi thêm thủ công bằng Text)
* `display_name`: String
* `score`: Float
* `is_manual`: Boolean (True nếu thêm bằng text)
* `status`: Enum (`IN_WAITING`, `IN_SPIN_RESULT`, `PICKED`)
* `team_id`: Int (Null, 1, 2,...)

---

### 3. Luồng Xử lý Nghiệp vụ & Realtime State

#### **Bước 1: Khởi tạo phòng & Gom người chơi**

1. Chủ phòng (Host) tạo phòng, tùy chỉnh cấu hình (`max_players`, `num_captains`, `draft_pattern`).
2. Người chơi tham gia phòng qua WebSocket (`join_room`).
3. Nếu thiếu người so với `max_players`, Host dùng tính năng **Add thủ công (Text + Điểm)** -> Server thêm vào danh sách tạm của phòng và broadcast đến toàn bộ client.

#### **Bước 2: Quay danh sách & Chọn Đội trưởng**

1. Host bấm "Quay/Chọn danh sách" -> Server ngẫu nhiên (hoặc theo tiêu chí) chọn ra top $N$ người tham gia (`max_players`).
2. Server tiếp tục chọn ngẫu nhiên $K$ Đội trưởng (`num_captains`, mặc định là 2) từ top $N$ người trên.
3. Server cập nhật `Room State` trong Redis và phát sự kiện `SPIN_COMPLETED` tới tất cả client để hiển thị hiệu ứng quay.

#### **Bước 3: Vòng Ban/Pick (Snake Draft Engine)**

1. **Quản lý lượt:** Server dựa trên cấu hình `draft_pattern` (ví dụ `[1, 2, 1, 1, 1]` tương ứng: Captain A chọn 1, Captain B chọn 2, Captain A chọn 1, Captain B chọn 1...) để xác định `current_turn_captain_id`.
2. **Kiểm soát quyền (Authorization):**
* Tất cả client đều nhận dữ liệu realtime về trạng thái phòng.
* Giao diện UI sẽ **khóa/vô hiệu hóa** nút Pick đối với người chơi thông thường và Đội trưởng chưa đến lượt.
* Chỉ Captain tương ứng với `current_turn_captain_id` mới hiển thị danh sách có thể chọn (clickable).


3. **Hành động Pick (`make_pick`):**
* Đội trưởng gửi sự kiện `make_pick` kèm `player_id`.
* Server kiểm tra:
1. Có đúng lượt của Captain này không?
2. `player_id` đó còn trong danh sách chờ chọn không?


* Nếu hợp lệ: Server gán `player_id` vào `team_id`, chuyển lượt theo `draft_pattern`, reset đếm ngược thời gian lượt (Timer) và gửi sự kiện `PICK_SUCCESS` đến tất cả mọi người trong phòng.



#### **Bước 4: Tổng kết & Tính điểm chênh lệch**

1. Khi danh sách chờ chọn trống hoặc đã hoàn tất mảng `draft_pattern`:
* Server tính toán:
* $\text{Total Score}_{\text{Team A}} = \sum \text{Score}_i$
* $\text{Total Score}_{\text{Team B}} = \sum \text{Score}_j$
* $\text{Diff} = \vert{}\text{Total Score}_{\text{Team A}} - \text{Total Score}_{\text{Team B}}\vert{}$




2. Server chuyển `status` phòng sang `FINISHED` và trả về kết quả chia đội hoàn chỉnh cùng bảng điểm chênh lệch.

---

### 4. Sơ đồ Cấu trúc Sự kiện Realtime (WebSocket Events)

| Tên Event (Client -> Server) | Mô tả |
| --- | --- |
| `JOIN_ROOM` | Người chơi vào phòng |
| `ADD_MANUAL_PLAYER` | Host thêm người chơi bằng tay (Tên + Điểm) |
| `START_SPIN` | Host kích hoạt quay chọn Top người chơi & Đội trưởng |
| `SELECT_PLAYER` | Đội trưởng chọn 1 người chơi vào đội mình |

| Tên Event (Server -> Client) | Mô tả |
| --- | --- |
| `ROOM_STATE_UPDATE` | Cập nhật toàn bộ trạng thái phòng (danh sách, cấu hình) |
| `SPIN_RESULT` | Trả về danh sách top người chơi và danh sách Đội trưởng |
| `TURN_CHANGED` | Thông báo lượt chọn tiếp theo thuộc về Đội trưởng nào + Timer |
| `DRAFT_COMPLETE` | Thông báo hoàn tất Ban/Pick, trả về tổng điểm & chênh lệch |

---

### 5. Lưu ý quan trọng khi triển khai

1. **Xử lý Mất kết nối (Reconnection):** Nếu một Đội trưởng bị rớt mạng trong lượt pick, server cần giữ trạng thái trong Redis. Khi Đội trưởng reconnect, gửi lại `ROOM_STATE_UPDATE` để khôi phục giao diện đúng lượt.
2. **Auto-Pick khi hết giờ (Timeout):** Nên thêm đếm ngược thời gian cho mỗi lượt chọn (ví dụ: 30s). Nếu hết giờ mà Đội trưởng chưa chọn, Server sẽ tự động pick người chơi có điểm cao nhất/thấp nhất còn lại.
3. **Đồng bộ hóa Server Time:** Tránh dựa vào time của client. Mọi đếm ngược lượt chọn nên được quản lý tập trung từ Server.

Dưới đây là phương án cập nhật kiến trúc và luồng xử lý để đáp ứng đúng yêu cầu: **Host sẽ chủ động chọn Đội trưởng** (hoặc cấu hình hình thức chọn Đội trưởng lúc tạo phòng) thay vì mặc định hệ thống tự chọn.

---

### 1. Cập nhật Cơ sở dữ liệu (Database Schema)

#### **Bảng `Rooms` (Cập nhật `config`)**

Thêm thuộc tính `captain_selection_method` vào cấu hình phòng:

* `config`: JSON
* `max_players`: Int (Mặc định: 8)
* `num_captains`: Int (Mặc định: 2)
* **`captain_selection_method`**: Enum (`HOST_SELECT` - Host tự chỉ định, `RANDOM` - Hệ thống quay ngẫu nhiên)
* `draft_pattern`: Array (Mặc định: `[1, 2, 1, 1, 1]`)
* `turn_timeout`: Int (Số giây mỗi lượt)



---

### 2. Cập nhật Luồng Xử lý Nghiệp vụ & Realtime

#### **Bước 2 (Mới): Quay danh sách & Chọn Đội trưởng**

1. **Quay danh sách top người chơi:** Host bấm "Quay danh sách" -> Server ngẫu nhiên chọn ra $N$ người tham gia (`max_players`) từ danh sách chờ (bao gồm cả các người chơi được thêm thủ công bằng Text).
2. **Chọn Đội trưởng:**
* **Nếu `captain_selection_method == 'HOST_SELECT'`:**
* Sau khi có danh sách top $N$, giao diện của **Host** sẽ mở danh sách các người chơi này kèm nút **"Gán làm Đội trưởng"** (Assign Captain).
* Host click chọn đủ $K$ Đội trưởng (`num_captains`). Khi Host bấm "Xác nhận Đội trưởng", client của Host gửi sự kiện `ASSIGN_CAPTAINS` kèm danh sách `captain_ids` lên Server.
* Các người chơi khác chỉ thấy danh sách top $N$ và thông báo: *"Host đang chọn Đội trưởng..."*.


* **Nếu `captain_selection_method == 'RANDOM'`:**
* Server tự động ngẫu nhiên chọn $K$ Đội trưởng từ danh sách top $N$ như thiết kế cũ.




3. Server cập nhật `Room State` trong Redis và phát sự kiện `CAPTAINS_SELECTED` tới tất cả client để bắt đầu bước sang **Vòng Ban/Pick**.

---

### 3. Cập nhật Sơ đồ Sự kiện Realtime (WebSocket Events)

| Tên Event (Client -> Server) | Người gửi | Mô tả |
| --- | --- | --- |
| `JOIN_ROOM` | Player / Host | Người chơi vào phòng |
| `ADD_MANUAL_PLAYER` | Host | Host thêm người chơi bằng tay (Tên + Điểm) |
| `START_SPIN` | Host | Host kích hoạt quay lấy top $N$ người chơi |
| **`ASSIGN_CAPTAINS`** *(Mới)* | Host | Host gửi danh sách $K$ ID người chơi được chọn làm Đội trưởng |
| `SELECT_PLAYER` | Captain | Đội trưởng chọn 1 người chơi vào đội mình khi đến lượt |

| Tên Event (Server -> Client) | Mô tả |
| --- | --- |
| `ROOM_STATE_UPDATE` | Cập nhật toàn bộ trạng thái phòng (danh sách người chơi, vai trò Host/Captain/Player) |
| `SPIN_RESULT` | Trả về danh sách top $N$ người chơi |
| **`CAPTAINS_ASSIGNED`** *(Mới)* | Thông báo danh sách các Đội trưởng đã được xác nhận (bởi Host hoặc Random) |
| `TURN_CHANGED` | Thông báo lượt chọn tiếp theo thuộc về Đội trưởng nào + Timer đếm ngược |
| `DRAFT_COMPLETE` | Thông báo hoàn tất Ban/Pick, trả về kết quả chia đội, tổng điểm & chênh lệch |

---

### 4. Giao diện UX/UI cho Host

* Khi ở trạng thái chọn Đội trưởng, giao diện của Host sẽ hiển thị thêm badge/nút bấm trực tiếp trên thẻ (card) thông tin của từng người chơi trong top $N$ (ví dụ: `[Chọn làm Captain 1]`, `[Chọn làm Captain 2]`).
* Khi Host chọn đủ số lượng $K$ Đội trưởng, nút **"Bắt đầu Ban/Pick"** mới sáng lên để Host kích hoạt vòng pick.