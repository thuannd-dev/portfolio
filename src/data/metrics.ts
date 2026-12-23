export interface MetricItem {
  id: string;
  label: string;
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  context: string;
}

export const highlightsMetrics: MetricItem[] = [
  {
    id: 'gpa',
    label: 'Cumulative GPA',
    value: 8.3,
    decimals: 1,
    suffix: '/10',
    context: 'Equiv. 3.3/4.0 · 4x Excellent Student Award (FPTU)',
  },
  {
    id: 'agent-tools',
    label: 'Agentic RAG Tools',
    value: 32,
    suffix: '+',
    context: 'Built-in RAG, Neo4j Graph, HTTP & MCP tools shipped',
  },
  {
    id: 'prompts',
    label: 'Dynamic Prompts',
    value: 30,
    suffix: '+',
    context: 'Hot-updatable PostgreSQL templates with guardrails',
  },
  {
    id: 'toeic',
    label: 'TOEIC L&R Score',
    value: 745,
    suffix: '/990',
    context: 'ETS Certified · Multilingual JP/EN/VI AI workflows',
  },
];
