import React from 'react';
import { Archive, Lock, Unlock } from 'lucide-react';
import type { BoxStatus } from '../types/database';
import { BOX_STATUS_LABELS } from '../lib/text';

export const BoxStatusBadge: React.FC<{ status: BoxStatus }> = ({ status }) => {
  if (status === 'open') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
        <Unlock className="w-3 h-3" /> {BOX_STATUS_LABELS.open}
      </span>
    );
  }
  if (status === 'full') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
        <Lock className="w-3 h-3" /> {BOX_STATUS_LABELS.full}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
      <Archive className="w-3 h-3" /> {BOX_STATUS_LABELS.archived}
    </span>
  );
};
