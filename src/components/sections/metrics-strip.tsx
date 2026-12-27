import { highlightsMetrics } from '@/data/metrics';

export function MetricsStrip() {
  return (
    <section
      id="highlights"
      aria-label="Key Engineering Highlights"
      className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/45"
    >
      <div className="@container/metrics mx-auto max-w-[var(--container-max)]">
        <div className="grid grid-cols-1 gap-px bg-[var(--border-subtle)] @min-[19rem]/metrics:grid-cols-2 lg:@min-[58rem]/metrics:grid-cols-4">
          {highlightsMetrics.map((item, idx) => {
            const formattedValue = `${item.prefix ?? ''}${item.value.toFixed(item.decimals ?? 0)}${item.suffix ?? ''}`;
            return (
              <div
                key={item.id}
                className="group relative flex flex-col justify-between bg-[var(--bg-surface)]/95 px-4 py-5 transition-colors duration-200 hover:bg-[var(--bg-surface-hover)] sm:px-6 sm:py-6 @min-[48rem]/page:px-7 @min-[48rem]/page:py-7"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)] sm:text-[11px] sm:tracking-[0.14em]">
                    {item.label}
                  </span>
                  <span className="font-mono text-[10px] font-medium text-[var(--accent-secondary)]">
                    0{idx + 1}
                  </span>
                </div>

                <div className="mt-2 font-display text-2xl font-bold tracking-tight text-[var(--text-primary)] tabular-nums transition-colors group-hover:text-[var(--accent-primary)] sm:mt-3 sm:text-3xl @min-[48rem]/page:text-4xl">
                  {formattedValue}
                </div>

                <p className="mt-1.5 font-mono text-[11px] leading-snug text-[var(--text-secondary)] sm:mt-2 sm:text-xs sm:leading-relaxed">
                  {item.context}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
