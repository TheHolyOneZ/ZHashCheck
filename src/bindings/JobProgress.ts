

export type JobProgress = { id: string, filesDone: number, filesTotal: number, bytesDone: number, bytesTotal: number, throughputBps: number, etaS: number | null, stage: string | null, };
