'use client';

import { Suspense, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';

function UrlSearchWatcher({ onSearchChange }: { onSearchChange: () => void }) {
  const searchParams = useSearchParams();
  const searchKey = searchParams.toString();

  useEffect(() => {
    onSearchChange();
  }, [searchKey, onSearchChange]);

  return null;
}

export function UrlSearchSync({ onSearchChange }: { onSearchChange: () => void }) {
  return (
    <Suspense fallback={null}>
      <UrlSearchWatcher onSearchChange={onSearchChange} />
    </Suspense>
  );
}
