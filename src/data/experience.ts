export interface TimelineEntry {
  id: string;
  type: 'experience' | 'education' | 'award';
  period: string;
  role: string;
  organization: string;
  location: string;
  current?: boolean;
  projectSlug?: string;
  summary: string;
  highlights: string[];
  tags: string[];
}

export interface CertificationItem {
  id: string;
  title: string;
  issuer: string;
  detail: string;
  href?: string;
}

export const timelineEntries: TimelineEntry[] = [
  {
    id: 'fpt-software',
    type: 'experience',
    period: '07/2026 — Present',
    role: 'Fresher Software Engineer (AI & Full-Stack)',
    organization: 'FPT Software HCM',
    location: 'Ho Chi Minh City, Vietnam',
    current: true,
    projectSlug: 'hybrid-graphrag-agent-platform',
    summary:
      'Core engineer (team of 12) on an Enterprise Hybrid GraphRAG & Agentic AI Platform analyzing multilingual (JP/EN/VI) software engineering specifications.',
    highlights: [
      'ReAct Agent, Skill, Tool & MCP Platform (End-to-End Owner): Built the FastAPI ReAct AgentExecutor and ASP.NET Core 8 / PostgreSQL portal (8 agent registry tables, OData APIs) supporting rule-based + optional LLM dynamic Skills, 32+ RAG/Graph/HTTP/MCP tools, 5-step loop/duplicate guardrails, 30s per-tool timeouts, Bearer webhooks, and live SSE streaming.',
      'GraphRAG Indexing, Retrieval & QA Validation (Core Contributor): Built dynamic JSON chunking, Neo4j 5 graph builders & Cypher queries linked by shared Global IDs with Qdrant hybrid search (BGE-M3 + BM25 + RRF + BGE-Reranker), plus OpenXML checklist-driven IT/UT validation estimated to save several hours of manual review weekly.',
      'Prompt & Visual Workspace Engineering: Maintained 30+ PostgreSQL dynamic prompt templates with fallback defaults and embedded a Next.js 15 + React Flow traceability canvas into ASP.NET Core via postMessage.',
    ],
    tags: [
      'Python / FastAPI',
      'ASP.NET Core 8 / OData',
      'Hybrid GraphRAG',
      'Qdrant',
      'Neo4j 5',
      'MCP',
      'AWS Bedrock',
      'Next.js 15 / React Flow',
    ],
  },
  {
    id: 'glasses-team-lead',
    type: 'experience',
    period: '01/2026 — 06/2026',
    role: 'Team Leader, Backend & DevOps — Glasses E-commerce Platform',
    organization: 'Team Engineering Project',
    location: 'Ho Chi Minh City, Vietnam',
    projectSlug: 'glasses-ecommerce',
    summary:
      'Led backend architecture, database concurrency safeguards, and Azure CI/CD automation for an eyewear platform supporting standard, prescription, and pre-order workflows.',
    highlights: [
      'Structured 5-project DDD & Clean Architecture backend with CQRS (MediatR), FluentValidation behaviors, Result pattern, and custom authorization.',
      'Protected inventory and voucher quotas under concurrent checkout using SQL Server WITH (UPDLOCK) update locks, Serializable checkout transactions, pre-transaction GHN quotes, and UUIDv7 EF Core retry recovery.',
      'Automated React + .NET deployments to Azure App Service with GitHub Actions + OIDC login (no static publish profile) and Docker Compose local setups.',
    ],
    tags: ['ASP.NET Core 9', 'DDD / CQRS', 'SQL Server (UPDLOCK)', 'GitHub Actions', 'Azure OIDC'],
  },
  {
    id: 'excellent-student',
    type: 'award',
    period: '4 Consecutive Semesters',
    role: 'Excellent Student Award',
    organization: 'FPT University HCM',
    location: 'Ho Chi Minh City, Vietnam',
    summary:
      'Recognized across four consecutive semesters for outstanding academic standing and software engineering project performance.',
    highlights: [
      'Maintained 8.3/10 cumulative GPA while leading full-stack & AI engineering deliverables.',
    ],
    tags: ['Academic Excellence', 'Top Standing', 'FPT University HCM'],
  },
  {
    id: 'fpt-university',
    type: 'education',
    period: '2023 — Present',
    role: 'Bachelor of Software Engineering',
    organization: 'FPT University HCM',
    location: 'Ho Chi Minh City, Vietnam',
    summary:
      'GPA: 8.3 / 10 (~3.3 / 4.0). Focused on Object-Oriented Design, Software Architecture, Database Systems, and Full-Stack Web & AI Engineering.',
    highlights: [
      'Built end-to-end systems spanning enterprise .NET APIs, React/Next.js frontends, SQL Server / PostgreSQL concurrency, and automated CI/CD.',
      'Working professional English proficiency — TOEIC 745 Listening & Reading (ETS).',
    ],
    tags: ['GPA 8.3/10', 'Software Engineering', 'OOP & SOLID', 'TOEIC 745'],
  },
];

export const certifications: CertificationItem[] = [
  {
    id: 'toeic',
    title: 'TOEIC Listening & Reading (745/990)',
    issuer: 'ETS',
    detail:
      'Certified English reading & listening proficiency for technical documentation and engineering collaboration',
  },
  {
    id: 'ibm-java',
    title: 'IBM Java Developer',
    issuer: 'IBM · Coursera',
    detail: 'Object-oriented backend engineering, Java ecosystems, and application design',
    href: 'https://coursera.org/share/d773327a7db2ddbe3a7bc2cce4df9ec3',
  },
  {
    id: 'sdlc',
    title: 'Software Development Lifecycle',
    issuer: 'Coursera',
    detail:
      'Agile engineering workflows, requirements traceability, testing & delivery practices',
    href: 'https://coursera.org/share/0cdb87bbcd2a40904e26c6d4208ac597',
  },
];
