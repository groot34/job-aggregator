import { useState, useEffect, useCallback } from 'react';
import { Job } from '@/types/job';

const APPLIED_STORAGE_KEY = 'appliedJobs';
const PENDING_APPLY_KEY = 'pendingApplyJob';

export interface PendingApplyJob {
  _id: string;
  title: string;
  company: string;
}

export function useAppliedJobs() {
  const [appliedMap, setAppliedMap] = useState<Record<string, string>>({});
  const [pendingJob, setPendingJob] = useState<PendingApplyJob | null>(null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(APPLIED_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          setAppliedMap(parsed);
        }
      }
      const pendingRaw = sessionStorage.getItem(PENDING_APPLY_KEY);
      if (pendingRaw) {
        setPendingJob(JSON.parse(pendingRaw));
      }
    } catch (e) {
      console.error('Error reading appliedJobs from storage', e);
    }
    setIsLoaded(true);
  }, []);

  // Show the "Did you apply?" prompt when the user returns to this tab
  useEffect(() => {
    if (!pendingJob) return;

    const handleReturn = () => {
      if (!document.hidden) {
        setShowConfirmModal(true);
      }
    };

    window.addEventListener('focus', handleReturn);
    document.addEventListener('visibilitychange', handleReturn);
    return () => {
      window.removeEventListener('focus', handleReturn);
      document.removeEventListener('visibilitychange', handleReturn);
    };
  }, [pendingJob]);

  const startApplyPrompt = useCallback((job: Job) => {
    // Don't prompt again if already marked applied
    if (appliedMap[job._id]) return;

    const nextPending: PendingApplyJob = {
      _id: job._id,
      title: job.title,
      company: job.company,
    };
    setPendingJob(nextPending);
    try {
      sessionStorage.setItem(PENDING_APPLY_KEY, JSON.stringify(nextPending));
    } catch (e) {
      console.error('Error saving pendingApplyJob', e);
    }
  }, [appliedMap]);

  const clearPendingPrompt = useCallback(() => {
    setShowConfirmModal(false);
    setPendingJob(null);
    try {
      sessionStorage.removeItem(PENDING_APPLY_KEY);
    } catch (e) {
      console.error('Error clearing pendingApplyJob', e);
    }
  }, []);

  const markApplied = useCallback((id: string) => {
    const nowIso = new Date().toISOString();
    setAppliedMap((prev) => {
      const next = { ...prev, [id]: prev[id] || nowIso };
      try {
        localStorage.setItem(APPLIED_STORAGE_KEY, JSON.stringify(next));
      } catch (e) {
        console.error('Error saving appliedJobs', e);
      }
      return next;
    });
  }, []);

  const unmarkApplied = useCallback((id: string) => {
    setAppliedMap((prev) => {
      const next = { ...prev };
      delete next[id];
      try {
        localStorage.setItem(APPLIED_STORAGE_KEY, JSON.stringify(next));
      } catch (e) {
        console.error('Error saving appliedJobs', e);
      }
      return next;
    });
  }, []);

  const isApplied = useCallback((id: string) => Boolean(appliedMap[id]), [appliedMap]);
  const getAppliedAt = useCallback((id: string) => appliedMap[id], [appliedMap]);
  const appliedJobIds = Object.keys(appliedMap);

  return {
    appliedJobIds,
    isApplied,
    getAppliedAt,
    markApplied,
    unmarkApplied,
    pendingJob,
    showConfirmModal,
    startApplyPrompt,
    clearPendingPrompt,
    isLoaded,
  };
}
