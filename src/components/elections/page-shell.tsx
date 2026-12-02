import type { ReactNode } from 'react';

/** Page header and white card used by the election pages (matches /join). */
export function ElectionPageShell({ title, subtitle, children, wide = false }: { title: string; subtitle?: string; children: ReactNode; wide?: boolean }) {
  const width = wide ? 'max-w-6xl' : 'max-w-3xl';
  return (
    <div className="min-h-screen bg-background-light">
      <div className="py-10 md:py-14" style={{ background: 'linear-gradient(135deg, #2D4D9B 0%, #7F56D9 55%, #FF6B35 100%)' }}>
        <div className={`${width} mx-auto px-4 sm:px-6`}>
          <h1 className="text-2xl md:text-3xl font-bold text-white font-poppins">{title}</h1>
          {subtitle && <p className="text-base text-white/90 mt-2 max-w-2xl">{subtitle}</p>}
        </div>
      </div>
      <div className={`${width} mx-auto px-4 sm:px-6 py-8`}>{children}</div>
    </div>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`bg-white rounded-2xl border border-background-gray shadow-sm p-5 sm:p-6 md:p-8 ${className}`}>{children}</div>;
}

export function Spinner() {
  return (
    <div className="flex justify-center py-10">
      <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary-blue" role="status" aria-label="Loading" />
    </div>
  );
}

/** Profile text as written, keeping the candidate's line breaks. */
export function ProfileText({ children }: { children: string }) {
  return <p className="whitespace-pre-line text-base text-text-dark leading-relaxed">{children}</p>;
}
