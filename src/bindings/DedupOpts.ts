
import type { Algo } from "./Algo";

export type DedupOpts = { algo: Algo, followSymlinks: boolean, includeHidden: boolean, minSize: number | null, maxSize: number | null, };
