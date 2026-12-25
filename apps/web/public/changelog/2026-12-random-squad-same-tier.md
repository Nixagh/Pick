# Đội trưởng cùng Tier khi Ngẫu nhiên ra Đội & hiện lại cột Hòa (D)

## Chức năng · Chọn đội trưởng cùng Tier cho trận Đội

- Khi chọn thể thức **Ngẫu nhiên** và quay ra **Đội** (2×4, cờ đội trưởng pick người đang bật), hệ thống nay bốc **2 đội trưởng cùng Tier** thay vì bốc ngẫu nhiên thuần trong cả Top 8. Người đầu tiên được chọn đều từ toàn bộ Top 8, người thứ hai lấy cùng nửa điểm (T1 hoặc T2) để hai đội trưởng cân sức trước khi vào Snake Draft.
- Chế độ bốc tier luôn đặt về ngẫu nhiên giữa hai nửa điểm, không bị dính cấu hình `Tier 1` / `Tier 2` còn sót từ phòng trước.
- Khi bấm đặt lại phòng để chơi ván mới ở thể thức **Ngẫu nhiên**, trạng thái thể thức và chế độ đội trưởng của ván trước được dọn sạch về mặc định phòng chờ.

## Giao diện · Hiện lại D trong W-L-D-S và đồng bộ nhãn

- Đưa lại phần hòa **D** vào toàn bộ các chỗ đang hiển thị `W - L - S` thành **W - L - D - S** (cột bảng xếp hạng có hỗ trợ sắp xếp theo `D`, thẻ thống kê trong trang Tài khoản và modal Chi tiết người chơi), kèm mở rộng cột bảng xếp hạng để 4 nút sắp xếp không bị xuống dòng.
- Cập nhật nhãn ở bảng cấu hình phòng chờ, tiêu đề màn xác lập đội trưởng, dòng tóm tắt sau trận và mô tả trong cài đặt Admin để nêu rõ 2 đội trưởng cùng Tier khi ra Đội.
