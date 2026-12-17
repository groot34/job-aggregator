import { Suspense } from 'react';
import JobsBoard from '@/components/JobsBoard';

export default function Home() {
  return (
    <Suspense fallback={null}>
      <JobsBoard initialPage={1} />
    </Suspense>
  );
}
