import type { Express } from 'express';
import type { RealtimeEvent } from '../../src/types';
import { initializeHrWorkforceService } from '../services/hrWorkforceService';

export function mountHrRoutes(app: Express, broadcast: (event: RealtimeEvent) => void): void {
  initializeHrWorkforceService({ app, broadcast });
}
