# Tab "Cập nhật" theo phiên bản: route `/changelog/v1.4.0`, cột tab dọc, số version cho app

Ngày: 2026-12-11. Nhánh: `feat/changelog-version-tabs`.

## Bối cảnh

Tab Cập nhật hiện là danh sách thẻ gập dọc (`ChangelogView.tsx`): mỗi thẻ tự fetch tệp
`.md` khi mở, mặc định mở 2 thẻ mới nhất rồi "Xem tất cả". Mốc chỉ có `id` + `date`,
không có version, và app cũng chưa từng công bố số version nào cả — cả bốn `package.json`
đều đang `1.0.0`, repo **không có git tag** nào ngoài các tag cứu hộ `pre-squash/*`.

Điều tra khả thi route sâu:

- `apps/server/src/index.ts` mount `express.static(webDistPath)` rồi mới
  `app.get("*")` trả `index.html`, nên `/changelog/v1.4.0` (không trùng tệp tĩnh nào)
  rơi xuống catch-all → SPA tự render. Không phải sửa server.
- Vite dev (5000) dùng `appType: 'spa'` mặc định nên history fallback cũng chạy.
- Thư mục `apps/web/dist/changelog/` tồn tại nên express đổi hướng `/changelog` →
  `/changelog/`; `App.tsx` đã cắt gạch cuối, chỉ cần giữ nguyên cách so khớp đó.
- Đường `/payment/<mã>` đã chứng minh deep link hoạt động trên PROD.

## Quyết định đã chốt với user

1. **Version nằm trong `index.json`** (không lấy git tag, không chỉ dùng slug). Mỗi mốc có
   `version` và route là `/changelog/<version>`.
2. **Tab dọc bên trái, khối chi tiết bên phải** trên desktop.
3. **Mobile: dải tab cuộn ngang** dính trên đầu, nội dung bên dưới; bấm tab đổi URL.
4. **Số version hiển thị ở header + trang Cập nhật.** Không đụng `/health`, không thêm
   khối version trong tab Quản trị (user chọn phương án không backend).

### Gán version ngược cho các mốc đã có

`1.0.0` là bản gốc chưa từng công bố mốc nào, nên đánh số từ `1.1.0`; hai mốc cùng ngày
11/12 tách thành bản vá rồi bản tính năng để thứ tự semver trùng thứ tự thời gian.

| Mốc | id | version |
|---|---|---|
| Huy hiệu, ngoại trang, Spin V2 (17/11) | `2026-11-identity` | `v1.1.0` |
| Thể thức Đơn/Đội/Đội + poster (02/12) | `2026-12-format` | `v1.2.0` |
| Bảng chia tiền tham khảo (10/12) | `2026-12-payment` | `v1.3.0` |
| Kèo tách hạng trận, admin sửa kèo (11/12) | `2026-12-bet` | `v1.3.1` |
| Ra "Đội" cho đội trưởng pick + Đối đầu (11/12) | `2026-12-11-teams` | `v1.4.0` |
| Chính đợt này: tab Cập nhật theo version | mới | `v1.5.0` |

## Thiết kế

### Dữ liệu (`packages/shared/src/changelog.ts`)

- `ChangelogEntryMeta` thêm `version?: string` (chuỗi `v<major>.<minor>.<patch>`).
- `parseAppVersion('v1.4.0') → { major, minor, patch } | null`; `compareChangelogVersions(a, b)`.
- `sortChangelogEntries`: ưu tiên semver giảm dần khi cả hai bên có version hợp lệ và khác
  nhau; version bằng nhau hoặc thiếu thì về xếp theo `date` giảm dần rồi `id` như cũ, để
  dữ liệu cũ chưa gán version không đảo lộn.
- `isEntry` trong view chỉ nhận `file` an toàn như hiện tại; version sai định dạng thì coi
  như chưa có (thẻ vẫn hiển thị theo ngày, không mất mốc).

### Route (`apps/web/src/App.tsx`)

- `CHANGELOG_PATTERN = /^\/changelog(?:\/([\w.-]+))?$/i`; `getInitialTab()` dùng pattern này
  thay cho so khớp bằng, `readChangelogRoute()` trả slug đã lowercase.
- Thêm state `changelogSlug` đồng bộ lúc mount và trong `handlePopState` (đúng kiểu
  `paymentShareCode` đang làm), đẩy xuống `ChangelogView` qua prop `slug`; `onSelect` của view làm
  `pushState` + cập nhật state ngay tại chỗ JSX, cùng cách với `onOpenEditor` của tab Chia tiền.
