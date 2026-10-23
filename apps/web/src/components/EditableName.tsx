import React, { useEffect, useState } from 'react';
import { Edit2, Save, X, User } from 'lucide-react';

interface EditableNameProps {
  initialName: string;
  playerId: string;
  isHost: boolean;
  onNameChange: (newName: string) => void;
}

export const EditableName: React.FC<EditableNameProps> = ({ 
  initialName, 
  playerId,
  isHost,
  onNameChange 
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(initialName);
  const [isSaving, setIsSaving] = useState(false);

  // Server có thể đổi tên (host sửa/đồng bộ lại); chỉ cập nhật khi không đang sửa
  useEffect(() => {
    if (!isEditing) setName(initialName);
  }, [initialName, isEditing]);

  const handleSave = async () => {
    if (!name.trim() || name.trim() === initialName) {
      setIsEditing(false);
      return;
    }

    setIsSaving(true);
    onNameChange(name.trim());
    setIsEditing(false);
    setIsSaving(false);
  };

  const handleCancel = () => {
    setName(initialName);
    setIsEditing(false);
  };

  if (!isHost && isEditing) {
    return (
      <div className="flex items-center gap-1.5 text-white text-sm font-semibold truncate max-w-[130px]">
        <User className="w-4 h-4 text-slate-500" />
        {name}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      {isEditing ? (
        <div className="flex items-center gap-2">
          <input
            autoFocus
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSave();
              if (e.key === 'Escape') handleCancel();
            }}
            className="w-32 px-2 py-1 bg-slate-800 border border-slate-600 rounded text-sm text-white focus:border-brand-500 focus:outline-none"
            maxLength={30}
          />
          <button
            onClick={handleSave}
            disabled={isSaving || !name.trim()}
            className="p-1.5 text-emerald-400 hover:bg-emerald-500/10 rounded transition-colors disabled:opacity-50"
            title="Lưu"
          >
            <Save className="w-4 h-4" />
          </button>
          <button
            onClick={handleCancel}
            className="p-1.5 text-rose-400 hover:bg-rose-500/10 rounded transition-colors"
            title="Hủy"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <span className="font-semibold text-white text-sm truncate max-w-[130px]">
            {name}
          </span>
          {isHost && (
            <button
              onClick={() => setIsEditing(true)}
              className="p-0.5 text-brand-400 hover:bg-brand-500/10 rounded transition-colors"
              title="Chỉnh sửa tên"
            >
              <Edit2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};