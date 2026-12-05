/** Single source for local ports. Import from here, do not repeat the numbers. */
export const PORTS = {
  maid: 5173,
  /** The second app, apps/maid-bicycle */
  maidBicycle: 5176,
  /** The third app, apps/maid-parking */
  maidParking: 5177,
  /** The fourth app, apps/maid-indoor */
  maidIndoor: 5178,
  /** The fifth app, apps/maid-lanes */
  maidLanes: 5179,
  /** The sixth app, apps/maid-golf */
  maidGolf: 5180,
  /** apps/maid-climbing (the seventh app) */
  maidClimbing: 5181,
  /** apps/maid-buildings (the eighth app): building mapping campaigns */
  maidBuildings: 5182,
  /** apps/maid-maproulette (the ninth app): MapRoulette challenges */
  maidMapRoulette: 5183,
  /** apps/maid-zones (the tenth app): traffic sign zones */
  maidZones: 5185,
  /** Production build of Maid, used by the benchmark */
  maidBuild: 5175,
  // not 5174: that is taken by other Vite projects on this machine
  compare: 5184,
  /** The react-map-gl benchmark's own page (tools/bench/rmgl), served only while `bun run bench-rmgl` runs */
  rmglBench: 5186,
  id: 8081,
  rapid: 8082,
  mockApi: 8090,
  /** The build `bun run sim-measure` serves to the iOS simulator, and the server its page reports to */
  simBuild: 5192,
  perfReport: 8096,
} as const