- Bấm tab trong trangCập nhật: `history.replaceState`? Không — dùng `pushState` để nút Lùi
  của trình duyệt quay lại mốc trước đó, và `navigateTab('CHANGELOG')` vẫn về `/changelog`
  (mở mốc mới nhất).

### Giao diện (`ChangelogView.tsx` dựng lại)

- Bỏ accordion + `PREVIEW_COUNT`: cột tab liệt kê toàn bộ mốc, nên không còn nút "Xem tất cả".
- Desktop `lg:grid-cols-[15rem,1fr]`: rail trái `role="tablist" aria-orientation="vertical"`,
  mỗi tab hiện `version` (mono), ngày, tiêu đề ngắn; panel phải `role="tabpanel"` tiêu đề +
  ngày + nội dung `.md` đã parse, dùng lại renderer `Block`/`Segments` hiện có.
- Mobile: cùng danh sách nhưng `flex overflow-x-auto` thành dải chip ngang (kiểu nav header),
  panel nội dung nằm dưới.
- Điều hướng bàn phím cho rail: ArrowUp/Down (desktop) và Left/Right (dải ngang) đổi mốc,
  `Home`/`End` về mốc đầu/cuối — vì đã là `role="tablist"` thì phải hỗ trợ chuẩn này.
- Fetch nội dung: chuyển effect từ `ReleaseCard` lên component cha theo `selected.file`,
  giữ nguyên `queryCache` + `invalidateQueryCache('changelog')` và nút Làm mới.
- Slug không khớp mốc nào: hiện dòng báo lỗi nhẹ + tự chọn mốc mới nhất, không trắng trang.
- Panel ghi rõ khi đang xem bản cũ: "Bạn đang xem v1.3.1 — bản hiện tại v1.5.0" kèm nút nhảy
  về bản mới nhất.

### Cột tab dính + header không vỡ (user xem xong phản hồi)

- Rail `lg:sticky` với `top` và `max-height` tính từ biến `--site-header-h`; `overflow-y-auto` nên
  danh sách mốc cuộn độc lập trong khi phần chi tiết vẫn cuộn cả trang. `lg:items-start` trên grid là
  bắt buộc: nếu item bị kéo căng theo chiều cao dòng thì không còn khoảng cho sticky chạy.
- Mobile dùng `flex flex-col` thay cho `grid` một cột, vì sticky của grid item bị giới hạn trong ô của
  chính nó (một hàng cao đúng bằng chính nó) nên dải tab sẽ không dính được.
- `--site-header-h` do `SiteHeader` đo bằng `ResizeObserver` và ghi lên `:root`; fallback `64px` đúng
  bằng chiều cao header lúc chưa hiện khối tiêu đề, sai số vài px ở `lg` đã được `+0.75rem` bù lại.
- Header vỡ là do `min-width: auto` mặc định của flex item: `overflow-x-auto` trên `<nav>` không bao giờ
  có tác dụng nên nav đẩy cả hàng tràn ra. Sửa: bỏ `flex-wrap` (một hàng duy nhất), thêm `min-w-0` cho
  cụm phải và `<nav>`, `shrink-0` cho logo/avatar/settings để chỉ nav chịu nén, ẩn scrollbar của nav và
  `scrollIntoView({ inline: 'center' })` cho tab đang bật.

### Số version của app

- `apps/web/vite.config.ts`: `define: { __APP_VERSION__: JSON.stringify(<version đọc từ package.json>) }`
  — đọc bằng `readFileSync` trong config để không phụ thuộc `resolveJsonModule` của file cấu hình.
- `apps/web/src/vite-env.d.ts`: `declare const __APP_VERSION__: string;`
- Header: chữ `v1.5.0` kiểu mono đặt ngay sau nhãn PRO trong khối tiêu đề. Khối này vốn `hidden lg:block`
  nên màn hẹp không hiện version; tab Cập nhật là nơi luôn đọc được số bản trên mọi màn hình.
- Trang Cập nhật: số bản hiện trong nhãn "CẬP NHẬT PHIÊN BẢN" ở đầu trang, mốc đang chọn hiện ở đầu panel.
- `aria-orientation` của rail lấy từ `matchMedia('(min-width: 1024px)')` đo lúc mount và mỗi lần đổi cỡ cửa sổ,
  vì tab ẩn có thể mount với viewport 0×0 nên phải đo lại sau khi listener được gắn.
