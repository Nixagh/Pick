# SiteHeader gọn lại: một chip version, tối đa 5 tab, cụm tài khoản dạng dropdown

Ngày: 2026-12-11. Nhánh: `feat/site-header-restructure` (tách từ `feat/changelog-version-tabs` vì phụ thuộc chip version và route `/changelog/<version>`).

## Bối cảnh

`SiteHeader.tsx` đang đặt **7 nav + nút Cài đặt + avatar + chip token** trên cùng một hàng.
Nav đã không vỡ nhờ `min-w-0` + `overflow-x-auto` (đợt `cdb3023`), nhưng "không vỡ" khác "gọn":
cứ thêm tính năng là hàng dài thêm một ô, và trên màn 1024–1280px người dùng phải quét ngang
để tìm tab.

Ba điểm cấu trúc gây rối:

- Version là **hai phần tử rời** (`PRO` và `v1.5.0`) trong cùng một `h1`, chiếm chỗ mà không dẫn đi đâu.
- `Tài khoản` và `Quản trị` là **điều hướng tài khoản** nhưng nằm ngang hàng với tab nội dung
  (`Trang chủ`, `Lịch sử`, `Xếp hạng`, `Chia tiền`).
- `Cài đặt` là nút thứ 8, tách khỏi cụm avatar dù cũng thuộc về phiên làm việc.

User chốt cấu trúc mới: trái = logo + tên + badge (version gộp vào tooltip/chip), giữa = chỉ tab
cốt lõi, phải = cụm trạng thái & tài khoản trong dropdown.

## Quyết định đã chốt với user

1. **Một chip duy nhất** thay cho `PRO` + chữ version: chip đọc `PRO · v1.5.0`, tooltip
   "Phiên bản 1.5.0 — xem lịch sử cập nhật", bấm mở tab Cập nhật (`/changelog`).
2. **"Cập nhật" nằm giữa, không phải nút hành động nổi bật**, giữ đúng 5 tab cốt lõi và có
   **chấm chưa đọc** khi có bản mới.
3. **"Quản trị" vào dropdown avatar.** Dropdown gồm đúng ba mục user liệt kê: Tài khoản,
   Quản trị, Cài đặt.

Quy ước viết thành văn bản để các đợt sau không quay lại "dồn toa":

> Hàng nav ngang tối đa **5 mục**. Mục thứ 6 phải vào dropdown tài khoản hoặc gộp vào mục đã có.

## Thiết kế

### Khối trái: chip version thành nút thật

- Tách `h1` khỏi nút logo: hiện chip nằm trong `<button>` logo, nên muốn chip bấm được sẽ phải
  lồng nút trong nút (HTML sai). Cấu trúc mới là một hàng `flex` gồm **nút logo + tên + phụ đề**
  (vẫn về `CREATE`) và **chip version là nút riêng** bên cạnh.
- Chip dùng token có thật trong theme (xem mục màu bên dưới), `font-mono`, và
  `aria-label="Phiên bản 1.5.0, mở lịch sử cập nhật"`.
- Khối trái vẫn `hidden lg:block` như hiện tại nên màn hẹp chỉ còn logo — số bản vẫn đọc được ở
  tab Cập nhật (quyết định cũ giữ nguyên).

### Chấm chưa đọc trên tab "Cập nhật"

- Key `changelog_seen_version` trong `localStorage`, ghi **số version lớn nhất đã xem**.
  Đặt tên snake_case theo thông lệ repo (`danmaku_settings`, `ui_hidden`, `admin_token`).
- `hasUnread = compareAppVersions(\`v${__APP_VERSION__}\`, stored) > 0`; chưa có stored coi là chưa đọc.
  Dùng `__APP_VERSION__` chứ không fetch `index.json` vì test đã chốt version cao nhất luôn khớp
  `apps/web/package.json`, nên khỏi thêm request.
- Ghi mark lúc vào tab: trong `navigateTab('CHANGELOG')` của `App.tsx` **và** một effect lúc mount
  cho trường hợp tải thẳng `/changelog/v1.4.0`.
- Dấu chấm: `absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-slate-900`
  trên nút tab, kèm `aria-hidden` (thông tin chưa đọc không phải nội dung cần đọc bằng screen reader).

### Cụm phải: `AccountMenu.tsx`

- Trigger: `PlayerAvatar` (h-8 w-8) + `ChevronDown`, `aria-haspopup="menu"`, `aria-expanded`,
  `aria-controls`. Chip token gacha đứng trước trigger và **giữ nguyên hành vi cũ** (mở `GachaModal`).
- Panel **portal xuống `document.body`** và dùng `position: fixed`:
  header có `backdrop-blur-md`, mà `backdrop-filter` tạo containing block cho descendant
  `position: fixed`, nên panel đặt trong header sẽ bị tính toạ độ theo header và có thể bị clip.
- Toạ độ từ `getBoundingClientRect()` của trigger (`top = rect.bottom + 8`,
  `left` kẹp để cạnh phải panel không vượt `innerWidth - 12`).
- z-index `z-[70]`: trên header `z-50`, dưới fullscreen modal `z-[90]` của repo.
- Bàn phím/chuột: Escape đóng và trả focus về trigger; ArrowUp/Down xoay vòng `role="menuitem"`;
  `pointerdown` ngoài panel đóng; `focusout` mà `relatedTarget` nằm ngoài cả panel lẫn trigger cũng đóng;
  đóng luôn khi trang cuộn để panel không trôi lệch khỏi trigger.
