import { getPosReceiptsSnapshot } from '../../serverExtensions';
import { getHrDailySnapshot } from '../../serverHrWorkforce';
import type { PosReceiptRecord } from '../../src/utils/features';
import type { AttendanceRecord, OtRequestRecord } from '../../src/utils/hrWorkforce';

export function getExtensionsPosReceipts(): PosReceiptRecord[] {
  return getPosReceiptsSnapshot();
}

export function getHrDailyData(dateYmd: string): {
  attendanceRecords: AttendanceRecord[];
  otRequests: OtRequestRecord[];
  activeEmployees: Array<{ id: string; email: string; fullName: string; active: boolean }>;
} {
  return getHrDailySnapshot(dateYmd);
}
