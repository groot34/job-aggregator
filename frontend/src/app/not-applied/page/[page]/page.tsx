import { redirect } from 'next/navigation';

interface NotAppliedPaginatedRedirectProps {
  params: Promise<{ page: string }>;
}

export default async function NotAppliedPaginatedRedirectPage({ params }: NotAppliedPaginatedRedirectProps) {
  const { page } = await params;
  const pageNum = Number(page);

  if (!Number.isInteger(pageNum) || pageNum <= 1) {
    redirect('/wont-apply');
  }

  redirect(`/wont-apply/page/${pageNum}`);
}
