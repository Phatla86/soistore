import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Boxes, LayoutGrid, Loader2, TrendingUp, Users } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { useI18n } from '../../contexts/LanguageContext';
import { createDefaultSuite100State, type Suite100State } from '../../utils/suite100';
import { SuiteCommerceTab } from './SuiteCommerceTab';
import { SuiteCommunityTab } from './SuiteCommunityTab';
import { SuiteFinanceHrTab } from './SuiteFinanceHrTab';
import { SuiteOverviewTab } from './SuiteOverviewTab';
import { SuiteWarehouseTab } from './SuiteWarehouseTab';

type SubTab = 'overview' | 'commerce' | 'community' | 'warehouse' | 'finance_hr';

const SUB_TABS: Array<{ id: SubTab; labelVi: string; labelEn: string; icon: typeof LayoutGrid }> = [
  { id: 'overview', labelVi: 'Tổng quan (100)', labelEn: 'Overview (100)', icon: LayoutGrid },
  { id: 'commerce', labelVi: 'Bán hàng & Ads', labelEn: 'Sales & Ads', icon: TrendingUp },
  { id: 'community', labelVi: 'Khách & Cộng đồng', labelEn: 'Customers & Community', icon: Users },
  { id: 'warehouse', labelVi: 'Kho vận & Xưởng', labelEn: 'Warehouse & Factory', icon: Boxes },
  { id: 'finance_hr', labelVi: 'Tài chính & Nhân sự', labelEn: 'Finance & HR', icon: BarChart3 },
];

export function AdminSuite100Panel() {
  const { getAdminAuthHeaders, notify } = useApp();
  const { tr } = useI18n();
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
        notify(tr('Không thể tải dữ liệu Trung tâm 100 tính năng.', 'Unable to load 100-Feature Center data.'), 'error');
      }
    } catch {
      notify(tr('Lỗi kết nối máy chủ Trung tâm 100 tính năng.', 'Server connection error for 100-Feature Center.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [getAdminAuthHeaders, notify, tr]);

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
      notify(tr('Đã lưu cấu hình thành công.', 'Configuration saved successfully.'), 'success');
    } else {
      notify(tr('Không thể lưu cấu hình.', 'Unable to save configuration.'), 'error');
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
      notify(tr('Không thể cập nhật trạng thái tính năng.', 'Unable to update feature status.'), 'error');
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
      notify(tr('Đã thêm dữ liệu mới.', 'New record added.'), 'success');
      await loadState();
    } else {
      notify(tr('Không thể thêm dữ liệu.', 'Unable to add record.'), 'error');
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
      notify(tr('Không thể cập nhật bản ghi.', 'Unable to update record.'), 'error');
    }
  };

  const onDeleteRecord = async (key: keyof Suite100State, id: string) => {
    const headers = await getAdminAuthHeaders();
    const resp = await fetch(`/api/suite/admin/section/${String(key)}/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
    });
    if (resp.ok) {
      notify(tr('Đã xóa bản ghi.', 'Record deleted.'), 'info');
      await loadState();
    } else {
      notify(tr('Không thể xóa bản ghi.', 'Unable to delete record.'), 'error');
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
      notify(tr('Đã cập nhật ma trận phân quyền.', 'Permission matrix updated.'), 'success');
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
      notify(tr('Đã cập nhật số dư ví khách hàng.', 'Customer wallet balance updated.'), 'success');
      await loadState();
    } else {
      notify(tr('Không thể cập nhật ví khách hàng.', 'Unable to update customer wallet.'), 'error');
    }
  };

  const onBackupDownload = async () => {
    const headers = await getAdminAuthHeaders();
    const resp = await fetch('/api/suite/admin/backup', { headers });
    if (!resp.ok) {
      notify(tr('Không thể xuất bản sao lưu.', 'Unable to export backup.'), 'error');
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
    notify(tr('Đã tải bản sao lưu JSON.', 'JSON backup downloaded.'), 'success');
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
      if (!resp.ok) throw new Error('Invalid file.');
      notify(tr('Đã khôi phục dữ liệu 100 tính năng.', '100-Feature Center data restored.'), 'success');
      await loadState();
    } catch {
      notify(tr('Không thể khôi phục từ file JSON này.', 'Unable to restore from this JSON file.'), 'error');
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
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-zinc-800">
        {SUB_TABS.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition ${
                active
                  ? 'bg-[#141413] text-white dark:bg-zinc-100 dark:text-zinc-950'
                  : 'border border-slate-200 bg-white text-slate-700 hover:border-slate-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-400'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tr(t.labelVi, t.labelEn)}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-sm text-slate-500 dark:text-zinc-400">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          {tr('Đang tải Trung tâm 100 tính năng...', 'Loading 100-Feature Center...')}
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
