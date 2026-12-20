
import type { Algo } from "./Algo";
import type { CompareError } from "./CompareError";
import type { PairedEntry } from "./PairedEntry";
import type { SoloEntry } from "./SoloEntry";

export type CompareReport = { singleFile: boolean, rootA: string, rootB: string, algo: Algo, identical: Array<PairedEntry>, differ: Array<PairedEntry>, sizeDiffer: Array<PairedEntry>, onlyA: Array<SoloEntry>, onlyB: Array<SoloEntry>, errors: Array<CompareError>, };
