const laptop = {
  kind: 'laptop',
  model: '/models/portfolio/macbook-pro.glb',
} as const;

const phones = {
  kind: 'phones',
  model: '/models/portfolio/iphone-11.glb',
  screens: ['/images/devices/glasses-product.webp', '/images/devices/glasses-lenses.webp'],
} as const;

export type DevicePreview = typeof laptop | typeof phones;
export type Preview = DevicePreview | { kind: 'scorecard' } | { kind: 'static' };

const previews = new Map<string, Preview>([
  ['hybrid-graphrag-agent-platform', laptop],
  ['glasses-ecommerce', phones],
  ['reactivities', laptop],
  ['study-hub', { kind: 'scorecard' }],
]);

export function previewFor(slug: string): Preview {
  return previews.get(slug) ?? { kind: 'static' };
}