- Mục menu: **Tài khoản** → `onNavigate('ACCOUNT')`, **Quản trị** → `onNavigate('ADMIN')`
  (chỉ render khi `user`, cùng điều kiện đang dùng ở nav hiện tại; `user.role` chưa từng được
  web dùng để chặn nên không đổi sang gating theo role trong đợt này), **Cài đặt** → gọi
  callback mở `SettingsModal` mà SiteHeader đang giữ state.
- **Khách chưa đăng nhập**: không có avatar nên không mở menu. Cụm phải là nút
  "Đăng nhập" (`LogIn`) dẫn thẳng sang tab `ACCOUNT`, nơi `AuthPanel` đã chờ sẵn
  (`AccountView.tsx:104`). Không render menu rỗng.
- **"Đăng xuất" không lên header.** Nó ở lại tab Tài khoản (`AccountView.tsx:218`) — menu header
  chỉ chứa đúng ba mục đã chốt, tránh đưa hành động kết thúc phiên ra một click khỏi mọi nội dung.

### Tạm biệt nút Cài đặt riêng

Nút Cài đặt ở cuối hàng bị bỏ; `SettingsModal` vẫn render tại `SiteHeader` để không đổi phạm vi
state. Đây là ô thứ 8 biến mất, nên hàng phải còn đúng `chip token + avatar ▾`.

### Màu sắc: bẫy `brand-300` / `brand-400`

`apps/web/tailwind.config.js:10` chỉ khai báo `brand` ở các bậc **50, 500, 600, 700**, nhưng code web
dùng `text-brand-300`/`text-brand-400` ở 34 chỗ. Đã kiểm bằng CSS đã build
(`apps/web/dist/assets/index-*.css`): **không tồn tại** `.text-brand-300`, nghĩa là các utilities đó
không được sinh ra và chữ đang hiển thị bằng màu kế thừa chứ không phải xanh nhạt như thiết kế.

Vì đợt này đang chọn màu cho chip và menu:

- Header mới **chỉ dùng token chắc chắn tồn tại**: `brand-50`, `brand-500/xx`, `brand-600`,
  và `emerald-300/400` (emerald thuộc palette mặc định, `SiteHeader` đã dùng `to-emerald-400`).
- **Không sửa theme hay 34 chỗ kia trong đợt này** — thêm bậc 200–400 sẽ đổi màu toàn app,
  cần một đợt riêng có ảnh so sánh. Ghi lại để xử lý sau.

### Giữ những gì đã có

- Nav vẫn `min-w-0 overflow-x-auto`; nhãn vẫn `hidden sm:inline` nên dưới 640px còn icon.
- `--site-header-h` do `ResizeObserver` ghi lên `:root` giữ nguyên — tab Cập nhật vẫn bám dính
  theo biến này.
- **Không** thêm hiệu ứng fade mép nav: ô trên hàng đã giảm từ 8 xuống 4 nên khả năng tràn gần hết;
  nếu bước kiểm thử vẫn thấy `scrollWidth > clientWidth` ở cỡ nào thì mới thêm mask cho cỡ đó.

## Rủi ro và cách chặn

- **Người quen vị trí cũ** của Tài khoản/Quản trị → giữ nguyên icon và nhãn trong dropdown, một click tới.
- **Menu portal trôi khi cuộn** → đóng menu ngay khi có scroll.
- **Quên bump version thì dot không sáng** → dot suy từ `__APP_VERSION__` vốn đã bị test changelog
  giữ khớp `apps/web/package.json`; không cần chặn thêm.
- **Lồng nút trong nút** → tách chip khỏi nút logo như mô tả ở trên, lint HTML không còn cảnh báo.

## Kiểm thử

- `npm test` phải giữ nguyên **506 test** (không đụng `packages/shared`, không đụng server).
  Nếu đổi chữ nào trong `changelog.ts` thì mới cần thêm test.
- `npm run lint` giữ baseline 0 error / 13 warning.
- DOM thật qua panel Browser ở 1440 / 1024 / 768 / 420px:
  - header một hàng, `scrollWidth === clientWidth`, chiều cao không đổi khi đóng/mở menu;
  - nav đúng 5 mục, tab đang bật có `aria-current="page"`;
  - chip version điều hướng tới `/changelog` và URL không còn slug cũ;
  - avatar mở menu: panel không bị clip, `aria-expanded` đổi, Escape/click ra ngoài đóng và trả focus;
  - khách chưa đăng nhập thấy nút "Đăng nhập" chứ không thấy avatar;
  - dot chưa đọc biến mất sau khi vào tab Cập nhật, và sáng lại khi xoá `changelog_seen_version`.
- Ảnh chụp thật cho user xem trước/sau (đợt trước in-app browser từ chối surface nên mới đo hình học).

## Không làm

- Không sửa `Header.tsx` (thanh trong phòng) dù menu đã tách thành component riêng để tái sử dụng sau này.
- Không mở rộng theme `brand` (thiếu 200–400) trong đợt này.
- Không đưa trạng thái "đã đọc" lên backend/DB, không đụng `/health`.
- Không thêm mục "Đăng xuất" vào menu header.
- Không đổi nội dung các mốc changelog.
