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

## 5. Quyết định của user (lượt 2, 2026-11-04)

- Thu "Điểm hạng theo đội" + block series thành thẻ 1 dòng mở modal: **giữ nguyên**, không làm.
- Densify các thẻ đội/kèo sau khi khóa trận: **làm**.

## 6. Bổ sung lượt 2

- **Gập "Nâng cao" tự cuộn lại vị trí**: khi đóng, nút toggle được
  `scrollIntoView({block:'start'})` sau 60ms. Lý do: phần dưới co ngắn nên trình duyệt clamp
  `scrollTop` và đẩy view xuống đáy trang, host mất bối cảnh vừa làm. Đo: trước khi đóng toggle ở
  `top: -567` (scrollY 2134); sau khi đóng scrollY 1516 và toggle hiện ở `top: 51`.
- **Sub-nav thành rail dọc nổi bên trái**: `fixed left-3 top-1/2 -translate-y-1/2` + `hidden xl:block`
  (rail chỉ bật khi gutter hai bên của khung `max-w-5xl` còn đủ ~128px nên không đè nội dung).
  Dưới ngưỡng `xl` vẫn dùng thanh ngang `sticky top-0` (`xl:hidden`) vì không còn chỗ cho rail.
  Đo ở viewport panel 590px: wrapper rail `display: none`, thanh ngang `display: block`, mỗi bản 5 chip.
- **Densify sau khi chốt series** (`summary.ranking.finalizedAt`):
  - Thẻ đội: padding 24→14px, bỏ nhãn "Đội N"/"Tổng điểm", badge A/B 48→32px, mỗi người chơi thành
    chip tròn (avatar 24px + tên + vương miện Captain + điểm + nút chi tiết) thay vì một dòng cao.
    A/B trên cùng phòng `66AX3T` (4 người): block chia đội **566px khi chưa chốt → 250px khi chốt**.
  - Thẻ kèo (khi `betsLocked`): padding 16→10px, bỏ dải avatar người cược và dòng "N người cược"
    (danh sách chi tiết tự mở khi chốt nên không mất dữ liệu), số người + điểm kèo dồn một dòng.
  - Đổi duy nhất về thông tin: chip compact **bỏ badge Tier** (vẫn xem qua nút chi tiết và ảnh recap).
- Kiểm chứng lượt 2: build web đạt, eslint 0 error; QA `qa.badge01` + 3 đối thủ socket (phòng
  `66AX3T`): mở 3 đợt Tộc/Hệ → khóa cả 3 trận → series chốt → layout densify hiện đúng như đo;
  mở khóa 1 trận để đối chiếu thì layout trở về dạng dòng cao.

## 7. Chỉnh lượt 3 (2026-11-04)

- **Rail sub-nav phải nổi thật**: bản `fixed` nằm trong cây DOM của Summary vẫn bị "cuộn tới mức
  mới thấy, cuộn quá thì mất", nên giờ render bằng `createPortal(..., document.body)` như bong
  bóng chat — là con trực tiếp của `body`, không tổ tiên nào (transform/overflow) giữ lại được.
  Đã kiểm chứng trên phòng QA: `body > nav[aria-label="Điều hướng Summary"]` tồn tại ở màn Summary.
  Rail vẫn `hidden xl:flex` (cần gutter 128px), dưới `xl` dùng thanh ngang `sticky top-0`.
- **Khoảng cách chip**: rail `gap-1 -> gap-2`, thanh ngang `gap-1.5 -> gap-2`.
- **Kèo đã chốt không bị rỗng**: thẻ đội khi `betsLocked` vẫn hiển thị dải avatar người cược ở cỡ
  nhỏ (tối đa 4 + "+N") thay vì ẩn hẳn; dòng "N người cược / Kèo thắng-thua" chỉ bỏ khi chốt vì
  số người đã nằm trên một dòng tiêu đề. Nút "Xem chi tiết / Thu gọn" giữ nguyên để người dùng tự
  chọn tổng quan hay bảng chi tiết.
- Kiểm chứng: build web đạt, eslint 0 error. Phần tổng quan kèo lúc chốt **mới xác minh cấu trúc**
  (build + DOM render bình thường, không lỗi console) chứ chưa có bet thật để xem trực tiếp: phòng
  QA `FKBT56` chỉ 4 người nên tất cả đều vào đội, điều kiện `isPlayerEligibleToBet` chặn đặt kèo;
  tài khoản vào sau bị từ chối "Người chơi không ở trong phòng". Cần phòng 6 người (Top 4) để thấy
  cả hai trạng thái.
