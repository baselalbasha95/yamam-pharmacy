// Why medicines are destroyed (the disposal paper, v0.43).
import type { DisposeReason } from './db';
export const REASONS: Record<DisposeReason, [string, string]> = {
  expired: ['منتهي الصلاحية', 'Expired'], broken: ['انكسر', 'Broken'], damaged: ['تالف (حرارة، رطوبة…)', 'Damaged (heat, damp…)'], recall: ['سحبتو الشركة', 'Recalled by the company'], other: ['سبب تاني', 'Another reason'],
};
