// Skeleton definition shared by the character builder and the motions.
// Units are metres. The character faces +Z, its left side is +X, up is +Y.

export const DIM = {
  STAND: 0.615,   // hips height when standing (legs very slightly bent)
  HIPX: 0.09,     // hip joint sideways offset from the hips bone
  HIPDROP: 0.02,  // hip joint below the hips bone
  THIGH: 0.28,
  SHIN: 0.26,
  ANKLE: 0.07,    // ankle height above the sole
  DECK: 0.084,    // skateboard deck top above the ground
};

// name, parent, rest offset from parent
export const REST = [
  ['hips', null, [0, DIM.STAND, 0]],
  ['spine', 'hips', [0, 0.07, 0]],
  ['chest', 'spine', [0, 0.13, 0]],
  ['neck', 'chest', [0, 0.17, 0]],
  ['head', 'neck', [0, 0.05, 0]],
  ['upperArmL', 'chest', [0.2, 0.115, 0]],
  ['lowerArmL', 'upperArmL', [0, -0.2, 0]],
  ['handL', 'lowerArmL', [0, -0.19, 0]],
  ['upperArmR', 'chest', [-0.2, 0.115, 0]],
  ['lowerArmR', 'upperArmR', [0, -0.2, 0]],
  ['handR', 'lowerArmR', [0, -0.19, 0]],
  ['upperLegL', 'hips', [DIM.HIPX, -DIM.HIPDROP, 0]],
  ['lowerLegL', 'upperLegL', [0, -DIM.THIGH, 0]],
  ['footL', 'lowerLegL', [0, -DIM.SHIN, 0]],
  ['upperLegR', 'hips', [-DIM.HIPX, -DIM.HIPDROP, 0]],
  ['lowerLegR', 'upperLegR', [0, -DIM.THIGH, 0]],
  ['footR', 'lowerLegR', [0, -DIM.SHIN, 0]],
];

export const BONES = REST.map((r) => r[0]);
