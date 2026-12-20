
import type { Algo } from "./Algo";

export type HistoryEntry = { id: number, path: string, bytes: number, createdAt: number, hashes: { [key in Algo]?: string }, pinned: boolean, };
