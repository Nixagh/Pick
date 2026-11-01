const path = require('path');
const dotenv = require('dotenv');

/**
 * Script ops chạy ở hai chỗ khác nhau: máy dev/QA có `apps/server/.env`, còn PROD
 * (chỉ nhận `dist` + script) đặt `.env` ngay gốc container. Nạp cả hai theo thứ tự
 * ưu tiên file của workspace trước, dotenv không ghi đè biến đã có.
 */
module.exports = () => {
  dotenv.config({ path: path.resolve(__dirname, '../.env') });
  dotenv.config({ path: path.resolve(__dirname, '../../.env') });
};
