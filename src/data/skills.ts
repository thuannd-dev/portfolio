export interface SkillGroup {
  index: string;
  category: string;
  summary: string;
  items: string[];
}

export const skillGroups: SkillGroup[] = [
  {
    index: '01',
    category: 'AI & Agentic Systems',
    summary:
      'Production Hybrid GraphRAG retrieval, ReAct Agent execution, dynamic prompt governance, and MCP tool integration — applied in FPT Software GraphRAG platform.',
    items: [
      'Hybrid GraphRAG',
      'ReAct Agents',
      'Prompt & Context Engineering',
      'Cross-Lingual Query Rewriting',
      'Structured Outputs',
      'LangChain',
      'MCP',
      'AWS Bedrock / Claude',
      'BGE-M3',
      'BM25',
      'Cross-Encoder Reranking',
    ],
  },
  {
    index: '02',
    category: 'Backend & Architecture',
    summary:
      'Enterprise .NET and Python APIs grounded in Clean Architecture, DDD, CQRS, and SignalR — applied across Glasses E-commerce, Reactivities, and Study-Hub.',
    items: [
      'C# / ASP.NET Core 8–9',
      'Python / FastAPI',
      'Node.js',
      'Java / C',
      'Clean Architecture & DDD',
      'CQRS / MediatR',
      'OOP & SOLID',
      'Result & Repository Pattern',
      'REST / OpenAPI (Scalar)',
      'SignalR / WebSockets',
      'EF Core',
      'ASP.NET Identity',
      'FluentValidation & AutoMapper',
      'OpenXML SDK',
      'Hangfire',
    ],
  },
  {
    index: '03',
    category: 'Frontend & Visual Workspaces',
    summary:
      'Type-safe React and Next.js interfaces, interactive React Flow traceability canvases, optimistic mutations, and accessible motion.',
    items: [
      'TypeScript',
      'JavaScript',
      'Next.js 15',
      'React 19',
      'React Flow',
      'Tailwind CSS',
      'TanStack React Query',
      'Zustand',
      'MobX',
      'Material-UI',
      'Framer Motion',
      'Three.js / WebGL',
      'Zod',
      'HTML / CSS',
    ],
  },
  {
    index: '04',
    category: 'Databases, Vector & Graph',
    summary:
      'Relational data modeling, SQL Server UPDLOCK checkout concurrency, Qdrant hybrid search, Neo4j knowledge graphs, and IMemoryCache decorators.',
    items: [
      'PostgreSQL',
      'Microsoft SQL Server',
      'Qdrant (Vector DB)',
      'Neo4j (Graph DB)',
      'MongoDB',
      'Redis',
      'Data Modeling & Indexing',
    ],
  },
  {
    index: '05',
    category: 'DevOps, Testing & Observability',
    summary:
      'Containerized environments, GitHub Actions + Azure OIDC deployments, xUnit / Playwright automated testing, and structured telemetry.',
    items: [
      'Docker & Docker Compose',
      'Nginx',
      'GitHub Actions (CI/CD)',
      'Azure App Service',
      'Vercel',
      'Linux',
      'Git & GitHub',
      'Cloudinary',
      'xUnit',
      'Testcontainers',
      'Serilog',
      'Grafana / Loki / Tempo',
    ],
  },
];
