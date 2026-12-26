import { PROJECT_DIAGRAMS, type ArchitectureVariant } from './architecture/diagram-configs';
import { DiagramViewport } from './architecture/diagram-viewport';

export type { ArchitectureVariant };

interface ArchitectureDiagramProps {
  variant: ArchitectureVariant;
  caption?: string;
}

export function ArchitectureDiagram({ variant, caption }: ArchitectureDiagramProps) {
  const config = PROJECT_DIAGRAMS[variant];
  return <DiagramViewport config={config} caption={caption} />;
}