- Bump `version` lên `1.5.0` ở cả 4 `package.json` rồi `npm install --package-lock-only`
  để lockfile đồng bộ (`npm ci` trên CI sẽ kêu nếu lệch).

## Rủi ro và cách chặn

- **Quên bump `package.json`** ⇒ header nói dối. Chặn bằng test: version lớn nhất trong
  `index.json` phải khớp `version` của `apps/web/package.json`.
- **Trùng tên tệp tĩnh**: route `/changelog/<x>` chỉ chết khi tồn tại tệp `changelog/<x>`;
  các tệp nội dung đều đuôi `.md` và version có dấu chấm nên `v1.5.0` không đụng `v1.5.0.md`
  (không tồn tại). Test inventory vẫn đọc đúng tệp `.md`.
- **Cache**: `index.json` và `.md` fetch với `cache: 'no-cache'` nên sửa tệp tĩnh là thấy ngay;
  chỉ `__APP_VERSION__` là bake lúc build ⇒ bắt buộc build lại web khi bump.

## Kiểm thử

Thêm vào `apps/server/test/changelog.test.cjs`:

- `parseAppVersion`/`compareChangelogVersions`: chuỗi hợp lệ, thiếu `v`, số nhiều chữ số, chuỗi rác.
- `sortChangelogEntries`: semver giảm dần thắng ngày; thiếu version vẫn xếp theo ngày/id.
- Dữ liệu thật: mọi entry có `version` đúng định dạng, không trùng, `file` tồn tại trong
  `apps/web/public/changelog/`, và version cao nhất khớp `apps/web/package.json`.

## Không làm

- Không đổi parser markdown ngoài tiền tố nhãn trục mô tả ở phần bổ sung dưới.
- Không động backend/API nào (`/health` giữ nguyên payload).
- Không đưa lịch sử release vào DB; tệp tĩnh vẫn là nguồn duy nhất.
- Không tạo thẻ `.md` riêng cho từng version nhỏ lẻ — một mốc = một thẻ, như hiện tại.

---

# Bổ sung 12/12: nhãn trục Giao diện / Chức năng

## Vấn đề

- Một mốc phát hành thường trộn cả thay đổi hành vi lẫn thay đổi hình thức, đọc lướt không biết bản này
  đổi UI chỗ nào.
- Tách thành hai danh sách mốc riêng sẽ vỡ nguyên tắc "một mốc = một URL": hai trang cùng nói về v1.5.x,
  link chia sẻ dễ trỏ sai, cột tab đôi số lượng mốc.

## Quyết định

- Giữ MỘT danh sách mốc. Trục là nhãn ở cấp nhóm ý, không phải cấp mốc.
- Khai báo ngay trong tiêu đề markdown: `## Giao diện · Mới`, `## Chức năng · Sửa`. `readChangelogGroup`
  cắt tiền tố thành field `track`; tiêu đề hiển thị chỉ còn "Mới" / "Sửa".
- Thiếu tiền tố ⇒ `func`, nên thẻ cũ chưa gắn nhãn vẫn hiển thị hợp lý mà không phải sửa hàng loạt.
- Không thêm field `tracks` vào `index.json`: phải bảo trì tay và có thể nói lệch so với nội dung tệp `.md`.
- Panel chi tiết có dải chip `Tất cả · Chức năng · Giao diện` kèm số ý của từng trục, và nhãn nhỏ in cạnh
  mỗi tiêu đề nhóm.
- Lọc theo cụm (tiêu đề + các khối thuộc nó) chứ không theo từng khối, nếu không phần chữ sẽ rơi lại vào
  nhóm phía trên và đọc thành sai nội dung.
- Mốc nào không có nhóm thuộc trục nào thì chip của trục đó mờ và bấm không được. Đang lọc mà chuyển sang
  mốc không có trục đó thì tự quay về `Tất cả` thay vì để panel trắng. Dòng đếm đổi thành
  `4/9 điểm cập nhật` khi đang lọc.

## Hệ quả phải nhớ

- Gắn nhãn cho mốc cũ là sửa nội dung từng thẻ `.md`, không liên quan code. Quét CJK/Cyrillic trước khi commit.
- Nhóm lai (vừa UI vừa hành vi) phải tách thành `## Giao diện · …` và `## Chức năng · …`, mỗi nhóm lặp lại
  loại mốc. Ưu tách khi một bên có từ 2 ý trở lên; một ý lẻ thì xếp theo ý chính của nhóm.
- Bump version thì phải build lại web vì chip header bake từ `package.json` lúc build.

