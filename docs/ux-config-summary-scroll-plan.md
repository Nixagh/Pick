# Kế hoạch UX: giảm cuộn cho Cấu hình phòng và màn Summary

Nhánh: `feat/ux-config-summary-scroll` (2026-11-04). Bối cảnh: hai khu vực dài nhất app là
`apps/web/src/components/lobby/LobbyConfigPanel.tsx` (12 khối xếp dọc, tới ~1400px) và
`apps/web/src/components/SummaryView.tsx` (banner + hero + lưới đội + BetPanel + chốt kèo +
draft timeline + Tộc/Hệ + RankingPanel + nút hành động, >2500px). Người dùng phải cuộn nhiều
để bấm nút quay và để tới phần xếp hạng.

## 1. Cấu hình phòng (`LobbyConfigPanel.tsx`)

- Tách **Cơ bản / Nâng cao**.
  - Cơ bản (luôn hiện): Thể thức chia đội (2/3/4 đội), Số người Top N, Cách chia đội,
    Cách Ban/Pick (kèm "Chỉ đầu draft"/"Mỗi lượt pick"), Tộc/Hệ ở Summary (kèm quy tắc trùng).
  - Nâng cao (collapse): Hình thức chọn Đội trưởng (+ bậc thầy cùng Tier), Thời gian đếm ngược,
    Cân bằng lượt chơi, Chế độ quay (Spin Mode + Theme), Tên đội, Đội trưởng pick trước,
    Quy tắc Snake Draft.
- Trạng thái collapse lưu `localStorage` key `banpick.lobby.advanced` (mặc định đóng),
  có nhãn đếm số mục đang ẩn để host biết còn gì chưa xem.
- **Thanh hành động dính đáy**: khối "Bắt đầu Quay..." chuyển thành `sticky bottom-0` bên trong
  card, kèm 1 dòng tóm tắt cấu hình đang chọn (số đội · Top N · chia đội · ban/pick · tộc hệ)
  và vẫn giữ cảnh báo "n người phải nghỉ". Non-host vẫn thấy dòng chờ như cũ.

Ràng buộc: không đổi API/config semantics, không đổi điều kiện ẩn hiện vốn có
(`isAutoAssign`, `isEachPick`, `teamCount === 2`), không đổi thứ tự ưu tiên validate phía server.

## 2. Màn Summary (`SummaryView.tsx`)

- **Sub-nav dính đỉnh** `sticky top-0` với các mục: Chia đội · Kèo · Tộc/Hệ · Xếp hạng
  (+ Lịch sử pick khi có `draftHistory`). Bấm là `scrollIntoView` tới block, block đích đặt
  `scroll-mt-16` để không bị nav che.
- Đánh dấu mục đang xem bằng `IntersectionObserver` (không dùng thư viện mới).
- Nav chỉ là điều hướng: mọi block vẫn render đầy đủ, không ẩn nội dung, giữ hành vi cho khán giả.

## 3. Kiểm chứng

- Build web + lint 0 error.
- QA bằng trình duyệt in-app ở 2 bề rộng (panel hẹp ~590px và desktop): đo `scrollHeight`
  trước/sau của khung cấu hình, chụp trạng thái collapse, bấm thử từng mục nav và xác nhận
  `scrollTop` thay đổi đúng block; console không lỗi mới.

## 4. Kết quả đo khi triển khai (viewport panel 521px, QA `qa.badge01` phòng `5VF67M`)

- Cấu hình phòng: card **953px** khi gập ↔ **1553px** khi mở (document 1592px ↔ 2192px) —
  tiết kiệm 600px chiều dài (~39%) cho lần mở phòng thường dùng. Nhãn `Nâng cao` có dòng liệt kê
  nội dung bị ẩn; trạng thái lưu `banpick.lobby.advanced` (đo được giá trị `1` sau khi bấm mở).
- Thanh hành động `sticky bottom-0`: khi cuộn vào vùng card, nút quay luôn nằm trong màn hình
  (barTop 409 với viewport 521) kèm dòng tóm tắt thật:
  `2 đội · Top 8 · Đội trưởng chọn người · Captain ngẫu nhiên · Snake Draft · Host chọn Tộc/Hệ`.
- Summary: document 2566px với 4 người chơi. Nav sinh 5 chip `Chia đội · Kèo · Lịch sử pick ·
  Tộc/Hệ · Xếp hạng`; bấm "Xếp hạng" → `scrollY` 1929, nav dính ở `top: 0`, đỉnh block 96px
  (không bị nav che), chip active đúng; bấm "Chia đội" → `scrollY` 451, active chuyển theo.
- Build web đạt, eslint 0 error. Không đổi API/config, không đổi điều kiện ẩn hiện cũ,
  không thêm dependency.

## 5. Chưa làm (để dành, cần chốt trước)

- Thu gọn "Điểm hạng theo đội" + block kết quả series thành thẻ 1 dòng mở modal, và chế độ
  "densify" các thẻ đội/kèo sau khi đã khóa trận — hai việc này ẩn bớt nội dung nên chưa tự làm.
