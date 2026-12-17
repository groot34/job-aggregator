import React from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { Job } from '@/types/job';

interface RemoveConfirmModalProps {
  job: Job | null;
  listType: 'saved' | 'applied' | null;
  isOpen: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function RemoveConfirmModal({
  job,
  listType,
  isOpen,
  onConfirm,
  onCancel,
}: RemoveConfirmModalProps) {
  if (!isOpen || !job || !listType) return null;

  const label = listType === 'applied' ? 'Applied' : 'Saved';
  const postedTime = new Date(job.postedAt).getTime();
  const isExpired = (!isNaN(postedTime) && Date.now() - postedTime > 15 * 24 * 60 * 60 * 1000) || job.active === false;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-[1px]"
        onClick={onCancel}
      />
      <div className="relative bg-white rounded-2xl border border-gray-200 shadow-xl max-w-md w-full p-6 z-10">
        <button
          onClick={onCancel}
          className="absolute top-4 right-4 p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-start gap-3 mb-4 pr-6">
          <div className="w-10 h-10 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-gray-900">Remove from {label}?</h3>
            <p className="text-sm text-gray-600 mt-1">
              <span className="font-semibold text-gray-900">{job.title}</span> at{' '}
              <span className="font-medium text-gray-800">{job.company}</span>
            </p>
          </div>
        </div>

        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3 mb-6">
          {isExpired ? (
            <>
              This listing is older than 15 days (or no longer active). If you remove it from{' '}
              <strong>{label}</strong>, it will be permanently deleted on the next cleanup.
            </>
          ) : (
            <>
              Jobs not in <strong>Saved</strong> or <strong>Applied</strong> are automatically removed
              once they are older than 15 days. Are you sure you want to remove it from{' '}
              <strong>{label}</strong>?
            </>
          )}
        </p>

        <div className="flex items-center justify-end gap-3">
          <button
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
          >
            Keep it
          </button>
          <button
            onClick={onConfirm}
            className="px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors"
          >
            Remove anyway
          </button>
        </div>
      </div>
    </div>
  );
}
