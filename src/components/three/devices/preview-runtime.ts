import { registerPreview } from './device-resources';
import { createPreviewCoordinator } from './preview-policy';

// Single document-level coordinator backed by the single shared preview pool.
// Never reads window/navigator at module import (SSR-safe); listeners attach on
// first subscriber mount and reset cleanly on last subscriber unmount.
export const previewRuntime = createPreviewCoordinator(registerPreview);
