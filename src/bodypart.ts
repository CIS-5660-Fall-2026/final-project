export const BODYPART_TYPES = ['body', 'leg', 'neck', 'head', 'tail'] as const;
export type BodyPartTypes = (typeof BODYPART_TYPES)[number];
