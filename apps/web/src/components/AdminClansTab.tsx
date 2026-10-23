import React, { useState, useRef } from 'react';
import { Plus, Edit2, Trash2, Save, X, RefreshCw, Upload, ImageIcon } from 'lucide-react';
import { Clan } from '@banpick/shared';
import { invalidateClansCache } from '../hooks/useClans';
import { adminFetch } from '../lib/adminApi';
import { notify } from '../store/useToastStore';
import { confirmAction } from '../store/useConfirmStore';

const SERVER_URL = import.meta.env.VITE_BACKEND_URL || '';

interface ClanFormData {
  id: string;
  name: string;
  description: string;
  imageBase64: string;
  imageMimeType: string;
  order: number;
}

const EMPTY_FORM: ClanFormData = {
  id: '',
  name: '',
  description: '',
  imageBase64: '',
  imageMimeType: 'image/png',
  order: 0,
};

interface AdminClansTabProps {
  clans: Clan[];
  loading: boolean;
  onReload: () => void;
}

export const AdminClansTab: React.FC<AdminClansTabProps> = ({ clans, loading, onReload }) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ClanFormData>(EMPTY_FORM);
  const [isCreating, setIsCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── Image upload helper ──────────────────────────────────────────────────────
  const handleImageFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUri = e.target?.result as string;
      const [header, b64] = dataUri.split(',');
      const mime = header.match(/:(.*?);/)?.[1] ?? 'image/png';
      setForm((f) => ({ ...f, imageBase64: b64, imageMimeType: mime }));
      setPreviewUrl(dataUri);
    };
    reader.readAsDataURL(file);
  };

  const openEdit = (clan: any) => {
    // clan.image is a data-URI from server; extract base64 part
    let b64 = '';
    let mime = 'image/png';
    if (clan.image && clan.image.startsWith('data:')) {
      const [header, data] = clan.image.split(',');
      b64 = data ?? '';
      mime = header.match(/:(.*?);/)?.[1] ?? 'image/png';
    }
    setForm({
      id: clan.id,
      name: clan.name,
      description: clan.description ?? '',
      imageBase64: b64,
      imageMimeType: mime,
      order: clan.order ?? 0,
    });
    setPreviewUrl(clan.image ?? '');
    setEditingId(clan.id);
    setIsCreating(false);
  };

  const openCreate = () => {
    setForm({ ...EMPTY_FORM, order: clans.length });
    setPreviewUrl('');
    setIsCreating(true);
    setEditingId(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setIsCreating(false);
    setForm(EMPTY_FORM);
    setPreviewUrl('');
  };

  // ── API calls ────────────────────────────────────────────────────────────────
  const handleSave = async () => {
    if (!form.name.trim()) return notify.warning('Tên là bắt buộc');
    if (isCreating && !form.id.trim()) return notify.warning('ID là bắt buộc');

    setSaving(true);
    try {
      const body = {
        name: form.name.trim(),
        description: form.description.trim(),
        imageBase64: form.imageBase64 || undefined,
        imageMimeType: form.imageMimeType,
        order: form.order,
        ...(isCreating ? { id: form.id.trim() } : {}),
      };

      const url = isCreating
        ? `${SERVER_URL}/api/clans`
        : `${SERVER_URL}/api/clans/${editingId}`;
      const method = isCreating ? 'POST' : 'PATCH';

      const res = await adminFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Lỗi khi lưu');

      invalidateClansCache();
      onReload();
      cancelEdit();
      notify.success(isCreating ? 'Đã thêm tộc/hệ mới' : 'Đã lưu tộc/hệ');
    } catch (err: any) {
      notify.error('Lỗi: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    const confirmed = await confirmAction({
      title: 'Xóa tộc/hệ',
      message: `Xóa tộc/hệ "${name}"?`,
      confirmLabel: 'Xóa',
      tone: 'danger',
    });
    if (!confirmed) return;
    setDeletingId(id);
    try {
      const res = await adminFetch(`${SERVER_URL}/api/clans/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Lỗi khi xóa');
      invalidateClansCache();
      onReload();
    } catch (err: any) {
      notify.error('Lỗi: ' + err.message);
    } finally {
      setDeletingId(null);
    }
  };

  // ── Render ───────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold text-white">Quản lý Tộc / Hệ</h3>
          <p className="text-xs text-slate-400">Thêm, sửa, xóa tộc/hệ. Hình ảnh được lưu trực tiếp trên server.</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={onReload}
            disabled={loading}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Tải lại</span>
          </button>
          <button
            onClick={openCreate}
            className="px-3 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-xs text-slate-950 font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Thêm mới</span>
          </button>
        </div>
      </div>

      {/* Create / Edit Form */}
      {(isCreating || editingId) && (
        <div className="p-5 rounded-xl bg-slate-950/70 border border-brand-500/30 space-y-4">
          <h4 className="text-sm font-bold text-brand-400">{isCreating ? '➕ Tạo tộc/hệ mới' : `✏️ Chỉnh sửa: ${editingId}`}</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {isCreating && (
              <div>
                <label className="text-xs font-semibold text-slate-400 uppercase">ID (slug, không dấu)</label>
                <input
                  value={form.id}
                  onChange={(e) => setForm((f) => ({ ...f, id: e.target.value }))}
                  placeholder="Goblin, Dragon..."
                  className="mt-1 w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-brand-500"
                />
              </div>
            )}
            <div>
              <label className="text-xs font-semibold text-slate-400 uppercase">Tên hiển thị</label>
              <input
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Goblin"
                className="mt-1 w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-brand-500"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-400 uppercase">Mô tả</label>
              <input
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Mô tả ngắn..."
                className="mt-1 w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-brand-500"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-400 uppercase">Thứ tự hiển thị</label>
              <input
                type="number"
                value={form.order}
                onChange={(e) => setForm((f) => ({ ...f, order: parseInt(e.target.value) || 0 }))}
                className="mt-1 w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-brand-500"
              />
            </div>
          </div>

          {/* Image uploader */}
          <div>
            <label className="text-xs font-semibold text-slate-400 uppercase">Hình ảnh</label>
            <div className="mt-1 flex items-center gap-4">
              {/* Preview */}
              <div className="w-20 h-20 rounded-xl bg-slate-900 border border-slate-700 flex items-center justify-center overflow-hidden flex-shrink-0">
                {previewUrl ? (
                  <img src={previewUrl} alt="preview" className="w-full h-full object-contain" />
                ) : (
                  <ImageIcon className="w-8 h-8 text-slate-600" />
                )}
              </div>
              <div className="flex-1 space-y-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleImageFile(file);
                  }}
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Chọn ảnh từ máy</span>
                </button>
                <p className="text-[10px] text-slate-500">Ảnh sẽ được lưu dưới dạng base64 trong DB. Khuyến khích dùng PNG nhỏ (≤ 200 KB).</p>
              </div>
            </div>
          </div>

          <div className="flex gap-2 pt-2">
            <button
              onClick={handleSave}
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-brand-500 hover:bg-brand-600 disabled:opacity-50 text-slate-950 font-bold text-xs flex items-center gap-2 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Đang lưu...' : 'Lưu'}</span>
            </button>
            <button
              onClick={cancelEdit}
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs flex items-center gap-2 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Hủy</span>
            </button>
          </div>
        </div>
      )}

      {/* Clans Grid */}
      {loading ? (
        <div className="py-12 text-center text-slate-400 text-xs">Đang tải danh sách tộc/hệ...</div>
      ) : clans.length === 0 ? (
        <div className="py-12 text-center text-slate-500 text-xs">
          Chưa có tộc/hệ nào. Nhấn "Thêm mới" hoặc chạy script upload để import.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
          {clans.map((clan: any) => (
            <div
              key={clan.id}
              className="group relative p-3 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-600 transition-all text-center"
            >
              {/* Image */}
              <div className="w-14 h-14 mx-auto rounded-lg bg-slate-800 flex items-center justify-center overflow-hidden mb-2">
                {clan.image ? (
                  <img src={clan.image} alt={clan.name} className="w-full h-full object-contain" />
                ) : (
                  <ImageIcon className="w-7 h-7 text-slate-600" />
                )}
              </div>
              <p className="text-xs font-bold text-white truncate">{clan.name}</p>
              <p className="text-[10px] text-slate-400 truncate">{clan.description || '—'}</p>
              <p className="text-[10px] text-slate-600 mt-0.5">#{clan.order ?? 0}</p>

              {/* Actions overlay */}
              <div className="absolute inset-0 rounded-xl bg-slate-950/80 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                <button
                  onClick={() => openEdit(clan)}
                  className="p-2 rounded-lg bg-brand-500/20 hover:bg-brand-500/40 text-brand-400 transition-colors cursor-pointer"
                  title="Sửa"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => handleDelete(clan.id, clan.name)}
                  disabled={deletingId === clan.id}
                  className="p-2 rounded-lg bg-rose-500/20 hover:bg-rose-500/40 text-rose-400 transition-colors cursor-pointer disabled:opacity-50"
                  title="Xóa"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
