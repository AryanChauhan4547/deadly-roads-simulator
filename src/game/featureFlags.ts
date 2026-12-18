/**
 * Feature flags for systems that exist in code but are not presented yet.
 *
 * RECOVERY_DIALOG_ENABLED: Aryan asked on 2026-12-18 to remove the
 * "VEHICLE IMMOBILIZED / ENGINE DESTROYED" winch/tow recovery dialog for
 * now ("ise remove kro abhi kaam ka nahi hai, end me dalenge" — remove it,
 * it is not useful now, we will add it at the end). The damage/recovery
 * systems stay in code; flip this to true to re-enable the dialog and
 * immobilization trapping. Tracked in docs/ROADMAP.md + KNOWN_ISSUES.md.
 */
export const RECOVERY_DIALOG_ENABLED = false;
