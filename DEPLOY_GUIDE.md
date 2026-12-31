# Hướng Dẫn Deploy Hệ Thống AutoChess Ban/Pick (Multi-Server Deployment)

> **PROD thật đang chạy theo mục 6** (Pterodactyl + SFTP, không có SSH exec). Các mục 1–5 là phương án tham khảo cho VPS/PaaS.

Tài liệu này hướng dẫn chi tiết cách triển khai độc lập từng thành phần của dự án trên các máy chủ / dịch vụ khác nhau:
- **Server 1 (Frontend Web):** React (Vite) Single-Page Application (Vercel / Cloudflare Pages / Netlify / Nginx VPS).
- **Server 2 (Backend Realtime):** Node.js Express + Socket.IO (Render / Railway / Fly.io / VPS Ubuntu + PM2).

---

## 1. Kiến Trúc Triển Khai Độc Lập

```
[ Người Dùng / Khán Giả ]
      │
      ├────────────────── HTTP (Load Web Assets) ─────────────────► [ SERVER 1: FRONTEND WEB ]
      │                                                              (Vercel / Cloudflare / Nginx)
      │                                                              https://banpick.example.com
      │
      └────── WebSocket & REST API (Realtime Ban/Pick) ──────────► [ SERVER 2: BACKEND REALTIME ]
                                                                     (Render / Railway / VPS PM2)
                                                                     https://api-banpick.example.com
```

---

## 2. Chuẩn Bị & Biến Môi Trường (Environment Variables)

### A. Phía Frontend (`apps/web/.env.production`)
Tạo hoặc cấu hình biến môi trường trỏ đến địa chỉ Server 2 (Backend):

```env
VITE_BACKEND_URL=https://api-banpick.example.com
```

*(Lưu ý: Thay `https://api-banpick.example.com` bằng URL thực tế của Server Backend bạn đã deploy).*

### B. Phía Backend (`apps/server/.env`)
Cấu hình biến môi trường trên Server Backend:

```env
PORT=4000
CORS_ORIGIN=https://banpick.example.com
NODE_ENV=production
# Chỉ bật khi backend nằm sau Nginx/load balancer (1 hop) để lấy đúng IP người dùng.
# Nếu backend lộ trực tiếp ra Internet, để trống/false để tránh giả mạo X-Forwarded-For.
TRUST_PROXY=1
# HTTPS hay không (mặc định bật khi NODE_ENV=production).
# Deploy thuần HTTP không có TLS thì đặt false để cookie đăng nhập vẫn lưu được
# và CSP không ép tài nguyên sang https.
HTTPS_ENABLED=true
# Nhạc nền admin tải lên được lưu trên đĩa; mặc định apps/server/uploads/bgm.
# Trên PaaS nên trỏ ra volume persistent để không mất nhạc khi redeploy.
# BGM_UPLOAD_DIR=/var/lib/banpick/bgm
# Giới hạn dung lượng mỗi tệp nhạc (MB), mặc định 30.
# BGM_MAX_FILE_MB=30
# Tài khoản game dùng riêng cho Round statistics (chỉ cần khi tải lần đầu /combat/round
# của một pvpId mới; không log ra đâu). Thiếu vẫn đọc được các trận đã lưu DB.
# GAME_API_USERNAME=
# GAME_API_PASSWORD=
```

> **Nhạc nền:** admin vào **Admin Dashboard → Nhạc nền** để thêm URL hoặc tải tệp lên, sau đó chọn danh sách được phép phát cho Lobby/Ban-Pick/Summary. Ban/Pick cố định theo admin; Lobby và Summary người chơi tự chọn trong danh sách đã duyệt. Nếu dùng container/PaaS, hãy gắn volume cho `BGM_UPLOAD_DIR` vì tệp không nằm trong MongoDB.

> **Deploy không có HTTPS:** đặt `HTTPS_ENABLED=false`. Nếu để mặc định `true`, trình duyệt sẽ từ chối lưu cookie đăng nhập (cookie `Secure`) và CSP `upgrade-insecure-requests` sẽ đẩy tài nguyên sang `https://` không tồn tại. Khi đó `VITE_BACKEND_URL` cũng phải dùng `http://`.

> **Round statistics:** catalog + ảnh icon mirror nằm trong `apps/server/assets/round-stats/` (phục vụ tại `/media/round-stats`). Lần deploy đầu sau khi thêm mục này cần dùng `npm run deploy:provision` (tương đương `--with-assets`) để đẩy cả thư mục assets, không chỉ `assets/badges`.

---

## 3. Triển Khai Backend (Server 2: Node.js Express + Socket.IO)

