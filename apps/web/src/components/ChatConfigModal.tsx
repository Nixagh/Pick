import React, { useState } from 'react';
import { useRoomStore } from '../store/useRoomStore';
import { socket } from '../socket';
import { MessageSquare, X, Check, Eye } from 'lucide-react';
import { ChatConfig } from '@banpick/shared';

interface ChatConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ChatConfigModal: React.FC<ChatConfigModalProps> = ({ isOpen, onClose }) => {
  const { roomState } = useRoomStore();
  const currentChatConfig = roomState?.config?.chatConfig;

  const [enabled, setEnabled] = useState(currentChatConfig?.enabled ?? false);
  const [message, setMessage] = useState(currentChatConfig?.message ?? '');
  const [speed, setSpeed] = useState(currentChatConfig?.speed ?? 15);
  const [opacity, setOpacity] = useState(currentChatConfig?.opacity ?? 0.9);
  const [color, setColor] = useState(currentChatConfig?.color ?? '#38bdf8');
  const [isSaving, setIsSaving] = useState(false);

  if (!isOpen || !roomState) return null;

  const handleSave = () => {
    setIsSaving(true);
    const newChatConfig: ChatConfig = {
      enabled,
      message: message.trim(),
      speed: Number(speed) || 15,
      opacity: Number(opacity) || 0.9,
      color: color || '#38bdf8',
    };

    socket.emit(
      'UPDATE_CONFIG',
      {
        roomCode: roomState.code,
        config: {
          chatConfig: newChatConfig,
        },
      },
      () => {
        setIsSaving(false);
        onClose();
      }
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
      <div className="relative w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2 text-white font-bold">
            <MessageSquare className="w-5 h-5 text-sky-400" />
            <span>Cấu hình Tin nhắn Chạy (Chat Runner)</span>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Enabled Toggle */}
        <div className="flex items-center justify-between p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
          <div>
            <div className="font-semibold text-sm text-white">Bật chữ chạy trên màn hình</div>
            <div className="text-xs text-slate-400">Hiển thị dòng chữ thông báo trên đầu màn hình các người chơi</div>
          </div>
          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-sky-500"></div>
          </label>
        </div>

        {/* Message Input */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-300">Nội dung tin nhắn</label>
          <input
            type="text"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Ví dụ: Chào mừng anh em tới trận chung kết AutoChess!..."
            className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
          />
        </div>

        {/* Sliders: Speed & Opacity */}
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-slate-300">
              <span>Tốc độ:</span>
              <span className="font-mono text-sky-400 font-bold">{speed}s</span>
            </div>
            <input
              type="range"
              min="5"
              max="40"
              step="1"
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-sky-400"
            />
            <div className="text-[10px] text-slate-500 flex justify-between">
              <span>Nhanh (5s)</span>
              <span>Chậm (40s)</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-slate-300">
              <span>Độ mờ (Opacity):</span>
              <span className="font-mono text-sky-400 font-bold">{Math.round(opacity * 100)}%</span>
            </div>
            <input
              type="range"
              min="0.2"
              max="1"
              step="0.05"
              value={opacity}
              onChange={(e) => setOpacity(Number(e.target.value))}
              className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-sky-400"
            />
            <div className="text-[10px] text-slate-500 flex justify-between">
              <span>Mờ 20%</span>
              <span>Rõ 100%</span>
            </div>
          </div>
        </div>

        {/* Color picker */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-300">Màu chữ</label>
          <div className="flex items-center gap-3">
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="w-10 h-10 p-1 bg-slate-950 border border-slate-800 rounded-xl cursor-pointer"
            />
            <span className="text-xs font-mono text-slate-300">{color}</span>
            <div className="flex items-center gap-1.5 ml-auto">
              {['#38bdf8', '#34d399', '#f59e0b', '#ec4899', '#ffffff'].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  style={{ backgroundColor: c }}
                  className="w-6 h-6 rounded-full border border-slate-700 hover:scale-110 transition-transform"
                />
              ))}
            </div>
          </div>
        </div>

        {/* Preview box */}
        <div className="p-3 bg-slate-950/80 border border-slate-800/80 rounded-xl space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <Eye className="w-3.5 h-3.5" />
            <span>Xem trước dòng chữ:</span>
          </div>
          <div
            className="text-sm font-semibold truncate"
            style={{ color, opacity: enabled ? opacity : 0.4 }}
          >
            📢 {message || '(Chưa nhập nội dung)'}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-600 font-bold text-xs text-slate-950 transition-colors flex items-center gap-1.5 shadow-lg shadow-sky-500/20"
          >
            <Check className="w-4 h-4" />
            <span>Lưu cài đặt</span>
          </button>
        </div>
      </div>
    </div>
  );
};
