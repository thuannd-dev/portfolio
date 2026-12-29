const laptop = {
  kind: 'laptop',
  model: '/models/portfolio/macbook-pro.glb',
} as const;

export type LaptopPreview = typeof laptop;

export function previewFor(slug: string): LaptopPreview | { kind: 'static' } {
  return slug === 'hybrid-graphrag-agent-platform' ? laptop : { kind: 'static' };
}