Do đây là kiến trúc monorepo sử dụng npm workspaces, Backend cần build package `@banpick/shared` trước khi chạy `@banpick/server`.

### Cách 1: Deploy lên Nền tảng Cloud (Render / Railway)

#### Cấu hình trên Render:
1. Tạo **Web Service** mới và liên kết với Git repository.
2. Thiết lập:
   - **Root Directory:** để trống (chạy từ thư mục gốc của repo).
   - **Environment:** `Node`.
   - **Build Command:**
     ```bash
     npm install && npm run build --workspace=@banpick/shared && npm run build --workspace=@banpick/server
     ```
   - **Start Command:**
     ```bash
     npm run start --workspace=@banpick/server
     ```
   - **Environment Variables:**
     - `PORT`: `4000` (hoặc để Render tự cấp).
     - `CORS_ORIGIN`: `https://banpick.example.com` (hoặc `*`).

#### Cấu hình trên Railway:
- Tạo Service mới từ GitHub repo.
- Thêm Build Command: `npm install && npm run build`
- Thêm Start Command: `node apps/server/dist/index.js`

---

### Cách 2: Deploy lên VPS Linux (Ubuntu + PM2 + Nginx)

#### Bước 1: Cài đặt môi trường trên VPS
```bash
# Cập nhật hệ thống & cài Node.js (v20+)
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs nginx git

# Cài đặt PM2 (Process Manager)
sudo npm install -g pm2
```

#### Bước 2: Clone source code & Build
```bash
cd /var/www
git clone <URL_REPO_CUA_BAN> banpick
cd banpick

# Cài dependencies & build
npm install
npm run build --workspace=@banpick/shared
npm run build --workspace=@banpick/server
```

#### Bước 3: Khởi chạy Backend với PM2
```bash
pm2 start apps/server/dist/index.js --name "banpick-backend"
pm2 save
pm2 startup
```

#### Bước 3.1: Bật log rotation cho PM2
`ecosystem.config.js` ghi log vào `./logs/pm2-*.log`; nếu không rotate, file sẽ phình theo thời gian:

```bash
pm2 install pm2-logrotate
pm2 set pm2-logrotate:max_size 10M
pm2 set pm2-logrotate:retain 7
pm2 set pm2-logrotate:compress true
```

#### Bước 4: Cấu hình Nginx làm Reverse Proxy & Hỗ trợ WebSocket
Mở file cấu hình Nginx: `sudo nano /etc/nginx/sites-available/banpick-backend`

```nginx
server {
    server_name api-banpick.example.com;

    location / {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    listen 80;
}
```

Kích hoạt site và cài SSL:
```bash
sudo ln -s /etc/nginx/sites-available/banpick-backend /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx

# Cài đặt chứng chỉ SSL miễn phí với Certbot
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d api-banpick.example.com
```

---

## 4. Triển Khai Frontend (Server 1: React Vite SPA)

Frontend là các file tĩnh (HTML, JS, CSS) đã được đóng gói, có thể host trên bất kỳ server hoặc CDN nào.

### Cách 1: Deploy lên Vercel / Cloudflare Pages / Netlify (Miễn phí & Tối ưu)

#### Cấu hình trên Vercel:
1. Import repository vào Vercel.
2. Cấu hình Project:
   - **Framework Preset:** `Vite`
   - **Root Directory:** `apps/web`
   - **Build Command:** (Vercel tự phát hiện monorepo hoặc dùng):
     ```bash
     cd ../.. && npm install && npm run build --workspace=@banpick/shared && npm run build --workspace=@banpick/web
     ```
   - **Output Directory:** `dist`
3. Thêm Environment Variable:
   - `VITE_BACKEND_URL`: `https://api-banpick.example.com`

#### Xử lý React SPA Router (Single Page Routing):
Tạo file `apps/web/vercel.json` (nếu deploy trên Vercel) để tránh lỗi 404 khi người dùng F5 hoặc vào trực tiếp link `?room=CODE`:
```json
{
  "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
}
```

---

### Cách 2: Deploy Frontend lên VPS (Nginx)

#### Bước 1: Build Frontend trên máy local hoặc CI/CD
```bash
# Đảm bảo VITE_BACKEND_URL được gán đúng trước khi build
VITE_BACKEND_URL=https://api-banpick.example.com npm run build --workspace=@banpick/web
```
Thư mục sản phẩm sẽ nằm tại: `apps/web/dist`

#### Bước 2: Upload thư mục `dist` lên VPS Frontend
```bash
scp -r apps/web/dist/* user@frontend-server-ip:/var/www/banpick-web/
```

