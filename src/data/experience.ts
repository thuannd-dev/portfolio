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
      'Prompt & Context Engineering: Designed a PostgreSQL-backed dynamic prompt system (30+ hot-updatable templates with fallback) covering cross-lingual query rewriting (JP keyword augmentation), strict-JSON intent/scope/domain routing, anti-hallucination grounding, read-only Text2Cypher, rule-first LanguageGuard, and error-filtered conversation memory.',
      'Hybrid GraphRAG & Retrieval: Engineered a multilingual pipeline combining Qdrant hybrid search (BGE-M3 + BM25 with RRF fusion), BGE-Reranker-V2-M3 Cross-Encoder reranking, and Neo4j Knowledge Graph expansion (1:1 synced via Global IDs) for Screen–UI–DB impact analysis and FlowWidget/Mermaid diagram generation behind Nginx & a multi-provider LLM Bridge.',
      'ReAct Agent & MCP Engine: Architected an end-to-end ReAct AgentExecutor with two-stage dynamic skill activation, 32+ built-in RAG/Graph tools, custom HTTP tools, MCP JSON-RPC discovery (TTL caching), runtime guardrails, and SSE streaming completing complex multi-step analyses in 1–3 minutes.',
      'Full-Stack Portal, QA Automation & Workspace: Built ASP.NET Core 8 + PostgreSQL management portals (Agents, Skills, Tools, MCP Servers, Prompts, Bearer Webhooks, LLM/RAG logging, crash-recoverable queues), integrated .NET OpenXML Excel/flowchart parsing with checklist-driven IT/UT validation saving several hours/week, and embedded a Next.js 15 + React Flow workspace via postMessage with PDF traceability & human-in-the-loop review.',
    ],
    tags: [
      'Python / FastAPI',
      'ASP.NET Core 8',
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
    organization: 'Capstone & Team Engineering Project',
    location: 'Ho Chi Minh City, Vietnam',
    summary:
      'Led backend architecture, database concurrency safeguards, and Azure CI/CD automation for a specialized eyewear e-commerce platform supporting standard, prescription, and pre-order workflows.',
    highlights: [
      'Structured DDD + Clean Architecture with CQRS (MediatR), FluentValidation pipeline behaviors, Result pattern, and custom authorization.',
      'Guaranteed inventory and promotion integrity under concurrent checkout using Pessimistic Concurrency, SQL Server UPDLOCK row-level locking, Serializable isolation, and Idempotent Retry.',
      'Automated zero-downtime deployments to Azure App Service with GitHub Actions + OIDC (JWT) authentication and Docker Compose local setups.',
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
      'Maintained 8.3/10 cumulative GPA (~3.3/4.0) while leading full-stack & AI engineering deliverables.',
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
      'GPA: 8.3 / 10 (Equivalent to 3.3 / 4.0). Focused on Object-Oriented Design, Software Architecture, Database Systems, and Full-Stack Web & AI Engineering.',
    highlights: [
      'Built multiple end-to-end systems spanning enterprise .NET APIs, React/Next.js frontends, SQL Server / PostgreSQL optimization, and automated CI/CD.',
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
    detail: 'Working communication proficiency for multilingual engineering teams',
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
