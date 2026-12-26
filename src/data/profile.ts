export interface SocialLink {
  label: string;
  href: string;
  handle: string;
  icon: 'github' | 'linkedin' | 'mail';
}

export interface ProfileData {
  name: string;
  vietnameseName: string;
  monogram: string;
  rolePrefix: string;
  disciplines: string[];
  availability: {
    active: boolean;
    label: string;
    detail: string;
  };
  tagline: string;
  location: string;
  timezone: string;
  phone: string;
  email: string;
  resumeUrl: string;
  siteUrl: string;
  about: {
    headline: string;
    paragraphs: string[];
    portraitUrl: string;
    portraitAlt: string;
    currentlyExploring: string[];
  };
  socials: SocialLink[];
}

export const profile: ProfileData = {
  name: 'Nguyen Duong Thuan',
  vietnameseName: 'Nguyễn Dương Thuận',
  monogram: 'TN',
  rolePrefix: 'AI & Full-Stack',
  disciplines: [
    'Software Engineer',
    '.NET & Python Systems',
    'Hybrid GraphRAG',
    'Agentic AI Platforms',
  ],
  availability: {
    active: true,
    label: 'Available for Full-Time SWE Roles',
    detail: 'AI & Full-Stack Software Engineer (.NET / Python) · Ho Chi Minh City',
  },
  tagline:
    'Proactive AI & Full-Stack Software Engineer building enterprise .NET / Python backend systems, Hybrid GraphRAG pipelines, ReAct Agent platforms, and clean full-stack web applications.',
  location: 'Ho Chi Minh City, Vietnam',
  timezone: 'ICT (UTC+7)',
  phone: '+84 346 427 469',
  email: 'thuannd.dev@gmail.com',
  resumeUrl: '/resume.pdf',
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'https://thuannd.cv',
  about: {
    headline: 'Bridging enterprise .NET / Python engineering with reliable Agentic AI.',
    paragraphs: [
      'I am a Software Engineering student at FPT University HCM (GPA 8.3/10, 4-time consecutive Excellent Student Award recipient) and Fresher AI & Full-Stack Software Engineer at FPT Software HCM. My work sits at the intersection of structured backend engineering (.NET 8/9, Python/FastAPI, Clean Architecture, DDD, CQRS) and production AI systems.',
      'From engineering multilingual Hybrid GraphRAG retrieval pipelines (Qdrant + BGE-M3 + BM25 + Neo4j) and ReAct/MCP Agent engines to building transactional e-commerce systems with pessimistic SQL update locking (UPDLOCK) and automated Azure OIDC CI/CD, I focus on systems that stay grounded, traceable, and maintainable under real-world complexity.',
    ],
    portraitUrl: '/images/portrait-halfbody.jpg',
    portraitAlt: 'Portrait of Nguyen Duong Thuan, AI & Full-Stack Software Engineer',
    currentlyExploring: [
      'Hybrid GraphRAG & Knowledge Graphs (Neo4j + Qdrant)',
      'ReAct Agents & Model Context Protocol (MCP)',
      'Clean Architecture, DDD & Concurrency in .NET 9',
      'Prompt & Context Engineering Guardrails',
    ],
  },
  socials: [
    {
      label: 'GitHub',
      href: 'https://github.com/thuannd-dev',
      handle: '@thuannd-dev',
      icon: 'github',
    },
    {
      label: 'LinkedIn',
      href: 'https://www.linkedin.com/in/thuannd-dev/',
      handle: 'in/thuannd-dev',
      icon: 'linkedin',
    },
    {
      label: 'Email',
      href: 'mailto:thuannd.dev@gmail.com',
      handle: 'thuannd.dev@gmail.com',
      icon: 'mail',
    },
  ],
};
