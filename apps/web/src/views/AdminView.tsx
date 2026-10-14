import React, { useState } from 'react';
import { Shield, Users, Download, Upload, Settings, RefreshCw, Check, X } from 'lucide-react';
import { useUserProfile } from '../hooks/useUserProfile';
import { getCurrentUserId } from '../store/useRoomStore';

export const AdminView: React.FC = () => {
  const userId = getCurrentUserId();
  const { profile, loading, error } = useUserProfile(userId);

  const [activeTab, setActiveTab] = useState<'CONFIG' | 'SYNC' | 'USERS'>('CONFIG');
  const [excelUrl, setExcelUrl] = useState('');
  const [selectedSheet, setSelectedSheet] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [syncResult, setSyncResult] = useState<any>(null);

  // Simulated sheets list (in real app, this would fetch from Excel)
  const sheets = ['Sheet1', 'Sheet2', 'Players'];

  const handleSync = async () => {
    if (!excelUrl) {
      alert('Vui lòng nhập URL file Excel');
      return;
    }

    setIsLoading(true);
    setSyncResult(null);

    try {
      const serverUrl = import.meta.env.VITE_BACKEND_URL || '';
      const response = await fetch(`${serverUrl}/api/admin/sync-excel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ excelUrl }),
      });

      const result = await response.json();
      setSyncResult(result);
    } catch (err: any) {
      alert('Lỗi khi sync: ' + err.message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950">
      {/* Header */}
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur-md px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-brand-600 to-emerald-400 flex items-center justify-center shadow-lg">
            <Shield className="w-5 h-5 text-slate-950 font-bold" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white">Admin Dashboard</h1>
            <p className="text-xs text-slate-400">Quản lý người dùng và đồng bộ dữ liệu</p>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-6 py-8 space-y-6">
        {/* User Info */}
        <div className="bg-slate-900/50 border border-slate-800 rounded-xl p-4 flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-slate-800 flex items-center justify-center">
            <Users className="w-6 h-6 text-slate-400" />
          </div>
          <div className="flex-1">
            <h2 className="text-sm font-semibold text-white">Thông tin Admin</h2>
            {loading ? (
              <p className="text-xs text-slate-500">Đang tải...</p>
            ) : error ? (
              <p className="text-xs text-rose-400">Lỗi: {error}</p>
            ) : profile ? (
              <>
                <p className="text-sm text-white">{profile.displayName}</p>
                <p className="text-xs text-slate-400">Điểm: {profile.score}</p>
              </>
            ) : (
              <p className="text-xs text-slate-500">Chưa có thông tin</p>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-2 p-1 bg-slate-900 border border-slate-800 rounded-xl">
          <button
            onClick={() => setActiveTab('CONFIG')}
            className={`flex-1 py-2.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 ${
              activeTab === 'CONFIG'
                ? 'bg-brand-500 text-slate-950 shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Settings className="w-4 h-4" />
            <span>Cấu hình Sync</span>
          </button>
          <button
            onClick={() => setActiveTab('SYNC')}
            className={`flex-1 py-2.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 ${
              activeTab === 'SYNC'
                ? 'bg-brand-500 text-slate-950 shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <RefreshCw className="w-4 h-4" />
            <span>Đồng bộ</span>
          </button>
          <button
            onClick={() => setActiveTab('USERS')}
            className={`flex-1 py-2.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 ${
              activeTab === 'USERS'
                ? 'bg-brand-500 text-slate-950 shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Người dùng</span>
          </button>
        </div>

        {/* Tab Content */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
          {activeTab === 'CONFIG' && (
            <div className="space-y-6">
              <h2 className="text-lg font-bold text-white">Cấu hình Excel</h2>
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    URL File Excel
                  </label>
                  <input
                    type="text"
                    placeholder="https://sharepoint.com/.../players.xlsx"
                    value={excelUrl}
                    onChange={(e) => setExcelUrl(e.target.value)}
                    className="w-full px-4 py-3 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-brand-500"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Nhập URL file Excel từ SharePoint
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Chọn Sheet
                  </label>
                  <select
                    value={selectedSheet}
                    onChange={(e) => setSelectedSheet(e.target.value)}
                    className="w-full px-4 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-brand-500"
                  >
                    <option value="">Chọn sheet...</option>
                    {sheets.map((sheet) => (
                      <option key={sheet} value={sheet}>
                        {sheet}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="p-4 bg-slate-950/50 border border-slate-800 rounded-xl">
                  <h3 className="text-xs font-semibold text-slate-300 mb-3">
                    Định dạng Excel kỳ vọng:
                  </h3>
                  <ul className="text-xs text-slate-400 space-y-1 list-disc pl-5">
                    <li>Cột A: Tên người chơi</li>
                    <li>Cột B: Điểm (tùy chọn)</li>
                    <li>Dòng đầu tiên là tiêu đề</li>
                  </ul>
                </div>
              </div>

              <div className="flex justify-end pt-4 border-t border-slate-800">
                <button
                  onClick={() => setActiveTab('SYNC')}
                  disabled={!excelUrl}
                  className="px-6 py-3 bg-brand-500 hover:bg-brand-600 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-bold rounded-xl transition-all flex items-center gap-2"
                >
                  <Upload className="w-5 h-5" />
                  <span>Đến trang Đồng bộ</span>
                </button>
              </div>
            </div>
          )}

          {activeTab === 'SYNC' && (
            <div className="space-y-6">
              <h2 className="text-lg font-bold text-white">Đồng bộ từ Excel</h2>
              
              <div className="p-4 bg-slate-950/50 border border-slate-800 rounded-xl">
                <p className="text-sm text-slate-300">
                  <strong>URL:</strong> {excelUrl || <span className="text-slate-500 italic">Chưa nhập</span>}
                </p>
                <p className="text-sm text-slate-300 mt-1">
                  <strong>Sheet:</strong> {selectedSheet || <span className="text-slate-500 italic">Chưa chọn</span>}
                </p>
              </div>

              <button
                onClick={handleSync}
                disabled={isLoading || !excelUrl}
                className="w-full py-3.5 px-6 bg-gradient-to-r from-brand-500 to-emerald-400 hover:from-brand-600 hover:to-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-extrabold rounded-xl shadow-lg shadow-brand-500/25 transition-all flex items-center justify-center gap-2"
              >
                {isLoading ? (
                  <>
                    <RefreshCw className="w-5 h-5 animate-spin" />
                    <span>Đang xử lý...</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-5 h-5" />
                    <span>Đồng bộ ngay</span>
                  </>
                )}
              </button>

              {syncResult && (
                <div className={`p-6 rounded-xl border ${
                  syncResult.success 
                    ? 'bg-emerald-900/20 border-emerald-500/30' 
                    : 'bg-rose-900/20 border-rose-500/30'
                }`}>
                  <div className="flex items-center gap-2 mb-4">
                    {syncResult.success ? (
                      <Check className="w-6 h-6 text-emerald-400" />
                    ) : (
                      <X className="w-6 h-6 text-rose-400" />
                    )}
                    <h3 className="text-lg font-bold text-white">
                      {syncResult.success ? 'Đồng bộ thành công!' : 'Đồng bộ thất bại'}
                    </h3>
                  </div>

                  <div className="grid grid-cols-3 gap-4 mb-4">
                    <div className="bg-slate-950/50 p-3 rounded-lg">
                      <p className="text-xs text-slate-400">Đã xử lý</p>
                      <p className="text-xl font-bold text-white">{syncResult.processed}</p>
                    </div>
                    <div className="bg-slate-950/50 p-3 rounded-lg">
                      <p className="text-xs text-slate-400">Đã cập nhật</p>
                      <p className="text-xl font-bold text-emerald-400">{syncResult.updated}</p>
                    </div>
                    <div className="bg-slate-950/50 p-3 rounded-lg">
                      <p className="text-xs text-slate-400">Không tìm thấy</p>
                      <p className="text-xl font-bold text-rose-400">{syncResult.notFound}</p>
                    </div>
                  </div>

                  {syncResult.notFoundNames && syncResult.notFoundNames.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold text-rose-400 mb-2">
                        Các tên không tìm thấy trong hệ thống:
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {syncResult.notFoundNames.map((name: string) => (
                          <span key={name} className="px-2 py-1 bg-rose-900/30 rounded text-xs text-rose-300 border border-rose-500/20">
                            {name}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'USERS' && (
            <div className="space-y-6">
              <h2 className="text-lg font-bold text-white">Danh sách người dùng</h2>
              <div className="p-6 bg-slate-950/50 border border-slate-800 rounded-xl text-center">
                <Users className="w-12 h-12 text-slate-600 mx-auto mb-3" />
                <p className="text-slate-400">Chức năng này đang được phát triển</p>
                <p className="text-xs text-slate-500 mt-1">Sẽ hiển thị danh sách tất cả người dùng trong hệ thống</p>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};