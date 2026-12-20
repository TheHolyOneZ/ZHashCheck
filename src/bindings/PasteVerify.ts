
import type { Algo } from "./Algo";
import type { VerifyOutcome } from "./VerifyOutcome";

export type PasteVerify = { path: string, algo: Algo, outcome: VerifyOutcome, computed: string, expected: string, tried: Array<Algo>, };
