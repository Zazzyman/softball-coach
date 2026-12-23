// Indexes into the 33 body points that MediaPipe's pose model returns.
export const LM = {
  nose: 0, earL: 7, earR: 8,
  shoulderL: 11, shoulderR: 12, elbowL: 13, elbowR: 14, wristL: 15, wristR: 16,
  hipL: 23, hipR: 24, kneeL: 25, kneeR: 26, ankleL: 27, ankleR: 28,
  heelL: 29, heelR: 30, toeL: 31, toeR: 32,
};

export const BONES = [
  ['shoulderL', 'shoulderR'], ['shoulderL', 'hipL'], ['shoulderR', 'hipR'], ['hipL', 'hipR'],
  ['shoulderL', 'elbowL'], ['elbowL', 'wristL'], ['shoulderR', 'elbowR'], ['elbowR', 'wristR'],
  ['hipL', 'kneeL'], ['kneeL', 'ankleL'], ['hipR', 'kneeR'], ['kneeR', 'ankleR'],
  ['ankleL', 'toeL'], ['ankleR', 'toeR'],
].map(([a, b]) => [LM[a], LM[b]]);

/** The six joints of one side of the body, 'L' or 'R'. */
export const sideOf = (s) => ({
  shoulder: LM['shoulder' + s], elbow: LM['elbow' + s], wrist: LM['wrist' + s],
  hip: LM['hip' + s], knee: LM['knee' + s], ankle: LM['ankle' + s],
  heel: LM['heel' + s], toe: LM['toe' + s],
});

export const other = (s) => (s === 'R' ? 'L' : 'R');

// Torso (shoulder line to hip line) as a share of standing height, from
// Drillis & Contini's body segment proportions (0.818 H - 0.530 H). It lets
// distances be shown as "% of height", so players of any size compare fairly.
export const TORSO_OF_HEIGHT = 0.288;
