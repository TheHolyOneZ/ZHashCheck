
import type { Algo } from "./Algo";
import type { DuplicateFile } from "./DuplicateFile";

export type DuplicateGroup = { hash: string, algo: Algo, sizeEach: number, files: Array<DuplicateFile>, wastedBytes: number, };
