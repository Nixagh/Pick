# Bốc Top bù trọng số và bảng chia tiền QR

## Chức năng · Bốc Top bù cho người chơi ít

- Ngoài trọng số theo cửa sổ N trận, mỗi người còn được nhân thêm **hệ số bù** nếu vào Top ít hơn mức trung bình của bàn. Số liệu lấy từ **20 trận đã kết thúc gần nhất** nên không phải lưu thêm bộ đếm nào, trận cũ vẫn tính được.
- Kỳ vọng của một người = **trung bình % vào Top của bàn × số trận người đó đã chơi**. Thiếu bao nhiêu thì bù **20% mỗi lượt thiếu**, trần **×2**; người chơi nhiều hơn mức trung bình **không bị phạt trừ**.
- Ví dụ bàn trung bình vào Top 40% số trận, một tài khoản mới chơi 10 trận và mới vào Top 2 lần → kỳ vọng 4 lượt, thiếu 2 lượt nên nhận **×1.4**.
- Chỉ đếm trận có ngày chốt **sau ngày tạo tài khoản**, nên người mới không bị lấy cả lịch sử trước đó ra so rồi nhận phần bù ảo. Trận thiếu ngày chốt thì dùng ngày tạo phòng thay thế.
- Thiếu ngày tạo tài khoản, chưa có trận nào sau ngày tạo, hoặc tên trùng khiến danh tính mơ hồ thì hệ số về **×1** — thà không bù còn hơn bù sai.
- Tỷ lệ nhìn thấy ở lobby và kết quả bốc thật dùng **chung một công thức**, nên con số hiển thị chính là con số đã áp.

## Chức năng · Ảnh QR cắt được thành hình vuông

- Dán hay chọn ảnh QR giờ mở **trình cắt vuông** thay vì nạp thẳng: **lăn chuột để zoom**, **kéo để dịch**, thanh kéo chỉnh zoom và xoay, có nút **xoay ±90°** và **Đặt lại**.
- Khung cắt luôn là ô vuông có **vùng trắng quanh mã** nên ảnh xuất ra quét được bằng điện thoại, kể cả khi ảnh gốc chữ nhật hoặc xoay ngược.
- Ảnh gốc được phép nặng tới **4MB** rồi mới hạ xuống; nếu sau khi cắt vẫn vượt trần lưu thì báo rõ là phải zoom ra, không âm thầm bỏ ảnh.
- Đang cắt sai vẫn bấm **Đặt lại** để về ảnh gốc, hoặc **Hủy** để giữ nguyên ảnh cũ.

## Chức năng · Ảnh xuất ra có lề

- **Tải ảnh PNG** và **Copy ảnh** của bảng giờ chèn thêm **viền tối** quanh toàn bộ nội dung, không còn dính sát mép khung như trước. Mép dưới rộng gấp ~1.8 lần ba mép còn lại để dòng cuối không bị cắt khi dán vào nhóm chat.
- Nút **Copy ảnh QR** và **Tải ảnh QR** cũng tự cộng **viền trắng** quanh mã, nên bảng cũ dán QR nền trong suốt vẫn quét và gửi vào nhóm chat được.
- Trang chạy HTTP (bản deploy theo IP) không có Clipboard API, nên **Copy ảnh** rơi sang đường dự phòng chọn ảnh rồi copy; nếu trình duyệt vẫn chặn thì báo rõ nguyên nhân và gợi ý chuột phải vào ảnh, không im lặng thất bại.
- Nút **Copy link chia sẻ** trước đây bị lỗi hẳn trên HTTP; giờ dùng chung đường dự phòng copy chữ nên bấm vẫn ăn.

## Chức năng · Gợi ý người ngoài cuộc

- Khối **Ngoại lệ** liệt kê sẵn **những tài khoản của hệ thống nhưng không có mặt trong phòng trận đó** thành chip. Bấm một chip là sinh dòng thật với **5% của T**, hướng **Nộp thêm**.
- Dòng gợi ý sửa % / đổi tiền / đổi hướng / xóa y hệt dòng nhập tay, và đã thêm rồi thì chip biến mất để không tạo trùng người. Người chưa có tài khoản thì vẫn gõ tên ở ô thường như cũ.
- Danh sách lấy từ API **danh tính toàn hệ thống** (tối đa 500 tài khoản, chỉ id và tên hiển thị), nạp một lần rồi cache 5 phút. Người đang đứng trong phòng bị loại theo **id tài khoản**, trùng tên cũng bị loại kể cả khác id — so theo **tên đã bỏ dấu và in hoa**.

## Chức năng · Danh sách trận nhẹ và có màn chờ

- Ô chọn trận nạp qua API riêng chỉ trả **mã trận, thời điểm chốt và tên đội**, không kéo theo kèo, xếp hạng, poster của cả trang nên mở nhanh hơn nhiều.
- Lúc đang tải danh sách, dropdown hiện **dòng chờ** và tự tắt nút; lỗi thì có sẵn nút **Thử lại** ngay trong ô.
- Chọn trận xong hiện **màn chờ nạp dữ liệu trận** kèm đúng mã đang tải, hết tải mới dựng bảng — không còn cảnh bảng trống trơn không rõ đang chờ hay chưa có gì.

## Giao diện · Phóng to ảnh QR đã nạp

- Bấm vào ảnh QR thu nhỏ (ở màn soạn lẫn trên bảng chia sẻ) mở **khung phóng to**: lăn chuột hoặc bấm nút để zoom tới **10×**, kéo để xem góc, **nhấp đúp** để về 1×.
- Ảnh đã nạp vẫn bấm **Chỉnh cắt vuông** để cắt lại mà không phải nạp lại từ đầu.

## Giao diện · Ô gõ tên người ngoài cuộc

- Danh sách gợi ý tài khoản giờ **đóng hẳn** sau khi chọn người, bấm ra ngoài hoặc Escape; trước đây nó tự mở lại vì lượt tìm kế tiếp chạy theo tên vừa chọn.
- Rê chuột vào chip trọng số trong danh sách người chơi để đọc chuỗi suy ra con số đó: **gốc × bao nhiêu · mấy trận vào Top trên mấy trận sau ngày tạo · trung bình bàn bao nhiêu · bù × mấy**.
- Khối cấu hình chọn người vào Top trong lobby ghi rõ luật bù bằng chữ: **bù người chơi ít trong 20 trận sau ngày tạo tài khoản · tối đa ×2**.
