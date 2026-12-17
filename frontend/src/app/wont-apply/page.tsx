import { Suspense } from 'react';
import JobsBoard from '@/components/JobsBoard';

export default function WontApplyJobsPage() {
  return (
    <Suspense fallback={null}>
      <JobsBoard initialPage={1} initialTab="not-applied" />
    </Suspense>
  );
}
