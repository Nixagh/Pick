# Bảng chia tiền tham khảo

## Mới

- Trang **Chia tiền** dựng bản tính chia chi phí cho một trận đã chốt: chọn trận, nhập tổng chi phí `T`, phần còn lại tự nạp theo đúng luật kèo mà trận đó đang dùng.
- Mỗi đội, mỗi người đều có số tiền riêng, kèm **toàn bộ bước tính** có số đã thay thế để đối chiếu từng dòng.
- Phần người bet thua tính theo **đầu người** (mặc định 5% tổng chi phí, admin chỉnh được trong cấu hình), không tính theo thành viên đội thua.
- Ảnh QR nạp tiền hiển thị trên bản chia sẻ, kèm **Copy ảnh** và **Tải ảnh**.

## Màn soạn và kho link tách riêng

- Bấm tab **Chia tiền** luôn mở màn danh sách link — kho bảng của mọi người, kèm nút **Lập bảng chia tiền**.
- Màn soạn có đường riêng `/payment/new` và **không** hiển thị kho link nữa; khối **Chọn trận đã kết thúc** nằm ngay đầu trang nên đổi trận không phải cuộn xuống cuối bảng.
- Nút **← Danh sách link** đưa về `/payment`; bấm Quay lại của trình duyệt cũng đi đúng. Mở thẳng `/payment/new` hay `/payment/<MÃ>` đều chạy.
- Đang soạn dở mà đổi sang tab khác rồi quay lại thì bảng nháp vẫn còn nguyên.
- Bảng đội xếp theo **hạng trận** (hạng 1 trên đầu) bất kể thứ tự đội được nhập; các đội đồng điểm vẫn đứng cạnh nhau và % dư của nhóm rơi vào đội cuối dải.

## Bet đầu người giữ đúng % đã chọn

- Trước đây mỗi lần gõ thêm một chữ số vào **Tổng tiền (T)**, ô % bị nhảy theo (5% → 10%) vì % bị suy ngược từ số tiền đã làm tròn. Nay % chỉ đổi khi bạn trực tiếp sửa ô %.
- Đổi T thì **BET ĐẦU NGƯỜI (B)** được tính lại theo % đang giữ: B = % × T. Nhập % trước rồi nhập T cũng ra cùng kết quả, ví dụ 12% × 250.000 = 30.000.

## Thứ tự bước tính

1. Trừ phần bet thua khỏi tổng chi phí nếu bet được tính nằm trong quỹ.
2. Cộng thêm hoặc trừ ra các khoản ngoại lệ tùy vị trí của bước **Ngoại lệ**.
3. Chia phần còn lại theo % của từng hạng thua; đội đồng điểm được gộp hạng rồi chia đều.

> Muốn đổi thứ tự, admin bấm chip **BET / NGOẠI LỆ / HẠNG** trong cấu hình; bảng luôn hiện công thức tương ứng.

## Admin đặt sẵn thứ tự bước tính

- Tab **Chia tiền** trong trang quản trị có thêm khối **Thứ tự bước tính mặc định** cho từng thể thức: kéo chip (hoặc bấm mũi tên trên chip) để đổi thứ tự **Bet thua / Ngoại lệ / Chia theo hạng**, bấm chip Bet để chọn tính **trong T** hay **ngoài T**.
- Đổi chip thì chế độ **Thứ tự tính tiền** bên dưới tự khớp theo, chọn chế độ thì chip xếp lại; nút **Về thứ tự của chế độ đang chọn** đưa khối về đúng chế độ đang bật.
- Cấu hình lưu ở đây thành mặc định cho phòng tạo về sau: bảng chia tiền của phòng mới mang đúng thứ tự chip và vị trí của khoản bet, còn trận đã chốt vẫn giữ mẫu của chính nó.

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

## Nhãn tab Đối đầu rõ hơn

- Bảng đối đầu đếm theo **đội của người xem**: đội nào về nhất trận đó thì đội đó thắng, các đội còn lại đều thua. Vì vậy hai hồ sơ mở cho nhau không cần cộng vế.
- Chip nay ghi **Mình thắng / Mình thua / Hòa** và hiện thêm **(cùng thua n)** khi có trận cả hai đội đều không về nhất — đúng phần chênh mà hai bên thấy khác nhau.
- Ô hạng ghi **Mình hạng TB** để rõ đó là hạng trung bình của người xem trong các trận gặp người đó.

> Bảng chia tiền chỉ mang tính tham khảo, không phải giao dịch; số liệu do người tạo bảng tự nhập và tự chịu trách nhiệm.
