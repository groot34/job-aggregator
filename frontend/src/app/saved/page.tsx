import { Suspense } from 'react';
import JobsBoard from '@/components/JobsBoard';

export default function SavedJobsPage() {
  return (
    <Suspense fallback={null}>
      <JobsBoard initialPage={1} initialTab="saved" />
    </Suspense>
  );
}
