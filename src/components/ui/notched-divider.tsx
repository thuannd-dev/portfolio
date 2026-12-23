import { cn } from '@/lib/utils';

interface NotchedDividerProps {
  index?: string;
  label: string;
  className?: string;
}

export function NotchedDivider({ index, label, className }: NotchedDividerProps) {
  return (
    <div className={cn('flex items-center gap-4', className)}>
      <div className="relative flex items-center" aria-hidden="true">
        <span className="h-[2px] w-14 bg-[var(--accent-primary)]" />
        <span
          className="h-[7px] w-4 -ml-4 translate-y-[3px] bg-[var(--accent-primary)]"
          style={{ clipPath: 'polygon(0 0, 100% 0, calc(100% - 7px) 100%, 0 100%)' }}
        />
      </div>
      <span className="font-mono text-xs font-medium uppercase tracking-[0.16em] text-[var(--text-muted)]">
        {index ? (
          <>
            <span className="text-[var(--accent-primary)]">{index}</span>
            <span className="mx-2 opacity-50">{'//'}</span>
          </>
        ) : (
          <span className="mr-2 text-[var(--accent-primary)]">{'//'}</span>
        )}
        {label}
      </span>
      <span className="hidden h-px flex-1 bg-[var(--border-subtle)] sm:block" />
    </div>
  );
}