#### Bước 3: Cấu hình Nginx cho Frontend
Mở file: `sudo nano /etc/nginx/sites-available/banpick-web`

```nginx
server {
    server_name banpick.example.com;
    root /var/www/banpick-web;
    index index.html;

    location / {
        # Fallback về index.html cho SPA Routing
        try_files $uri $uri/ /index.html;
    }

    listen 80;
}
```

Kích hoạt site & cấp SSL:
```bash
sudo ln -s /etc/nginx/sites-available/banpick-web /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d banpick.example.com
```

---

## 5. Danh Sách Kiểm Tra Sau Khi Deploy (Checklist)

1. [ ] **Kết nối WebSocket (WSS):** Mở trình duyệt F12 -> tab *Console* / *Network (WS)*, kiểm tra xem client có kết nối thành công đến Backend (`api-banpick.example.com`) không.
2. [ ] **SSL / HTTPS đồng bộ:** Cả Frontend và Backend đều phải chạy `https://` và `wss://`. Tránh tình trạng *Mixed Content* (Frontend HTTPS gọi Backend HTTP sẽ bị trình duyệt chặn).
3. [ ] **Thử nghiệm phòng thi đấu:**
   - Tạo phòng mới, kiểm tra URL chia sẻ (`https://banpick.example.com/?room=ABCDEF`).
   - Mở tab ẩn danh hoặc thiết bị khác, click vào link xem có tự động điền mã phòng và join realtime thành công không.
   - Thử nghiệm các pha Quay danh sách, Host gán Captain, đổi phe và Ban/Pick xem độ trễ phản hồi.

---

## 6. Môi trường thật: Pterodactyl + SFTP (đang dùng cho PROD)

### 6.1 Đặc điểm
- Đăng nhập bằng **SFTP cổng 2022**; SSH server là `SSH-2.0-Go` của panel, **từ chối exec** (`exec request failed on channel 0`) → không chạy `npm`/`pm2` từ xa được, mọi lệnh phải gõ trong **console của panel**.
- Tiến trình chính của container là `node index.js` (thư mục gốc repo = `/` của SFTP). Biến môi trường đọc từ **`.env` ở gốc** qua `dotenv`.
- Xác thực bằng **deploy key** `~/.ssh/lemonhost_deploy` (đã thêm public key vào panel), không dùng mật khẩu.

### 6.2 `index.js` — CLI launcher
Tự chạy `npm install` nếu thiếu `node_modules`, tự spawn `apps/server/dist/index.js` khi container bật, và có prompt `banpick>`:

| Lệnh | Tác dụng |
|---|---|
| `start` / `stop` / `restart` / `status` | điều khiển tiến trình server con |
| `build` | `npm run build` (shared + server + web) |
| `deploy` | `git pull --ff-only` + `npm ci` + build + restart |
| `logs` | 50 dòng log cuối của PM2 (nếu có) |
| khác | chuyển thẳng cho shell (`npm i lodash`, `git status`, …) |

Vì launcher đã tự chạy app, **không chạy song song PM2** trên cùng cổng — nếu còn tiến trình PM2 cũ thì stop nó trước, nếu không app mới sẽ chết vì `EADDRINUSE`.

### 6.3 Đẩy bản build từ máy local
```bash
npm run build          # build cả 3 package
npm run deploy         # dry-run: in số file sẽ đẩy / số file bị bỏ qua
npm run deploy:apply   # đẩy thật qua sftp -b (chỉ file đã đổi)
npm run deploy:full    # đẩy lại toàn bộ, bỏ qua manifest
```
`tools/deploy.cjs` đẩy `packages/shared/dist`, `apps/server/dist`, `apps/web/dist`, `package.json`, `package-lock.json`, `ecosystem.config.js`, `index.js` cùng **`package.json` của cả ba workspace** (`packages/shared`, `apps/server`, `apps/web`), và **tự chặn** `.env`, `apps/server/uploads`, `node_modules`. Thiếu manifest của workspace thì `npm ci` trên server không nhận diện được workspace, chỉ cài dependency gốc (~113 gói) và app chết vì `Cannot find module 'helmet'` dù `dist` đã đẩy đủ. Sau khi đẩy, mở console panel gõ `restart`.

**Deploy chỉ file thay đổi.** SFTP của panel không cho chạy lệnh từ xa và `ls -l` trên đó trả dung lượng không đáng tin, nên không so sánh được với PROD. Script thay vào đó giữ `.deploy-manifest.json` ở máy dev (đã `.gitignore`): bảng `sha256` của từng file trong lần đẩy thành công gần nhất, và chỉ `put` file có hash khác.

