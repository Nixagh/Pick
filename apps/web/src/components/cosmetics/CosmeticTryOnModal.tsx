import React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import {
  COSMETIC_CATEGORY_LABELS,
  type CosmeticCategory,
  type CosmeticDefinitionView,
  type PlayerCosmetics,
} from '@banpick/shared';
import { useModalA11y } from '../../hooks/useModalA11y';
import { BADGE_RARITY_LABELS } from '../../lib/badgeUi';
import { IdentityPreview } from '../preview/IdentityPreview';

const KEY_BY_CATEGORY: Record<CosmeticCategory, keyof PlayerCosmetics> = {
  FRAME: 'frameId',
  ACCESSORY: 'accessoryId',
  NAMEPLATE: 'nameplateId',
  NAME_COLOR: 'nameColorId',
  NAME_FONT: 'nameFontId',
};

interface CosmeticTryOnModalProps {
  item: CosmeticDefinitionView;
  category: CosmeticCategory;
  equipped: PlayerCosmetics;
  displayName: string;
  avatarUrl?: string;
  owned: boolean;
  busy: boolean;
  onEquip: () => void;
  onClose: () => void;
}

/** Ngắm trước một món trên đúng avatar + tên của mình, không đổi trạng thái trang bị. */
export const CosmeticTryOnModal: React.FC<CosmeticTryOnModalProps> = ({
  item,
  category,
  equipped,
  displayName,
  avatarUrl,
  owned,
  busy,
  onEquip,
  onClose,
}) => {
  const containerRef = useModalA11y<HTMLDivElement>(onClose);
  const preview: PlayerCosmetics = {
    ...equipped,
    [KEY_BY_CATEGORY[category]]: item.id,
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Thử ${item.name}`}
        className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 px-5 py-4">
          <div className="min-w-0">
            <h3 className="truncate text-lg font-bold text-white">Thử · {item.name}</h3>
            <p className="mt-0.5 text-xs text-slate-400">
              {COSMETIC_CATEGORY_LABELS[category]} · {BADGE_RARITY_LABELS[item.rarity]}
              {!owned && ' · chưa sở hữu'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
            aria-label="Đóng"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <IdentityPreview
              displayName={displayName}
              avatarUrl={avatarUrl}
              cosmetics={preview}
              size="lg"
            />
          </div>
          <p className="text-[11px] text-slate-500">
            Bộ đang xem ghép món này vào các ngoại trang hiện tại. Bấm “Trang bị” mới lưu thay đổi.
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={!owned || busy}
              onClick={onEquip}
              className="rounded-xl bg-gradient-to-r from-brand-500 to-emerald-400 px-4 py-2 text-xs font-black text-slate-950 hover:from-brand-600 hover:to-emerald-500 disabled:opacity-50"
            >
              {owned ? 'Trang bị món này' : 'Chưa sở hữu'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};
