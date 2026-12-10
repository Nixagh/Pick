import { foldSheetName } from '@banpick/shared';
import { UserModel } from '../models/User.model';

export interface UserSuggestion {
  userId: string;
  displayName: string;
}

/** Dưới 2 ký tự thì kết quả quá rộng, để client hiện thông báo gõ tiếp. */
export const SUGGEST_MIN_QUERY = 2;
export const SUGGEST_LIMIT = 10;

const VN_GLYPHS =
  'aàáảãạăằắẳẵặâầấẩẫậeèéẻẽẹêềếểễệiìíỉĩịoòóỏõọôồốổỗộơờớởỡợuùúủũụưừứửữựyỳýỷỹỵdđ';

/** Chữ cái thường → mọi cách viết có dấu của nó, để "cau thu" vẫn khớp "Cầu Thủ". */
const VARIANTS_BY_LETTER = (() => {
  const map = new Map<string, string>();
  for (const glyph of VN_GLYPHS) {
    const base = foldSheetName(glyph);
    if (!base) continue;
    map.set(base, `${map.get(base) ?? ''}${glyph}`);
  }
  return map;
})();

const escapeLiteral = (value: string): string => value.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');

/**
 * Biến chuỗi tìm kiếm đã bỏ dấu thành regex chịu dấu. Trả null khi query quá ngắn.
 * Cờ `i` tự trải ký tự hoa cho cả nhóm nên trong lớp ký tự chỉ cần viết thường.
 */
export const buildFoldedRegex = (raw: string): RegExp | null => {
  const folded = foldSheetName(String(raw ?? ''));
  if (folded.length < SUGGEST_MIN_QUERY) return null;
  const tokens = folded.split(' ').map((token) =>
    Array.from(token)
      .map((char) => {
        const variants = VARIANTS_BY_LETTER.get(char);
        return variants ? `[${escapeLiteral(variants)}]` : escapeLiteral(char);
      })
      .join('')
  );
  return new RegExp(tokens.join('\\s+'), 'i');
};

/** Gợi ý tài khoản cho ô ngoại lệ: chỉ id và tên hiển thị, không lộ email/điểm/gameId. */
export const suggestUsers = async (raw: string): Promise<UserSuggestion[]> => {
  const pattern = buildFoldedRegex(raw);
  if (!pattern) return [];
  const docs = await UserModel.find({ $or: [{ displayName: pattern }, { username: pattern }] })
    .select('_id displayName')
    .sort({ displayName: 1 })
    .limit(SUGGEST_LIMIT)
    .lean();
  return docs
    .map((doc: any) => ({ userId: String(doc?._id ?? ''), displayName: String(doc?.displayName ?? '') }))
    .filter((entry) => entry.userId && entry.displayName);
};
