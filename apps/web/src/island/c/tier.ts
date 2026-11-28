/** Load and warm-up limits of island C (the quality ladder lives in quality.ts). */
/** A .glb or texture still not loaded after this is settled as failed (the queue moves on). */
export const LOAD_TIMEOUT_MS = 20_000;
/** Rendered frames after load and compile that are not sampled (texture uploads, first draws). */
export const WARMUP_S = 0.5;
/** Most one frame adds to the warm-up and compile counters, so a single stall cannot finish either. */
export const GATE_STEP_S = 0.1;
/** A shader compile that has not reported done after this many seconds of frames is not waited for. */
export const COMPILE_GIVE_UP_S = 5;
/** A loading manager still busy this long after the island files settled (a hung request) is not waited for. */
export const IDLE_GIVE_UP_S = LOAD_TIMEOUT_MS / 1000;
