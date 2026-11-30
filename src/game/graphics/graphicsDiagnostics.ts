import type { GpuCapabilities, ValidatedGraphicsPlan } from './types';

function isDevEnvironment(): boolean {
  try {
    const meta = import.meta as unknown as { env?: { DEV?: boolean } };
    return Boolean(meta?.env?.DEV);
  } catch {
    return false;
  }
}

export function formatDiagnosticsSummaryLines(
  capabilities: GpuCapabilities,
  plan: ValidatedGraphicsPlan
): string[] {
  const lines: string[] = [];
  lines.push(
    `Backend: ${capabilities.backend} | Adapter: ${capabilities.adapter.description} | Preset: ${plan.preset}`
  );
  lines.push(
    `Limits: maxColorAttachmentBytesPerSample=${capabilities.limits.maxColorAttachmentBytesPerSample}B, maxColorAttachments=${capabilities.limits.maxColorAttachments}, maxTextureDimension2D=${capabilities.limits.maxTextureDimension2D}, maxBindGroups=${capabilities.limits.maxBindGroups}`
  );
  lines.push(
    `Features: [${Array.from(capabilities.enabledFeatures).join(', ') || 'baseline-core'}]`
  );

  for (const pass of plan.passes) {
    const v = pass.validation;
    const formats = v.breakdown.map((b) => `${b.format}(${b.pixelByteCost}B)`).join(' + ') || 'none';
    const ds = v.depthStencilFormat ? ` | DS=${v.depthStencilFormat}` : '';
    const status = !pass.active ? 'INACTIVE' : v.valid ? 'VALID' : 'REJECTED';
    lines.push(
      `Pass [${pass.passName}] (${status}): MSAA=${v.sampleCount}x | Attachments=${v.colorAttachmentCount}/${v.maxColorAttachments} | Bytes/Sample=${v.totalBytesPerSample}/${v.maxColorAttachmentBytesPerSample}B [${formats}]${ds}`
    );
  }

  if (plan.disabledFeatures.length > 0) {
    lines.push(
      `Disabled Features: ${plan.disabledFeatures.map((d) => `${d.feature} (${d.reason})`).join('; ')}`
    );
  }
  if (plan.fallbackSteps.length > 0) {
    lines.push(`Fallbacks: ${plan.fallbackSteps.join(' -> ')}`);
  }
  return lines;
}

/**
 * Emits a deduplicated, development-only WebGPU/graphics compatibility report.
 * Silent in production builds.
 */
export function emitDevGraphicsDiagnosticsReport(
  capabilities: GpuCapabilities,
  plan: ValidatedGraphicsPlan,
  lastReportedSignature: { value: string | null }
): void {
  if (!isDevEnvironment()) return;
  if (lastReportedSignature.value === plan.signature) return;
  lastReportedSignature.value = plan.signature;

  const title = `[Graphics Diagnostics] ${capabilities.backend} | preset=${plan.preset} | recoverable=${plan.recoverable}`;
  if (typeof console.groupCollapsed === 'function') {
    console.groupCollapsed(title);
    for (const line of formatDiagnosticsSummaryLines(capabilities, plan)) {
      console.info(line);
    }
    console.groupEnd();
  } else {
    console.info(title, formatDiagnosticsSummaryLines(capabilities, plan));
  }
}
