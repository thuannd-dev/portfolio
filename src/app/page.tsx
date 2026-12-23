import { HeroSection } from '@/components/sections/hero-section';
import { MetricsStrip } from '@/components/sections/metrics-strip';
import { FeaturedProjectsSection } from '@/components/sections/featured-projects-section';
import { SkillsSection } from '@/components/sections/skills-section';
import { ExperienceSection } from '@/components/sections/experience-section';
import { AboutSection } from '@/components/sections/about-section';
import { getFeaturedProjects } from '@/lib/mdx';

export default function HomePage() {
  const featuredProjects = getFeaturedProjects();

  return (
    <>
      <HeroSection />
      <MetricsStrip />
      <FeaturedProjectsSection projects={featuredProjects} />
      <SkillsSection />
      <ExperienceSection />
      <AboutSection />
    </>
  );
}
