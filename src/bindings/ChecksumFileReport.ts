
import type { ChecksumEntryResult } from "./ChecksumEntryResult";
import type { ChecksumKind } from "./ChecksumKind";

export type ChecksumFileReport = { kind: ChecksumKind, checksumPath: string, root: string, entries: Array<ChecksumEntryResult>, passed: number, failed: number, missing: number, errors: number, };
