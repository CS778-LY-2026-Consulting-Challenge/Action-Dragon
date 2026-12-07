import type { ReactNode } from 'react';
import { EmptyState } from './States';
export function ModulePage({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <section>
      <h1>{title}</h1>
      <EmptyState>This module is in development.</EmptyState>
      {children}
    </section>
  );
}
