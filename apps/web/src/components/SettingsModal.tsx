import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { MessageSquareText, Music2, Volume2, X } from 'lucide-react';
import { useModalA11y } from '../hooks/useModalA11y';
import { unlockAudio } from '../lib/audioEngine';
import { SoundSettingsPanel } from './SoundSettingsPanel';
import { BgmSettingsModal } from './BgmSettingsModal';
import { DanmakuSettingsPanel } from './DanmakuSettingsPanel';

type SettingsTab = 'AUDIO' | 'BGM' | 'DANMAKU';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  showDanmaku?: boolean;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  showDanmaku = false,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('AUDIO');
  const containerRef = useModalA11y<HTMLDivElement>(onClose, { active: open });

  const tabs: Array<{ key: SettingsTab; label: string; icon: React.ReactNode; visible: boolean }> = [
    { key: 'AUDIO', label: 'Âm thanh', icon: <Volume2 className="h-4 w-4" />, visible: true },
    { key: 'BGM', label: 'Nhạc nền', icon: <Music2 className="h-4 w-4" />, visible: true },
    {
      key: 'DANMAKU',
      label: 'Chữ chạy',
      icon: <MessageSquareText className="h-4 w-4" />,
      visible: showDanmaku,
    },
  ];
  const visibleTabs = tabs.filter((tab) => tab.visible);
  const currentTab = visibleTabs.some((tab) => tab.key === activeTab)
    ? activeTab
    : visibleTabs[0]?.key || 'AUDIO';

  useEffect(() => {
    if (open) void unlockAudio();
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm animate-fade-in">
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-label="Cài đặt"
        className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div>
            <h2 className="text-sm font-bold text-white">Cài đặt</h2>
            <p className="text-[10px] text-slate-500">Âm thanh, nhạc nền và chữ chạy</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cài đặt"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex gap-1 overflow-x-auto border-b border-slate-800 px-3 py-2">
          {visibleTabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              aria-current={currentTab === tab.key ? 'page' : undefined}
              className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
                currentTab === tab.key
                  ? 'bg-brand-500/15 text-brand-300'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {currentTab === 'AUDIO' && <SoundSettingsPanel />}
          {currentTab === 'BGM' && (
            <BgmSettingsModal embedded isOpen onClose={onClose} />
          )}
          {currentTab === 'DANMAKU' && <DanmakuSettingsPanel />}
        </div>
      </div>
    </div>,
    document.body,
  );
};
