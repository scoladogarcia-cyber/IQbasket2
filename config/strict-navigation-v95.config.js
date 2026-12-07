/** Release guard. Off until actual data endpoint enforcement and reviewed
 * migration have passed. Never a client-side security boundary. Vite public
 * build setting; cannot be used to infer license ownership.
 */
export const STRICT_NAVIGATION_V95_ENABLED=import.meta.env?.VITE_IQ_STRICT_NAVIGATION_V95==="true";
