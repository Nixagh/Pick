import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, MessageSquare, Send } from 'lucide-react';
import type { ChatMessage } from '@banpick/shared';
import { socket } from '../socket';
import { useRoomStore } from '../store/useRoomStore';
import { playSfx } from '../lib/sfx';
import { PlayerAvatar } from './PlayerAvatar';
import { PlayerName } from './PlayerName';

const mergeMessages = (current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] => {
  const byId = new Map(incoming.map((message) => [message.id, message]));
  for (const message of current) {
    if (!byId.has(message.id)) byId.set(message.id, message);
  }
  return [...byId.values()].sort((a, b) => a.timestamp - b.timestamp);
};

export const RoomChatDock: React.FC = () => {
  const { roomState, myPlayerId } = useRoomStore();
  const [messages, setMessages] = useState<ChatMessage[]>(() => roomState?.chatMessages || []);
  const [input, setInput] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const roomCode = roomState?.code;
  useEffect(() => {
    if (!roomState?.chatMessages) return;
    setMessages((current) => mergeMessages(current, roomState.chatMessages || []));
  }, [roomState?.chatMessages]);

  useEffect(() => {
    const handleMessage = (message: ChatMessage) => {
      setMessages((current) => mergeMessages(current, [message]));
    };
    socket.on('CHAT_MESSAGE', handleMessage);
    return () => {
      socket.off('CHAT_MESSAGE', handleMessage);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(
      () => endRef.current?.scrollIntoView({ behavior: 'smooth' }),
      50
    );
    return () => window.clearTimeout(timer);
  }, [isOpen, messages.length]);

  if (!roomState) return null;

  const canSend = Boolean(
    roomState.allPlayers.some((player) => player.id === myPlayerId)
  );
  const elevated = roomState.status === 'SPINNING';

  const send = (event: React.FormEvent) => {
    event.preventDefault();
    const text = input.trim();
    if (!text || !canSend) return;
    socket.emit('SEND_CHAT', { roomCode: roomState.code, text });
    setInput('');
    playSfx('ui.click');
  };

  return createPortal(
    <div
      className={`fixed bottom-6 right-6 flex flex-col items-end gap-2 ${
        elevated ? 'z-[150]' : 'z-50'
      }`}
    >
      {isOpen && (
        <div
          className="w-80 max-w-[calc(100vw-2rem)] glass-panel bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
          style={{ maxHeight: 'min(420px, calc(100dvh - 96px))' }}
        >
          <div className="glass-chrome flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-900/95">
            <span className="font-bold text-white text-sm flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-brand-400" /> Chat phòng {roomCode}
            </span>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="text-slate-400 hover:text-white p-1 rounded-lg"
              aria-label="Đóng chat"
            >
              <ChevronDown className="w-4 h-4" />
            </button>
          </div>

          <div
            className="flex-1 overflow-y-auto px-3 py-2 space-y-2"
            style={{
              minHeight: 'min(220px, calc(100dvh - 220px))',
              maxHeight: 'min(300px, calc(100dvh - 120px))',
            }}
          >
            {messages.length === 0 && (
              <p className="text-xs text-slate-500 text-center py-8">
                Chưa có tin nhắn nào. Hãy gửi lời chào!
              </p>
            )}
            {messages.map((message) => {
              const isMe = message.playerId === myPlayerId;
              return (
                <div
                  key={message.id}
                  className={`flex items-start gap-2 ${isMe ? 'flex-row-reverse' : ''}`}
                >
                  <PlayerAvatar
                    displayName={message.displayName}
                    avatarUrl={message.avatarUrl}
                    cosmetics={message.cosmetics}
                    className="h-6 w-6 rounded-full border border-slate-700 shrink-0"
                  />
                  <div
                    className={`max-w-[75%] ${
                      isMe ? 'items-end' : 'items-start'
                    } flex flex-col`}
                  >
                    {!isMe && (
                      <span className="mb-0.5 max-w-[120px] truncate text-[10px] text-slate-400">
                        <PlayerName
                          displayName={message.displayName}
                          cosmetics={message.cosmetics}
                          className="text-[10px]"
                        />
                      </span>
                    )}
                    <div
                      className={`px-3 py-1.5 rounded-xl text-xs font-medium break-words ${
                        isMe
                          ? 'bg-brand-500 text-slate-950 font-semibold'
                          : 'bg-slate-800 text-slate-200'
                      }`}
                    >
                      {message.text}
                    </div>
                  </div>
                </div>
              );
            })}
            <div ref={endRef} />
          </div>

          {canSend ? (
            <form
              onSubmit={send}
              className="flex items-center gap-2 px-3 py-2 border-t border-slate-800 bg-slate-950"
            >
              <input
                type="text"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder="Nhập tin nhắn..."
                maxLength={200}
                className="flex-1 min-w-0 bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-brand-500"
              />
              <button
                type="submit"
                disabled={!input.trim()}
                className="p-2 bg-brand-500 hover:bg-brand-400 text-slate-950 rounded-lg disabled:opacity-40 transition-all font-bold"
                aria-label="Gửi tin nhắn"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          ) : (
            <p className="border-t border-slate-800 bg-slate-950 px-3 py-2 text-center text-[11px] text-slate-500">
              Khán giả chỉ xem được chat
            </p>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        className="relative w-12 h-12 bg-brand-500 hover:bg-brand-400 text-slate-950 rounded-full shadow-xl shadow-brand-500/30 flex items-center justify-center transition-all hover:scale-105 cursor-pointer"
        aria-label={isOpen ? 'Đóng chat' : 'Mở chat'}
        aria-expanded={isOpen}
      >
        <MessageSquare className="w-5 h-5 fill-slate-950" />
        {messages.length > 0 && !isOpen && (
          <span className="absolute -top-1 -right-1 w-5 h-5 bg-rose-500 text-white rounded-full text-[10px] font-bold flex items-center justify-center shadow">
            {messages.length > 9 ? '9+' : messages.length}
          </span>
        )}
      </button>
    </div>,
    document.body
  );
};
