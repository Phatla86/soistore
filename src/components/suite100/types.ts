import type { Suite100State } from '../../utils/suite100';

export interface SuiteTabProps {
  state: Suite100State;
  onSaveSettings: (patch: Partial<Suite100State['settings']>) => Promise<void>;
  onToggleFeature: (code: string, enabled: boolean) => Promise<void>;
  onAddRecord: (key: keyof Suite100State, record: Record<string, unknown>) => Promise<void>;
  onPatchRecord: (key: keyof Suite100State, id: string, patch: Record<string, unknown>) => Promise<void>;
  onDeleteRecord: (key: keyof Suite100State, id: string) => Promise<void>;
  onSaveRbac: (matrix: Suite100State['rbacMatrix']) => Promise<void>;
  onAdjustWallet: (input: { userKey: string; displayName: string; amount: number; reason: string }) => Promise<void>;
  onBackupDownload: () => Promise<void>;
  onRestoreFile: (file: File) => Promise<void>;
}
