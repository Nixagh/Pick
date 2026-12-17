/**
 * PROD chạy `http://IP:port` nên trang không phải secure context:
 * `crypto.randomUUID` và `navigator.clipboard` đều không tồn tại ở đó.
 */

/** UUID v4, dùng WebCrypto khi được phép và tự sinh từ getRandomValues khi không. */
export const newId = (): string => {
  const webCrypto = globalThis.crypto;
  if (typeof webCrypto?.randomUUID === 'function') return webCrypto.randomUUID();

  const bytes = new Uint8Array(16);
  if (webCrypto?.getRandomValues) {
    webCrypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

/** Copy ảnh vào clipboard; trả false khi API không tồn tại (HTTP) hoặc bị từ chối. */
export const copyImage = async (blob: Blob): Promise<boolean> => {
  try {
    const itemCtor = (globalThis as unknown as { ClipboardItem?: typeof ClipboardItem }).ClipboardItem;
    if (!navigator.clipboard?.write || typeof itemCtor !== 'function') return false;
    await navigator.clipboard.write([new itemCtor({ 'image/png': blob })]);
    return true;
  } catch {
    return false;
  }
};

/**
 * Đường dự phòng cho origin không phải secure context: `navigator.clipboard` không tồn tại
 * ở HTTP nên Clipboard API hết cửa, nhưng chọn `<img>` rồi `execCommand('copy')` thì vẫn chạy.
 * Ảnh phải được render thật (display:none làm Range mất tác dụng) nên nhét xuống góc, nhỏ xíu.
 */
const copyImageBySelection = (blob: Blob): Promise<boolean> =>
  new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = document.createElement('img');
    const finish = (ok: boolean): void => {
      img.remove();
      URL.revokeObjectURL(url);
      window.getSelection()?.removeAllRanges();
      resolve(ok);
    };
    img.setAttribute('aria-hidden', 'true');
    img.style.position = 'fixed';
    img.style.right = '0';
    img.style.bottom = '0';
    img.style.width = '1px';
    img.style.height = '1px';
    img.style.opacity = '0';
    img.style.pointerEvents = 'none';
    img.onerror = () => finish(false);
    img.onload = () => {
      document.body.appendChild(img);
      try {
        const range = document.createRange();
        range.selectNode(img);
        const selection = window.getSelection();
        if (!selection) return finish(false);
        selection.removeAllRanges();
        selection.addRange(range);
        finish(document.execCommand('copy'));
      } catch {
        finish(false);
      }
    };
    img.src = url;
  });

/** Copy ảnh kèm đường dự phòng cho môi trường HTTP; trả false khi hết cách. */
export const copyImageBlob = async (blob: Blob): Promise<boolean> =>
  (await copyImage(blob)) || copyImageBySelection(blob);

/** Copy có đường dự phòng cho môi trường HTTP; trả false nếu thất bại hoàn toàn. */
export const copyText = async (text: string): Promise<boolean> => {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Clipboard API từ chối (quyền hoặc ngữ cảnh) thì rơi xuống textarea bên dưới.
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
};