- **Lần đầu, hoặc sau khi mất manifest:** không có baseline → tự động đẩy full 227 file (~2.1 MB) rồi ghi manifest.
- **Hash tính từ file trên đĩa**, không qua `git show` — git có thể trả nội dung đã đổi CRLF và sinh ra hash khác với thứ thực sự được đẩy.
- **Manifest chỉ ghi khi `sftp` exit 0.** sftp báo lỗi thì manifest giữ nguyên, lần sau đẩy lại đủ số file còn thiếu.
- **Muốn ép đẩy lại:** `--full`, hoặc `npm run deploy:full`. Dùng khi nghi ngờ PROD bị sửa thủ công ngoài script.
- **File bị loại khỏi bản build** (chunk web cũ, script ops đã xoá) vẫn nằm lại trên PROD vì sftp không xoá được; script in danh sách này để bạn tự xoá trong File Manager nếu cần.

**Script ops cũng phải có trên PROD** vì PROD chỉ nhận `dist`, không có source. Mười bốn file được đẩy: `badge-catalog.cjs`, `badge-legacy-catalog.cjs`, `badge-art.cjs`, `badge-icons.json`, `build-badge-icons.cjs`, `seed-badge-catalog.cjs`, `seed-badge-definitions.cjs`, `seed-badge-icons.cjs`, `migrate-live-badges.cjs`, `migrate-drop-stale-user-index.cjs`, `grant-tokens-all-users.cjs`, `seed-cosmetics.cjs`, `prepare-cosmetics.cjs`, `cosmetics-assets.json`. Bốn script cố ý **không** bao giờ đẩy (`seed-test-data.cjs`, `seed-feature-test-data.cjs`, `cleanup-test-data.cjs`, `simulate-match.cjs`) vì chúng ghi/xoá dữ liệu thật — để trên production chỉ tổ một lần bấm nhầm.

**Icon huy hiệu dựng sẵn** (`apps/server/assets/badges/*.svg`) được đẩy trong mọi lần deploy, không cần `--with-assets`. Quy trình khi thêm/sửa huy hiệu:
```bash
npm run badges:assets      # sinh lại SVG từ badge-art.cjs + catalogue
npm run badges:check       # kiểm tra file khớp manifest (test cũng chạy bước này)
npm run build && npm run deploy:apply
node apps/server/scripts/seed-badge-icons.cjs          # dry-run trên PROD
node apps/server/scripts/seed-badge-icons.cjs --apply  # cập nhật icon cho dòng đã tồn tại
```
`seed-badge-catalog.cjs` chỉ `$setOnInsert` nên không đổi được icon của huy hiệu đã seed; vì vậy mới có `seed-badge-icons.cjs` (chỉ `$set` `iconType`/`iconValue`, có `--only` và `--revert` để trả về glyph cũ).

Cấu hình qua biến môi trường: `DEPLOY_SFTP_HOST`, `DEPLOY_SFTP_USER`, `DEPLOY_SFTP_PORT` (2022), `DEPLOY_SFTP_KEY`.

**Bundle web phải same-origin.** `apps/web/.env.production` đặt `VITE_BACKEND_URL=` (rỗng) để `npm run build` luôn tạo bundle gọi API theo đường dẫn tương đối. Nếu thiếu file này, `apps/web/.env` (dev) sẽ bake `http://localhost:4000` vào bundle và PROD hỏng với mọi người dùng thật.

**Provision PROD từ đầu** (sau khi xoá trắng): thêm `--with-assets` để đẩy cả 529 ảnh ngoại trang ở `apps/server/assets` (không nằm trong `dist`), tổng ~700 file/10MB:
```bash
npm run build
npm run deploy:provision     # = node tools/deploy.cjs --with-assets --apply
```
`--with-assets` luôn được coi là **đẩy full**: PROD vừa bị xoá trắng nên manifest cũ vô nghĩa. Đẩy thành công thì manifest được ghi lại, các lần `deploy:apply` sau quay về chế độ chỉ-file-đổi.

