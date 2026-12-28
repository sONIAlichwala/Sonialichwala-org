import React from 'react';
import type { SaleStatus } from '../types/database';
import { SALE_STATUS_LABELS } from '../lib/text';

export const StatusBadge: React.FC<{ status: SaleStatus }> = ({ status }) => {
  const styles: Record<SaleStatus, string> = {
    available: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    reserved: 'bg-amber-50 text-amber-700 border-amber-200',
    sold: 'bg-slate-100 text-slate-600 border-slate-200',
  };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${styles[status]}`}>
      {SALE_STATUS_LABELS[status]}
    </span>
  );
};
