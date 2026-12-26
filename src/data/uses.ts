export interface UsesItem {
  name: string;
  description: string;
  href?: string;
}

export interface UsesCategory {
  index: string;
  title: string;
  subtitle: string;
  items: UsesItem[];
}

export const usesCategories: UsesCategory[] = [
  {
    index: '01',
    title: 'Development & Debugging Workflow',
    subtitle: 'Daily editors and diagnostic tools for .NET, Python AI pipelines, and TypeScript frontends.',
    items: [
      {
        name: 'VS Code / Visual Studio / JetBrains Rider',
        description:
          'VS Code for Python/FastAPI, Next.js, TypeScript, and Docker configs; Rider & Visual Studio for C# / ASP.NET Core refactoring, EF Core query profiling, and stepping through async handlers.',
      },
      {
        name: 'Git, GitHub & Linux / WSL2',
        description:
          'WSL2 + Docker Compose for spinning up multi-service local stacks (PostgreSQL, Qdrant, Neo4j, SQL Server, Nginx) with reproducible seed data.',
      },
      {
        name: 'Scalar API Reference & Neo4j Browser',
        description:
          'OpenAPI contract testing in Scalar alongside Cypher traversal inspection in Neo4j Browser when verifying multi-hop Screen–UI–DB graph edges on sanitized fixtures.',
      },
      {
        name: 'JetBrains Mono',
        description:
          'Clean monospace typography across my IDE, terminal, and the technical metadata throughout this portfolio.',
      },
    ],
  },
  {
    index: '02',
    title: 'AI & Agentic Stack',
    subtitle: 'Core retrieval, graph, and orchestration technologies I engineer with.',
    items: [
      {
        name: 'Python + FastAPI + LangChain',
        description:
          'Async API layer for bounded ReAct AgentExecutor loops, SSE progress streaming, strict JSON outputs, and MCP JSON-RPC tool discovery & execution.',
      },
      {
        name: 'Qdrant + BGE-M3 + BM25 + BGE-Reranker-V2-M3',
        description:
          'Multilingual dense + sparse hybrid search with Reciprocal Rank Fusion (RRF) and Cross-Encoder reranking for exact code + semantic recall.',
      },
      {
        name: 'Neo4j 5 & AWS Bedrock (Claude)',
        description:
          'Shared-ID Knowledge Graph traversal for Screen–UI–DB requirement traceability backed by guarded multi-provider LLM calls.',
      },
    ],
  },
  {
    index: '03',
    title: 'Full-Stack & DevOps Stack',
    subtitle: 'Reliable web engineering from relational schemas to automated cloud deployments.',
    items: [
      {
        name: 'ASP.NET Core 8/9 + EF Core + PostgreSQL / SQL Server',
        description:
          'Clean Architecture, DDD, CQRS (MediatR), Result pattern, pessimistic SQL update locking (UPDLOCK), and OpenXML document processing.',
      },
      {
        name: 'Next.js 15 + React 19 + TypeScript + React Flow',
        description:
          'Interactive visual graph workspaces, Tailwind CSS design systems, TanStack React Query, Zustand, MobX, and Framer Motion.',
      },
      {
        name: 'Docker Compose, Nginx, GitHub Actions & Azure / Vercel',
        description:
          'Automated CI/CD pipelines, passwordless Azure OIDC deployments, Testcontainers integration testing, and Serilog + Grafana/Loki/Tempo observability.',
      },
    ],
  },
];
