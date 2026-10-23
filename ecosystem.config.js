module.exports = {
  apps: [
    {
      name: 'autochess-banpick-system',
      // Trỏ thẳng đến file chạy đã build xong (giúp PM2 quản lý tiến trình node chuẩn xác 100%)
      script: './apps/server/dist/index.js',
      cwd: __dirname,
      
      env_file: './.env',
      env_production: {
        NODE_ENV: 'production',
        PORT: 10058, // Hoặc để trống để nó nhận từ file .env / biến môi trường hệ thống
        // Backend chạy sau Nginx 1 hop; bật để rate limit dùng đúng IP người dùng
        TRUST_PROXY: '1',
      },

      max_memory_restart: '1G',
      out_file: './logs/pm2-out.log',
      error_file: './logs/pm2-error.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
    }
  ]
};