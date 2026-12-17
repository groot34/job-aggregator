import { Suspense } from 'react';
import JobsBoard from '@/components/JobsBoard';

export default function AppliedJobsPage() {
  return (
    <Suspense fallback={null}>
      <JobsBoard initialPage={1} initialTab="applied" />
    </Suspense>
  );
}
