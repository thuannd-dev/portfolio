import { cn } from '@/lib/utils';

interface MonogramProps {
  label?: string;
  className?: string;
}

export function Monogram({ label = 'AN', className }: MonogramProps) {
  return (
    <div
      className={cn(
        'group relative inline-flex h-11 w-11 items-center justify-center overflow-hidden border border-[var(--border-strong)] bg-[var(--bg-surface)] transition-colors duration-300 hover:border-[var(--accent-primary)]',
        className
      )}
      style={{
        clipPath: 'polygon(0 0, calc(100% - 9px) 0, 100% 9px, 100% 100%, 9px 100%, 0 calc(100% - 9px))',
      }}
      aria-hidden="true"
    >
      <span
        className="absolute inset-0 origin-bottom scale-y-0 bg-[var(--accent-primary)] transition-transform duration-300 ease-out group-hover:scale-y-100"
      />
      <span className="relative z-10 font-mono text-sm font-bold tracking-wider text-[var(--text-primary)] transition-colors duration-300 group-hover:text-[var(--accent-primary-fg)]">
        {label}
      </span>
    </div>
  );
}
