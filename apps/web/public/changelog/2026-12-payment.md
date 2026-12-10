# Bảng chia tiền tham khảo

## Mới

- Trang **Chia tiền** dựng bản tính chia chi phí cho một trận đã chốt: chọn trận, nhập tổng chi phí `T`, phần còn lại tự nạp theo đúng luật kèo mà trận đó đang dùng.
- Mỗi đội, mỗi người đều có số tiền riêng, kèm **toàn bộ bước tính** có số đã thay thế để đối chiếu từng dòng.
- Phần người bet thua tính theo **đầu người** (mặc định 5% tổng chi phí, admin chỉnh được trong cấu hình), không tính theo thành viên đội thua.
- Ảnh QR nạp tiền hiển thị trên bản chia sẻ, kèm **Copy ảnh** và **Tải ảnh**.

## Thứ tự bước tính

1. Trừ phần bet thua khỏi tổng chi phí nếu bet được tính nằm trong quỹ.
2. Cộng thêm hoặc trừ ra các khoản ngoại lệ tùy vị trí của bước **Ngoại lệ**.
3. Chia phần còn lại theo % của từng hạng thua; đội đồng điểm được gộp hạng rồi chia đều.

> Muốn đổi thứ tự, admin bấm chip **BET / NGOẠI LỆ / HẠNG** trong cấu hình; bảng luôn hiện công thức tương ứng.

## Ngoại lệ cho người ngoài cuộc

- Nhập theo **₫** hoặc **%** đều được, ô còn lại tự suy ra theo tổng chi phí; ô gõ cuối cùng là số chuẩn.
- Gõ tên để chọn từ tài khoản đang có trong hệ thống; danh sách gợi ý bỏ qua dấu và chữ in hoa.
- Người có tên trùng với dòng trong bảng sẽ được **làm sáng** dòng của mình khi mở link bằng tài khoản đó.

## Chia sẻ & lưu bảng

- Mỗi trận đúng **một link vĩnh viễn**; lưu lại lần sau sẽ ghi đè đúng bảng đó chứ không sinh link mới.
- Kho **Bảng đã lưu**: tìm theo mã trận, tiêu đề hoặc tháng, có phân trang và đổi tên tại chỗ. Mọi tài khoản đăng nhập đều thấy link của mọi người, kèm chip **Tất cả / Của tôi**.
- Xuất nhanh: **Copy bảng chữ** để dán vào nhóm chat, **Tải ảnh PNG** và **Copy ảnh** cho khối kết quả.
- Dải chip bên trái cho phép cuộn nhanh tới từng phần của bảng.

## Kèo & thống kê đi kèm

- Hạng kèo tính bằng điểm đã chấp theo kiểu hạng cạnh tranh: đội đồng điểm nhận cùng một hạng.
- Admin tích chọn tự do những hạng nào được tính thắng kèo cho từng thể thức, và có nút **Không chấp điểm**.
- Hồ sơ người chơi dùng **W-L-S** (thắng–thua–bỏ), bảng đối đầu liệt kê đầy đủ, gồm cả người chưa từng gặp.

> Bảng chia tiền chỉ mang tính tham khảo, không phải giao dịch; số liệu do người tạo bảng tự nhập và tự chịu trách nhiệm.
