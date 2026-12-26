export type GenerationBatchReport = { requested?: number; returned: number; invalid: number; kept: number; ignored?: number };
/** Non-enumerable metadata: never persisted as application content. */
export function withBatchReport<T extends object>(value: T, report: GenerationBatchReport): T {
  Object.defineProperty(value, 'batchReport', { value: report, configurable: true });
  return value;
}
export function batchReportOf(value: unknown): GenerationBatchReport | undefined {
  return value && typeof value === 'object' ? (value as { batchReport?: GenerationBatchReport }).batchReport : undefined;
}
export function formatBatchReport(report: GenerationBatchReport): string {
  return `本批返回 ${report.returned} 条，其中 ${report.invalid} 条不合格，保留 ${report.kept} 条${report.ignored ? `，另有 ${report.ignored} 条超出当前操作范围未采用` : ''}${report.requested !== undefined && report.kept < report.requested ? `，比目标 ${report.requested} 条少 ${report.requested - report.kept} 条` : ''}。`;
}
