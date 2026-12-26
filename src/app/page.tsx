import type { Metadata } from 'next';
import { HeroSection } from '@/components/sections/hero-section';
import { MetricsStrip } from '@/components/sections/metrics-strip';
import { FeaturedProjectsSection } from '@/components/sections/featured-projects-section';
import { SkillsSection } from '@/components/sections/skills-section';
import { ExperienceSection } from '@/components/sections/experience-section';
import { AboutSection } from '@/components/sections/about-section';
import { JsonLd } from '@/components/seo/json-ld';
import { profile } from '@/data/profile';
import { getFeaturedProjects } from '@/lib/mdx';
import { buildHomeJsonLd, buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  path: '/',
  description: profile.tagline,
});

export default function HomePage() {
  const featuredProjects = getFeaturedProjects();
  const homeJsonLd = buildHomeJsonLd();

  return (
    <>
      <JsonLd data={homeJsonLd} />
      <HeroSection />
      <MetricsStrip />
      <FeaturedProjectsSection projects={featuredProjects} />
      <ExperienceSection />
      <SkillsSection />
      <AboutSection />
    </>
  );
}
