/** Each stage begins at a real initialization boundary, not a timer. */
export const BOOT_STAGES = [
  { id: 'journal', label: 'Journal', activity: 'Opening your local journey' },
  { id: 'renderer', label: 'Renderer', activity: 'Starting the renderer' },
  { id: 'physics', label: 'Physics', activity: 'Starting vehicle physics' },
  { id: 'route', label: 'Route', activity: 'Building the mountain pass and preparing your rig' },
] as const;

export type BootStage = typeof BOOT_STAGES[number]['id'];