### 6.4 Nhạc nền, icon và ảnh ngoại trang có mất khi deploy không?
**Không**, nếu làm đúng theo 6.3:
- BGM admin tải lên nằm ở `apps/server/uploads/bgm`, icon huy hiệu ở `apps/server/uploads/badges`; thư mục này bị `.gitignore` và không nằm trong danh sách deploy → giữ nguyên. Danh mục + bài hát được chọn lưu trong MongoDB (`Bgm`), cũng không đụng tới.
- Icon huy hiệu dựng sẵn ở `apps/server/assets/badges` — được track trong repo **và** nằm trong danh sách deploy thường xuyên (vài chục KB), nên deploy là ảnh có mặt trên PROD.
- Ảnh ngoại trang tĩnh ở `apps/server/assets/cosmetics` — được track trong repo, chỉ đẩy khi có `--with-assets` (9.6MB).
- Chỉ mất khi xoá/reinstall thư mục app trên panel. Nên backup định kỳ:
  ```bash
  sftp -P 2022 -i ~/.ssh/lemonhost_deploy user@host
  sftp> get -r apps/server/uploads
  ```
- Nếu dùng `rsync --delete` thay cho script này, **bắt buộc** `--exclude 'apps/server/uploads/' --exclude 'apps/server/assets/' --exclude '.env'`.

### 6.5 PROD `.env` cần có
`NODE_ENV=production`, `PORT` (panel cấp), `DATABASE_URL`, `JWT_SECRET` (thiếu là server từ chối boot), `ADMIN_TOKEN`, `CORS_ORIGIN`, `TRUST_PROXY=1` (panel có proxy trước), `HTTPS_ENABLED=false` (PROD chạy thuần HTTP — nếu để true thì cookie `Secure` không lưu được và CSP chặn tài nguyên).

### 6.6 Dời chỗ lưu file upload ra ngoài thư mục app
Hai biến đường dẫn tuyệt đối, mỗi biến một loại tệp:

```env
# Nhạc nền admin tải lên (mặc định apps/server/uploads/bgm)
BGM_UPLOAD_DIR=/home/container/data/bgm
# Ảnh icon huy hiệu admin tải lên (mặc định apps/server/uploads/badges)
BADGE_UPLOAD_DIR=/home/container/data/badges
# Tuỳ chọn: giới hạn dung lượng mỗi tệp (MB)
BGM_MAX_FILE_MB=30
BADGE_MAX_FILE_MB=1
# Nếu muốn dời luôn ảnh ngoại trang (mặc định apps/server/assets/cosmetics)
# COSMETICS_DIR=/home/container/data/cosmetics
```

- Server tự `mkdir -p` khi cần (bgmService, iconStorage) — chỉ cần thư mục cha ghi được.
- SFTP của panel bị chroot tại thư mục app, nên `/home/container/data/...` tương ứng với `/data/...` khi bạn `sftp> ls`.
- Đổi đường dẫn **không** tự chuyển file cũ: phải tự copy `apps/server/uploads/bgm/*` và `badges/*` sang chỗ mới, vì danh mục và tên tệp lưu trong MongoDB (`Bgm.fileName`, `BadgeDefinition.iconUrl`) — sai đường dẫn là nhạc/icon 404.
- Đổi chỗ chỉ giúp an toàn khi **git/deploy làm lại trong thư mục app**; nếu reinstall cả server thì vẫn mất, nên vẫn cần backup off-server.

### 6.7 Runbook: xoá trắng PROD rồi dựng lại
1. **Backup**: giữ bản copy của `.env` và `apps/server/uploads/` (đã có thì bỏ qua). MongoDB ở Atlas nên dữ liệu trận/tài khoản/nhạc an toàn.
2. **Xoá** toàn bộ file trong thư mục app qua panel (Stop server → File Manager → delete, hoặc `sftp> rm -r`). Không có hoàn tác — kiểm tra lại backup trước khi xoá.
3. **Đẩy lại** từ máy dev:
   ```bash
   npm run build
   npm run deploy:provision     # dry-run trước bằng: npm run deploy -- --with-assets
   ```
   Không cần xoá `.deploy-manifest.json` thủ công — `--with-assets` đã ép đẩy full và ghi manifest mới.
4. **Khôi phục dữ liệu**: trả `.env` về gốc app; copy `uploads/` vào chỗ mới nếu đã đổi ở 6.6; thêm `BGM_UPLOAD_DIR` / `BADGE_UPLOAD_DIR` vào `.env`.
5. **Cài dependency và chạy** trong console panel: `npm ci --omit=dev` (launcher cũng tự chạy đúng lệnh này khi `NODE_ENV=production` và thiếu `node_modules`) rồi `restart`. Nếu trước đó có tiến trình PM2 cũ, stop nó để tránh trùng cổng.
6. **Kiểm tra**: mở trang chủ (SPA và API cùng gốc ⇒ không có request nào tới `localhost`), đăng nhập, vào Admin → Nhạc nền thấy lại danh sách và nghe được tệp, mở một phòng thử tới màn Draft.


