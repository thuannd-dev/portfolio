export const PROJECT_DISCIPLINES = [
  'AI & GraphRAG',
  '.NET Systems',
  'Real-Time & Canvas',
] as const;

export type ProjectDiscipline = (typeof PROJECT_DISCIPLINES)[number];
