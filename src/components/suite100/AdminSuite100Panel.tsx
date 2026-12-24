import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Boxes, LayoutGrid, Loader2, Sparkles, Users } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { createDefaultSuite100State, type Suite100State } from '../../utils/suite100';
import { SuiteCommerceTab } from './SuiteCommerceTab';
import { SuiteCommunityTab } from './SuiteCommunityTab';
import { SuiteFinanceHrTab } from './SuiteFinanceHrTab';
import { SuiteOverviewTab } from './SuiteOverviewTab';
import { SuiteWarehouseTab } from './SuiteWarehouseTab';

type SubTab = 'overview' | 'commerce' | 'community' | 'warehouse' | 'finance_hr';

const SUB_TABS: Array<{ id: SubTab; label: string; icon: typeof LayoutGrid }> = [
  { id: 'overview', label: 'Tổng quan (100)', icon: LayoutGrid },
  { id: 'commerce', label: 'Bán hàng & Ads', icon: Sparkles },
  { id: 'community', label: 'Khách & Cộng đồng', icon: Users },
  { id: 'warehouse', label: 'Kho vận & Xưởng', icon: Boxes },
  { id: 'finance_hr', label: 'Tài chính & Nhân sự', icon: BarChart3 },
];

export function AdminSuite100Panel() {
  const { getAdminAuthHeaders, notify } = useApp();
  const [subTab, setSubTab] = useState<SubTab>('overview');
  const [state, setState] = useState<Suite100State>(() => createDefaultSuite100State());
  const [loading, setLoading] = useState(true);

  const loadState = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/suite/admin', { headers });
      if (resp.ok) {
        setState((await resp.json()) as Suite100State);
      } else {
        notify('Không thể tải dữ liệu Trung tâm 100 tính năng.', 'error');
      }
    } catch {
      notify('Lỗi kết nối máy chủ Trung tâm 100 tính năng.', 'error');
    } finally {
      setLoading(false);
    }
  }, [getAdminAuthHeaders, notify]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const onSaveSettings = async (patch: Partial<Suite100State['settings']>) => {
    const headers = { 'Content-Type': 'application/json', ...(await getAdminAuthHeaders()) };
    const resp = await fetch('/api/suite/admin/settings', {
      method: 'PUT',
      headers,
      body: JSON.stringify(patch),
    });
    if (resp.ok) {
      const json = (await resp.json()) as { settings: Suite100State['settings'] };
      setState((prev) => ({ ...prev, settings: json.settings }));
      notify('Đã lưu cấu hình thành công.', 'success');
    } else {
      notify('Không thể lưu cấu hình.', 'error');
    }
  };

  const onToggleFeature = async (code: string, enabled: boolean) => {
    const headers = { 'Content-Type': 'application/json', ...(await getAdminAuthHeaders()) };
    const resp = await fetch(`/api/suite/admin/feature/${encodeURIComponent(code)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ enabled }),
    });
    if (resp.ok) {
      setState((prev) => ({
        ...prev,
        enabledFeatures: { ...prev.enabledFeatures, [code]: enabled },
      }));
    } else {
      notify('Không thể cập nhật trạng thái tính năng.', 'error');
    }
  };

  const onAddRecord = async (key: keyof Suite100State, record: Record<string, unknown>) => {
    const headers = { 'Content-Type': 'application/json', ...(await getAdminAuthHeaders()) };
    const resp = await fetch(`/api/suite/admin/section/${String(key)}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(record),
    });
    if (resp.ok) {
      notify('Đã thêm dữ liệu mới.', 'success');
      await loadState();
    } else {
      notify('Không thể thêm dữ liệu.', 'error');
    }
  };

  const onPatchRecord = async (key: keyof Suite100State, id: string, patch: Record<string, unknown>) => {
    const headers = { 'Content-Type': 'application/json', ...(await getAdminAuthHeaders()) };
    const resp = await fetch(`/api/suite/admin/section/${String(key)}/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(patch),
    });
    if (resp.ok) {
      await loadState();
    } else {
      notify('Không thể cập nhật bản ghi.', 'error');
    }
  };

  const onDeleteRecord = async (key: keyof Suite100State, id: string) => {
    const headers = await getAdminAuthHeaders();
    const resp = await fetch(`/api/suite/admin/section/${String(key)}/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
    });
    if (resp.ok) {
      notify('Đã xóa bản ghi.', 'info');
      await loadState();
    } else {
      notify('Không thể xóa bản ghi.', 'error');
    }
  };

  const onSaveRbac = async (rbacMatrix: Suite100State['rbacMatrix']) => {
    const headers = { 'Content-Type': 'application/json', ...(await getAdminAuthHeaders()) };
    const resp = await fetch('/api/suite/admin/rbac', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ rbacMatrix }),
    });
    if (resp.ok) {
      setState((prev) => ({ ...prev, rbacMatrix }));
      notify('Đã cập nhật ma trận phân quyền.', 'success');
    }
  };

  const onAdjustWallet = async (input: { userKey: string; displayName: string; amount: number; reason: string }) => {
    const headers = { 'Content-Type': 'application/json', ...(await getAdminAuthHeaders()) };
    const resp = await fetch('/api/suite/admin/wallet/adjust', {
      method: 'POST',
      headers,
      body: JSON.stringify(input),
    });
    if (resp.ok) {
      notify('Đã cập nhật số dư ví khách hàng.', 'success');
      await loadState();
    } else {
      notify('Không thể cập nhật ví khách hàng.', 'error');
    }
  };

  const onBackupDownload = async () => {
    const headers = await getAdminAuthHeaders();
    const resp = await fetch('/api/suite/admin/backup', { headers });
    if (!resp.ok) {
      notify('Không thể xuất bản sao lưu.', 'error');
      return;
    }
    const json = await resp.json();
    const blob = new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `soi-suite100-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Đã tải bản sao lưu JSON.', 'success');
  };

  const onRestoreFile = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as { state?: Partial<Suite100State> };
      const headers = { 'Content-Type': 'application/json', ...(await getAdminAuthHeaders()) };
      const resp = await fetch('/api/suite/admin/restore', {
        method: 'POST',
        headers,
        body: JSON.stringify({ state: parsed.state || parsed }),
      });
      if (!resp.ok) throw new Error('File không hợp lệ.');
      notify('Đã khôi phục dữ liệu 100 tính năng.', 'success');
      await loadState();
    } catch {
      notify('Không thể khôi phục từ file JSON này.', 'error');
    }
  };

  const tabProps = {
    state,
    onSaveSettings,
    onToggleFeature,
    onAddRecord,
    onPatchRecord,
    onDeleteRecord,
    onSaveRbac,
    onAdjustWallet,
    onBackupDownload,
    onRestoreFile,
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {SUB_TABS.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition ${
                active ? 'bg-[#141413] text-white' : 'border border-slate-200 bg-white text-slate-700 hover:border-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-sm text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Đang tải Trung tâm 100 tính năng...
        </div>
      ) : (
        <>
          {subTab === 'overview' && <SuiteOverviewTab {...tabProps} />}
          {subTab === 'commerce' && <SuiteCommerceTab {...tabProps} />}
          {subTab === 'community' && <SuiteCommunityTab {...tabProps} />}
          {subTab === 'warehouse' && <SuiteWarehouseTab {...tabProps} />}
          {subTab === 'finance_hr' && <SuiteFinanceHrTab {...tabProps} />}
        </>
      )}
    </div>
  );
}
