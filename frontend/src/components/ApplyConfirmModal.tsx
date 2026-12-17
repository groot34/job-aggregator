import React from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { PendingApplyJob } from '@/hooks/useAppliedJobs';

interface ApplyConfirmModalProps {
  job: PendingApplyJob | null;
  isOpen: boolean;
  onConfirm: () => void;
  onDismiss: () => void;
}

export default function ApplyConfirmModal({
  job,
  isOpen,
  onConfirm,
  onDismiss,
}: ApplyConfirmModalProps) {
  if (!isOpen || !job) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-[1px]"
        onClick={onDismiss}
      />
      <div className="relative bg-white rounded-2xl border border-gray-200 shadow-xl max-w-md w-full p-6 z-10">
        <button
          onClick={onDismiss}
          className="absolute top-4 right-4 p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-start gap-3 mb-4 pr-6">
          <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center flex-shrink-0">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-gray-900">Did you apply to this job?</h3>
            <p className="text-sm text-gray-600 mt-1">
              <span className="font-semibold text-gray-900">{job.title}</span> at{' '}
              <span className="font-medium text-gray-800">{job.company}</span>
            </p>
          </div>
        </div>

        <p className="text-xs text-gray-500 mb-6">
          If you mark it as applied, it will move to your <strong>Applied</strong> tab and stay saved there even after older listings are cleaned up.
        </p>

        <div className="flex items-center justify-end gap-3">
          <button
            onClick={onDismiss}
            className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
          >
            No, not yet
          </button>
          <button
            onClick={onConfirm}
            className="px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-4 h-4" />
            Yes, I applied
          </button>
        </div>
      </div>
    </div>
  );
}
