/** Visual rollout is independent of commercial enrollment.
 * Defaults ON for all current profiles; explicit false restores the old shell.
 * This flag changes presentation only, never permissions or product grants.
 */
export const EXPERIENCE_V95_ENABLED=import.meta.env?.VITE_IQ_EXPERIENCE_V95!=="false";
