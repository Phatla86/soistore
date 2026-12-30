import type { GoogleGenAI } from '@google/genai';
import type { Express } from 'express';
import type { RealtimeEvent } from '../../src/types';
import { initializeAffiliateAndSuiteServices } from '../services/affiliateService';

export function mountAffiliateRoutes(params: {
  app: Express;
  ai: GoogleGenAI;
  broadcast: (event: RealtimeEvent) => void;
}): void {
  initializeAffiliateAndSuiteServices(params);
}
