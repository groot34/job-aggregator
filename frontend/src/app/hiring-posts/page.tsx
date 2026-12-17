import { Suspense } from 'react';
import JobsBoard from '@/components/JobsBoard';

export default function HiringPostsPage() {
  return (
    <Suspense fallback={null}>
      <JobsBoard initialPage={1} initialTab="hiring-posts" />
    </Suspense>
  );
}
