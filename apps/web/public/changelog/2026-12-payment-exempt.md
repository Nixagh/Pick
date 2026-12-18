# Miễn nộp cho người bet thua

## Chức năng · Nút Miễn trong danh sách bet

- Mỗi dòng bet thua ở màn soạn có thêm nút **Miễn**. Người được miễn **vẫn nằm trong bảng** với đội, hạng và số tiền gạch ngang kèm chip `đã miễn`, nên bàn vẫn thấy ai được bỏ mà không phải sửa lại danh sách bet hay đổi % của kèo.
- Suất của người được miễn **không cộng thêm cho ai**: những người còn lại vẫn nộp đúng B, tổng phần bet giảm đúng số người bị miễn. Dòng công thức vì vậy đếm theo người còn nộp — `B = 4 người × 50.000 = 200.000 · miễn 1 người, mỗi người vẫn 50.000`.
- Khóa miễn là **tên người** (đã bỏ dấu, viết thường), nên một cái tên chỉ bấm miễn một lần và quyền miễn vẫn còn sau khi nạp lại dữ liệu trận. Miễn hết người bet thua thì phần bet về 0, các đội nhận như trận không có kèo.
- Trạng thái miễn hiện cả trong link chia sẻ và bản văn bản; nút bấm chỉ có ở màn soạn và không lọt vào ảnh xuất PNG.

## Giao diện · Dòng bet thua được miễn

- Cột **Miễn** chỉ xuất hiện khi đang soạn. Hàng bị miễn nền tối hơn, số tiền gạch ngang và giữ nguyên vị trí trong bảng thay vì bị ẩn đi.
- Đầu khối bet và dòng tổng của đội ghi thêm `· miễn K → P người nộp` để thấy luôn phần bet bớt đi bao nhiêu.
