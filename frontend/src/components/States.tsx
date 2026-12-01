import type { ReactNode } from 'react';
export function LoadingState() {
  return <span role="status">Checking service…</span>;
}
export function ErrorState({ retry }: { retry: () => void }) {
  return (
    <span role="status">
      Service unavailable{' '}
      <button className="underline" onClick={retry}>
        Retry
      </button>
    </span>
  );
}
export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="text-stone-600">{children}</p>;
}
