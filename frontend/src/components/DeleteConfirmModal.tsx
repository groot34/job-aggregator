import React from 'react';
import { Trash2, X } from 'lucide-react';
import { Job } from '@/types/job';

interface DeleteConfirmModalProps {
  job: Job | null;
  isOpen: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function DeleteConfirmModal({
  job,
  isOpen,
  onConfirm,
  onCancel,
}: DeleteConfirmModalProps) {
  if (!isOpen || !job) return null;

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
          <div className="w-10 h-10 rounded-full bg-red-50 text-red-600 flex items-center justify-center flex-shrink-0">
            <Trash2 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-gray-900">Delete this job?</h3>
            <p className="text-sm text-gray-600 mt-1">
              <span className="font-semibold text-gray-900">{job.title}</span> at{' '}
              <span className="font-medium text-gray-800">{job.company}</span>
            </p>
          </div>
        </div>

        <p className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg p-3 mb-6">
          Are you sure? This job will be gone and you won&apos;t be able to see it.
        </p>

        <div className="flex items-center justify-end gap-3">
          <button
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className="px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors inline-flex items-center gap-1.5"
          >
            <Trash2 className="w-4 h-4" />
            Yes, delete permanently
          </button>
        </div>
      </div>
    </div>
  );
}
