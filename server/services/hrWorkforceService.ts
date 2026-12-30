import type { Express } from 'express';
import { registerHrWorkforce } from '../../serverHrWorkforce';
import type { RealtimeEvent } from '../../src/types';
import { env } from '../config/env';
import { bindHrLifecycleHooks, verifyAdminRequest } from '../middleware/authGuard';

export interface HrRegistrationDeps {
  app: Express;
  broadcast: (event: RealtimeEvent) => void;
}

export function initializeHrWorkforceService(deps: HrRegistrationDeps): void {
  const hrReg = registerHrWorkforce({
    app: deps.app,
    dataDir: env.dataDir,
    broadcast: (event) => deps.broadcast(event as RealtimeEvent),
    verifyAdminRequest,
    bootstrapAdminEmail: env.bootstrapAdminEmail,
  });

  bindHrLifecycleHooks({
    isDeviceSessionRevoked: hrReg.isDeviceSessionRevoked,
    isEmployeeEmailLocked: hrReg.isEmployeeEmailLocked,
    upsertHydratedEmployee: hrReg.upsertHydratedEmployee,
    lookupActiveEmployeeByEmail: (email, firebaseUid) => {
      const found = hrReg.lookupActiveEmployeeByEmail(email, firebaseUid);
      if (!found) return null;
      return {
        roleTitle: found.roleTitle,
        allowedSections: found.allowedSections,
        displayName: found.employee.fullName || found.employee.email,
      };
    },
  });
}
