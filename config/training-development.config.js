/** Canonical V1 concepts for the shared training-development workspace.
 * Independent from team/personal/technification session kinds and legacy focus codes.
 * No implicit conversion of historical observations.
 */
export const TRAINING_HISTORY_PAGE_SIZE = 10;
export const TRAINING_DEVELOPMENT_TYPES = Object.freeze(["PHYSICAL","STRATEGIC","COGNITIVE","SKILLS"]);
export const TRAINING_SELF_PERCEPTION_DIMENSIONS = Object.freeze([
 "STRENGTH","MENTAL_READINESS","SPEED","MOTOR_COORDINATION","GENERAL_PHYSICAL","CONFIDENCE","ENERGY","MOTIVATION"
]);
export const TRAINING_SCORE_RANGE=Object.freeze({min:1,max:5});
