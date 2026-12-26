'use client';

import { useParams } from 'next/navigation';
import CbaWorkspace from '@/components/CbaWorkspace';

export default function CbaVersionPage() {
  const params = useParams<{ versionId: string }>();
  return <CbaWorkspace initialVersionId={params.versionId} />;
}
