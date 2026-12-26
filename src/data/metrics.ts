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
    context: 'FPT University HCM · 4x Excellent Student Award',
  },
  {
    id: 'agent-tools',
    label: 'Tool Registry',
    value: 32,
    suffix: '+',
    context: 'Built-in RAG, Neo4j Graph, HTTP & MCP tools',
  },
  {
    id: 'prompts',
    label: 'Dynamic Prompts',
    value: 30,
    suffix: '+',
    context: 'Hot-updatable PostgreSQL templates with fallbacks',
  },
  {
    id: 'toeic',
    label: 'TOEIC L&R Score',
    value: 745,
    suffix: '/990',
    context: 'ETS Certified · Working professional English',
  },
];
