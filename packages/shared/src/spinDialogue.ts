import type { PickEventType } from './types';

/**
 * Thoại của model nhân vật trong Spin V2. Đây là phụ đề diễn cảm, không phải
 * thông báo kết quả: câu `tease` cố tình không tiết lộ ai sẽ bị chọn.
 */
export interface SpinDialoguePack {
  /** Người đang bị nhắm/khoá nói khi hiệu ứng bắt chạy. */
  picked: string[];
  /** Câu của mồi quay (feint) khi bị nhấp rồi nhả. */
  feint: string[];
  /** Câu trêu của người an toàn lúc dạo chơi — không được lộ kết quả. */
  tease: string[];
  /** Câu công bố sau khi đã hiện kết quả, có placeholder {name}. */
  reveal: string[];
}

export type DialogueMoment = keyof SpinDialoguePack;

export const SPIN_DIALOGUE: Record<PickEventType, SpinDialoguePack> = {
  ufo: {
    picked: ['Ơ KÌA?!', 'KHÔNG PHẢI TÔI!', 'LÊN TÀU LUÔN?', 'A A A!'],
    feint: ['Suýt bị hút…', 'Trượt à? May ghê.', 'Tim tôi nhảy loạn.'],
    tease: ['Không phải tôi đâu nha…', 'Đèn xanh chưa ai?', 'Đứng đây cho vui thôi.'],
    reveal: ['Hoá ra {name} bị UFO bắt!', '{name} lên tàu luôn á!', 'Là {name} chứ không phải tôi!'],
  },
  lightning: {
    picked: ['SÉT ĐÁNH TÔI THẬT À?!', 'CHÁY TÓC RỒI!', 'AI GỌI TRỜI?'],
    feint: ['Suýt đen mặt.', 'Tránh được rồi!', 'Sét nhắm tôi à?'],
    tease: ['Trời vần vũ ghê…', 'Ai mang ô giùm tôi.', 'Không đứng gần cột đâu.'],
    reveal: ['Sét chọn {name}!', '{name} bị thiên lôi gọi tên!', 'Toé lửa phía {name} kìa!'],
  },
  sunbeam: {
    picked: ['Ôi sáng quá!', 'Được thiên vị à?', 'Tỏa sáng luôn!'],
    feint: ['Hụt mất hào quang.', 'Thôi lại rìa.', 'Suýt được chiếu.'],
    tease: ['Nắng xiên ai rồi?', 'Đứng đây mà cũng nóng.', 'Chói ghê…'],
    reveal: ['Hào quang chiếu {name}!', '{name} được trời chọn!', 'Sáng nhất là {name}.'],
  },
  police: {
    picked: ['CẢNH SÁT?!', 'Tôi không làm gì sai!', 'Đi luôn hả?'],
    feint: ['Trượt còng tay.', 'Không phải tôi!', 'Thôi tim đập lại.'],
    tease: ['Có đèn xanh kia!', 'Ai gọi 113?', 'Đừng còng tôi nha.'],
    reveal: ['{name} bị áp giải!', 'Cảnh sát còng {name} rồi!', '{name} đi làm biên bản.'],
  },
  tornado: {
    picked: ['CUỐN TÔI RỒI!', 'Xoay chóng mặt quá!', 'Nhẹ thôi mà!'],
    feint: ['Hụt bị cuốn.', 'Lốc đi hướng khác.', 'Còn đứng được, may!'],
    tease: ['Lốc tới hướng nào?', 'Nắm chặt tay vào.', 'Trời quay vòng vòng.'],
    reveal: ['Lốc cuốn {name} đi!', '{name} bị xoáy hút rồi!', 'Còn mình {name} bay trong lốc.'],
  },
  skibidi: {
    picked: ['KIA?!', 'CUỐN TÔI XUỐNG BỒN CẦU RỒI!', 'XẢ NƯỚC ĐÓ À?!', 'TÔI VỪA QUA MỘT LẦN!'],
    feint: ['Hụt, chưa bị cuốn.', 'Trượt xuống rìa thôi.', 'Thoát nạn, tim ơi đừng nhảy.'],
    tease: ['Sao toàn bộ nền là bồn cầu vậy?', 'Ngửi thấy mùi lạ lắm.', 'Đừng giật nước nha.'],
    reveal: ['{name} bị cuốn xuống bồn cầu rồi phóng lên!', '{name} vừa tắm xong, sạch bóng!', 'Xả nước một cái, {name} bay ngược lên.'],
  },
  hunter: {
    picked: ['CÓ NGƯỜI NGẮM TÔI!', 'VIÊN ĐÂU TIÊN LÀ CỦA TÔI!', 'NẰM XUỐNG!'],
    feint: ['Đạn lạc, còn sống.', 'Ống nhắm vừa lướt qua mặt.', 'Thở lại được rồi.'],
    tease: ['Kính nhắm đang quét đâu rồi?', 'Đứng thẳng là ăn đạn.', 'Ai đó nằm xuống đi.'],
    reveal: ['{name} trúng phát đạn đầu tiên!', 'Súng đã hạ {name}!', 'Từ đầu đến đuôi ống nhắm, {name} là mục tiêu.'],
  },
};

/**
 * Chọn câu theo seed để mọi client hiển thị giống nhau. Seed do server sinh
 * (`SpinResult.dialogueSeed`) cộng với id người chơi, tránh Math.random() làm
 * mỗi máy một kiểu và tránh lộ kết quả qua DOM trước phase xong.
 */
export const pickDialogueLine = (seed: number, lines: string[]): string => {
  if (!lines.length) return '';
  const index = Math.abs(Math.trunc(seed)) % lines.length;
  return lines[index] || '';
};

const hashKey = (value: string): number => {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};

/** Seed riêng cho từng người trong một lần quay, ổn định giữa các máy. */
export const dialogueSeedFor = (base: number, playerId: string): number =>
  (Math.abs(Math.trunc(base)) + hashKey(playerId)) % 1_000_003;

export const spinDialogueLines = (
  event: PickEventType,
  moment: DialogueMoment
): string[] => SPIN_DIALOGUE[event]?.[moment] || [];

export const speakDialogue = (
  event: PickEventType,
  moment: DialogueMoment,
  seed: number,
  name?: string
): string => {
  const line = pickDialogueLine(seed, spinDialogueLines(event, moment));
  return name ? line.replace(/\{name\}/g, name) : line;
};
