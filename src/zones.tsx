// Single source of truth for the zones a fresh install starts with.
// Only names live here: colours are assigned automatically (firm, distinct colours)
// and zones are managed from the Admin screen after the first run.
export const zones: { id: string; name: string }[] = [
  { id: 'zone-1', name: 'Zone 1' },
  { id: 'zone-2', name: 'Zone 2' },
  { id: 'zone-3', name: 'Zone 3' },
  { id: 'zone-4', name: 'Zone 4' },
  { id: 'zone-5', name: 'Zone 5' },
  { id: 'zone-6', name: 'Zone 6' },
];
export default zones;
