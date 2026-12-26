export interface TimelineEntry {
  id: string;
  type: 'experience' | 'education' | 'award';
  period: string;
  role: string;
  organization: string;
  location: string;
  current?: boolean;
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
    summary:
      'Core engineer (team of 12) on an Enterprise Hybrid GraphRAG & Agentic AI Platform analyzing multilingual (JP/EN/VI) software engineering specifications (UI, Batch, DB designs, UT/IT test specs, RFPs).',
    highlights: [
      'ReAct Agent, Skill, Tool & MCP Platform (End-to-End Owner): Designed and delivered the ReAct AgentExecutor (Python/FastAPI) and ASP.NET Core 8 + PostgreSQL admin portal (8 agent registry tables, OData APIs, EF Core migrations, Razor Pages) supporting rule-based + optional LLM dynamic Skills, 32+ built-in RAG/Graph tools, custom HTTP & MCP tools (300s discovery TTL cache), Bearer-secured Webhooks, runtime guardrails (5-step cap, duplicate-call detection via tool name + sorted JSON args, 30s per-tool timeouts), and real-time SSE streaming (typically 1–3 minutes on deep multi-step analyses).',
      'GraphRAG Indexing, Retrieval & QA Validation (Core Contributor): Built dynamic JSON chunking, universal/IT Neo4j 5 graph builders, and Cypher retrieval queries (linked by shared Global IDs with Qdrant hybrid search: BGE-M3 + BM25 + RRF + BGE-Reranker). Fixed unified intent/domain/action routing bugs and implemented automated IT/UT test-case cross-reference validation (strict JSON findings) over .NET OpenXML multi-sheet specs, estimated to save the team several hours of manual review per week.',
      'Prompt & Context Engineering: Maintained 30+ PostgreSQL-backed dynamic prompt templates with fallback defaults for strict-JSON routing, cross-lingual JP keyword augmentation, grounding rules, read-only Text2Cypher, and checklist-driven QA review; resolved multi-turn context gaps and session-file size validation.',
      'Full-Stack Portal & Visual Workspace Integration: Built project document-status analytics, chat export/session-upload synchronization, and unified manual/auto background ingestion queues (JobWorker); embedded a Next.js 15 + React Flow visual graph workspace into ASP.NET Core via postMessage and refined Canvas, Sources, and Tasks UI/UX.',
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
    summary:
      'Led backend architecture, database concurrency safeguards, and Azure CI/CD automation for a specialized eyewear e-commerce platform supporting standard, prescription, and pre-order workflows.',
    highlights: [
      'Structured 5-project DDD & Clean Architecture backend with CQRS (MediatR), FluentValidation pipeline behaviors, Result pattern, and custom authorization.',
      'Protected inventory and voucher quotas under concurrent checkout using SQL Server WITH (UPDLOCK) update locks, Serializable checkout transactions, pre-transaction GHN shipping calculation, and time-ordered UUIDv7 EF Core retry recovery.',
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
      'Recognized across four consecutive academic semesters for outstanding academic standing and software engineering project performance.',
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
    detail: 'Certified English reading & listening proficiency for technical documentation and engineering collaboration',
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
    detail: 'Agile engineering workflows, requirements traceability, testing & delivery practices',
    href: 'https://coursera.org/share/0cdb87bbcd2a40904e26c6d4208ac597',
  },
];
