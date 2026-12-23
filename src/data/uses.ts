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
    title: 'Development & Editors',
    subtitle: 'Daily tools for .NET, Python AI pipelines, and TypeScript frontends.',
    items: [
      {
        name: 'VS Code / Visual Studio / JetBrains Rider',
        description:
          'VS Code for Python/FastAPI, Next.js, TypeScript, and Docker configs; Rider & Visual Studio for C# / ASP.NET Core refactoring and debugging.',
      },
      {
        name: 'Git, GitHub & Linux / WSL2',
        description:
          'Linux environments paired with Docker & Docker Compose for consistent multi-service local stacks (PostgreSQL, Qdrant, Neo4j, Redis, Nginx).',
      },
      {
        name: 'Scalar API Reference & Neo4j Browser',
        description:
          'Interactive OpenAPI contract verification alongside Cypher graph traversal inspection when debugging GraphRAG impact queries.',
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
          'Async API layer for ReAct AgentExecutor loops, SSE streaming, structured JSON outputs, and MCP JSON-RPC tool discovery.',
      },
      {
        name: 'Qdrant + BGE-M3 + BM25 + BGE-Reranker-V2-M3',
        description:
          'Multilingual dense + sparse hybrid search with Reciprocal Rank Fusion (RRF) and Cross-Encoder reranking.',
      },
      {
        name: 'Neo4j 5 & AWS Bedrock (Claude)',
        description:
          'Knowledge Graph traversal for Screen–UI–DB requirement traceability backed by guarded multi-provider LLM calls.',
      },
    ],
  },
  {
    index: '03',
    title: 'Full-Stack & DevOps Stack',
    subtitle: 'Reliable web engineering from relational schema to zero-downtime cloud deploys.',
    items: [
      {
        name: 'ASP.NET Core 8/9 + EF Core + PostgreSQL / SQL Server',
        description:
          'Clean Architecture, DDD, CQRS (MediatR), Result pattern, pessimistic locking, and OpenXML document processing.',
      },
      {
        name: 'Next.js 15 + React 19 + TypeScript + React Flow',
        description:
          'Interactive visual workspaces, Tailwind CSS design systems, TanStack React Query, Zustand, and Framer Motion.',
      },
      {
        name: 'Docker Compose, Nginx, GitHub Actions & Azure / Vercel',
        description:
          'Automated CI/CD pipelines, OIDC cloud deploys, Testcontainers integration testing, and Serilog + Grafana/Loki/Tempo observability.',
      },
    ],
  },
];
