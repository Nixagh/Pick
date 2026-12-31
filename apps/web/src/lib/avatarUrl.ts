const SERVER_URL = import.meta.env.VITE_BACKEND_URL || '';

/**
 * Ảnh upload lưu dạng đường dẫn so với API (`/media/avatars/...`) để dữ liệu không phụ thuộc
 * origin; khi hiển thị phải ghép tiền tố backend (giống ảnh huy hiệu). Data URL cũ giữ nguyên.
 */
export const resolveAvatarUrl = (url?: string): string | undefined => {
  if (!url) return url;
  if (url.startsWith('/media/avatars/')) {
    return `${SERVER_URL.replace(/\/+$/, '')}${url}`;
  }
  return url;
};
