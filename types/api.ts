// Mirror of the live backend response shapes.

export interface AuthUser {
  id: string;
  username: string;
  email: string | null;
  email_verified: boolean;
  is_admin: boolean;
}

export interface ApiTokenResponse {
  access_token: string;
  token_type: string;
  user: {
    id: string;
    username: string;
    email: string | null;
    email_verified: boolean;
    is_admin: boolean;
  };
}

export interface ApiProject {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  location: string | null;
  status: string;
  owner_id: string | null;
  floorplan_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface ApiProjectMember {
  user_id: string;
  username: string;
  email: string | null;
  role: 'owner' | 'editor' | 'viewer';
  joined_at: string;
}

export interface ApiRobotPresence {
  robot_id: string;
  status: string;
  current_mission_id: string | null;
  hostname: string | null;
  connection: ApiRobotConnection | null;
  last_seen_at: string;
}

export interface ApiRobotSummary {
  robot_id: string;
  username: string;
  status: string | null;
  current_mission_id: string | null;
  hostname: string | null;
  connection: ApiRobotConnection | null;
  last_seen_at: string | null;
  /** What the robot can capture right now: supported by SiteScope and its payload detected. */
  capture_capabilities?: ApiRobotCaptureCapability[];
  /** The robot's payload catalogue, from its drivers' manifests (flexible payload data). */
  payloads?: ApiRobotPayload[];
}

export interface ApiRobotPayloadSetting {
  key: string;
  label: string;
  type: 'enum' | 'number' | 'integer' | 'boolean' | 'string';
  help?: string | null;
  unit?: string | null;
  options?: Array<{ value: string; label: string }> | null;
  min?: number | null;
  max?: number | null;
  step?: number | null;
  max_length?: number | null;
  /** Outputs the setting applies to; empty = all. */
  outputs: string[];
  default?: unknown;
  has_default: boolean;
}

export interface ApiRobotPayloadOutput {
  id: string;
  shape: string;
  label: string;
  has_viewer: boolean;
  declared_shape?: string | null;
}

export interface ApiRobotPayload {
  id: string;
  kind: string;
  name: string;
  connected: boolean;
  detail: string | null;
  reported: boolean;
  status: 'available' | 'download_only' | 'unavailable';
  available: boolean;
  reason: string | null;
  download_only_note: string | null;
  outputs: ApiRobotPayloadOutput[];
  settings: ApiRobotPayloadSetting[];
  required_settings: string[];
  mount?: ApiPayloadMount | null;
  /** When SiteScope first saw this payload on the robot (null before the robot reports any). */
  first_seen_at?: string | null;
  /** Added to the robot within the last week (not what the robot had at its first report). */
  is_new?: boolean;
  /** Added with the "Add payload" form, so it can be changed and removed there. */
  added_from_website?: boolean;
}

export type ApiPayloadSetupAction = 'scan' | 'listen' | 'test' | 'save' | 'remove';

export interface ApiPayloadSetupAccess {
  allowed: boolean;
  ready: boolean;
  reason: string | null;
}

/** One step of the "Add payload" form, done by the robot. `result` depends on the action. */
export interface ApiPayloadSetupStep {
  id: string;
  action: ApiPayloadSetupAction;
  status: string;
  detail: string | null;
  result: Record<string, unknown> | null;
}

export interface ApiPayloadSchedules {
  names: string[];
  hidden: number;
}

export interface ApiRobotCaptureCapability {
  output: string;
  label: string;
  available: boolean;
  /** False for robots that don't report payloads yet: available by default. */
  reported: boolean;
  payload_name: string | null;
  reason: string | null;
}

export interface ApiRobotTelemetryPoint {
  x: number;
  y: number;
  z: number;
  yaw: number | null;
}

export interface ApiRobotTelemetryVelocity {
  linear_x: number;
  linear_y: number;
  angular_z: number;
  source_topic: string | null;
}

export interface ApiRobotTelemetry {
  robot_id: string;
  reported_at_utc: string | null;
  received_at_utc: string;
  mission_id: string | null;
  frame: string;
  pose: ApiRobotTelemetryPoint;
  velocity: ApiRobotTelemetryVelocity | null;
  goal: ApiRobotTelemetryPoint | null;
  global_path: ApiRobotTelemetryPoint[];
  local_path: ApiRobotTelemetryPoint[];
  active_waypoint: Record<string, unknown> | null;
  status: string | null;
  source: string | null;
}

export interface ApiRobotMissionStep {
  id: string;
  sequence_index: number;
  waypoint_name: string;
  room_slug: string | null;
  status: string;
  error_message: string | null;
  navigation_goal_id: string | null;
  navigation_result: string | null;
  uploaded_file_id: string | null;
  /** The stop's capture record (all files and measurements taken there). */
  capture_id?: string | null;
  started_at: string | null;
  completed_at: string | null;
}

export interface ApiRobotMission {
  id: string;
  robot_id: string;
  project_id: string;
  project_slug: string;
  status: string;
  capture_mode: string;
  capture_date: string;
  waypoints: unknown[];
  room_slug_map: Record<string, string>;
  retry_policy: Record<string, unknown>;
  robot_meta: Record<string, unknown>;
  schedule_id: string | null;
  scheduled_for: string | null;
  created_at: string;
  dispatched_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  cancel_requested_at: string | null;
  cancel_acknowledged_at: string | null;
  cancel_error: string | null;
  steps: ApiRobotMissionStep[];
  result: Record<string, unknown> | null;
}

export interface ApiRobotMissionSchedule {
  id: string;
  name: string;
  robot_id: string;
  project_id: string;
  project_slug: string;
  capture_point_ids: string[];
  local_time: string;
  timezone: string;
  weekdays: number[];
  enabled: boolean;
  capture_mode: string;
  retry_policy: Record<string, unknown>;
  robot_meta: Record<string, unknown>;
  busy_policy: 'skip' | 'queue';
  auto_connect: boolean;
  max_lateness_minutes: number;
  next_run_at: string | null;
  last_run_at: string | null;
  last_outcome: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

export type ApiRobotConnection = 'disconnected' | 'connecting' | 'connected' | 'disconnecting';

export type ApiRobotCommandKind =
  | 'connect'
  | 'disconnect'
  | 'map_start'
  | 'map_save'
  | 'map_cancel'
  | 'map_rollback';

export interface ApiRobotCommand {
  id: string;
  robot_id: string;
  kind: ApiRobotCommandKind;
  /** Arguments for mapping commands, e.g. { map_name, project_id }. */
  params?: Record<string, unknown>;
  status: string;
  connection: ApiRobotConnection | null;
  detail: string | null;
  progress_events: Array<Record<string, unknown>>;
  created_at: string;
  dispatched_at: string | null;
  completed_at: string | null;
}

export interface ApiRobotCapturePoint {
  id: string;
  project_id: string;
  name: string;
  room_slug: string | null;
  map_x: number;
  map_y: number;
  yaw: number;
  floorplan_x: number | null;
  floorplan_y: number | null;
  source: string;
  metadata: Record<string, unknown>;
  /** Placed on a different robot map than the project's current one: not usable. */
  retired?: boolean;
  map_version?: number | null;
  created_at: string;
  updated_at: string;
}

export interface ApiRobotMap {
  image_url: string;
  width: number;
  height: number;
  resolution: number;
  origin_x: number;
  origin_y: number;
  origin_yaw: number;
  frame: string;
  yaml_object_name: string | null;
  image_object_name: string | null;
  map_version?: number | null;
  map_name?: string | null;
  uploaded_at?: string | null;
  /** The map the project can switch back to. */
  previous_map_name?: string | null;
  previous_map_version?: number | null;
  previous_uploaded_at?: string | null;
}

export interface ApiRobotMapPreviewPose {
  x: number;
  y: number;
  yaw?: number | null;
}

/** The map being recorded, streamed from the laptop while SLAM runs. */
export interface ApiRobotMapPreview {
  session_id: string;
  started_at_utc: string;
  updated_at_utc: string;
  map_updated_at_utc: string | null;
  /** Where the robot was when mapping started: where it has to be when the map is saved. */
  home: ApiRobotMapPreviewPose | null;
  pose: ApiRobotMapPreviewPose | null;
  trail: ApiRobotMapPreviewPose[];
  distance_m: number;
  map: {
    seq: number;
    width: number;
    height: number;
    resolution: number;
    origin_x: number;
    origin_y: number;
    mapped_area_m2: number | null;
    /** PNG data URL, null when the request said it already has this seq. */
    image: string | null;
  } | null;
}

/** Saved robot start/return pose reported by the on-site control panel. */
export interface ApiRobotHomePose {
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  frame: string;
  source?: string | null;
  yaw_rad?: number | null;
  yaw_deg?: number | null;
  captured_at_unix?: number | null;
}

export interface ApiRobotPairingToken {
  id: string;
  robot_id: string;
  token: string;
  default_project_slug: string | null;
  note: string | null;
  expires_at: string | null;
  claimed_at: string | null;
  claimed_hostname: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface AdminUser {
  id: string;
  username: string;
  email: string | null;
  is_admin: boolean;
  is_active: boolean;
  is_robot: boolean;
  created_at: string;
}

export type Point = { x: number; y: number };

export type PolygonCoordinates = { type: 'polygon'; points: Point[] };
export type PinCoordinates    = { type: 'pin'; x: number; y: number };
export type RectCoordinates   = { x: number; y: number; width: number; height: number };

export type FloorPlanCoordinates = PolygonCoordinates | PinCoordinates | RectCoordinates;

export function isPolygonCoords(c: FloorPlanCoordinates): c is PolygonCoordinates {
  return 'type' in c && (c as PolygonCoordinates).type === 'polygon';
}
export function isPinCoords(c: FloorPlanCoordinates): c is PinCoordinates {
  return 'type' in c && (c as PinCoordinates).type === 'pin';
}
export function isRectCoords(c: FloorPlanCoordinates): c is RectCoordinates {
  return !('type' in c);
}

export interface ApiRoom {
  id: string;
  name: string;
  slug: string;
  project_id: string;
  sort_order: number;
  floor_plan_coordinates: FloorPlanCoordinates | null;
}

/** A file's *shape* (backend app/services/shapes.py). The first four are the
 *  original types; the rest come from flexible payload data. Old or future
 *  servers may send a value not listed here, which the explorer treats as
 *  "other" (Download only), hence the open `string` arm. */
export type KnownMediaType =
  | 'image'
  | 'image360'
  | 'video'
  | 'video360'
  | 'pointcloud'
  | 'pdf'
  | 'audio'
  | 'measurements'
  | 'other';
export type MediaType = KnownMediaType | (string & {});

/** Which payload produced a file (robot uploads only). */
export interface ApiPayloadSummary {
  id?: string;
  kind?: string;
  name?: string;
  model?: string;
  serial?: string;
  requested_media_type?: string;
  /** Where the payload points relative to the 360 camera (for overlays on the stop page). */
  mount?: ApiPayloadMount | null;
  settings?: Record<string, string | number | boolean>;
  /** A walkthrough video's stops (backend/app/services/walkthrough.py). */
  walkthrough?: ApiWalkthrough | null;
}

export interface ApiWalkthroughStop {
  /** Seconds from the start of the video. */
  t: number;
  label: string;
  capture_id?: string;
  step_index?: number;
}

export interface ApiWalkthrough {
  mission_id?: string;
  stops: ApiWalkthroughStop[];
}

export interface ApiPayloadMount {
  yaw_deg: number;
  pitch_deg: number;
  hfov_deg: number;
  vfov_deg: number;
}

export interface ApiMediaFile {
  id: string;
  src: string;
  type: MediaType;
  file_name: string;
  full_src?: string | null;
  capture_date: string;
  uploaded_by_user_id?: string | null;
  conversion_status?: string | null;
  conversion_error?: string | null;
  capture_id?: string | null;
  payload?: ApiPayloadSummary | null;
  file_size?: number | null;
  content_type?: string | null;
}

export interface ApiFileAssetDetails {
  id: string;
  room_id: string;
  room_name: string;
  room_slug: string;
  project_id: string;
  project_name: string;
  project_slug: string;
  media_type: MediaType;
  display_name: string;
  original_name: string;
  capture_date: string;
  content_type: string | null;
  file_size: number | null;
  sha256_hash: string | null;
  created_at: string;
  metadata: Record<string, unknown>;
  can_delete: boolean;
  payload?: (ApiPayloadSummary & Record<string, unknown>) | null;
  capture?: ApiCaptureSummary | null;
}

/** The robot stop a file belongs to, as shown in the file's details. */
export interface ApiCaptureSummary {
  id: string;
  waypoint_name: string | null;
  waypoint_key: string | null;
  captured_at: string;
  mission_id: string | null;
  step_index: number | null;
  robot_username: string | null;
  measurement_count: number;
}

export interface ApiQualityExportEstimate {
  asset_count: number;
  row_count: number;
  filename: string;
}

export interface ApiMissionSummaryExportEstimate {
  mission_count: number;
  waypoint_count: number;
  filename: string;
}

export interface ApiRoomMediaGroup {
  images: ApiMediaFile[];
  videos: ApiMediaFile[];
  pointclouds: ApiMediaFile[];
  pdfs: ApiMediaFile[];
  /** Groups beyond the original four ("audio", "measurements", "other" =
   *  Download only, ...). Only non-empty groups are present. Older servers
   *  omit it. */
  extra?: Record<string, ApiMediaFile[]>;
  /** Measurements taken at robot stops in this room (and date). */
  measurement_count?: number;
}

export interface ExplorerByDateResponse {
  date: string;
  rooms: Record<string, ApiRoomMediaGroup>;
}

export interface ExplorerByRoomResponse {
  room: string;
  room_name: string;
  dates: Record<string, ApiRoomMediaGroup>;
}

export interface DateMediaCounts {
  images: number;
  videos: number;
  pointclouds: number;
  pdfs: number;
  extra?: Record<string, number>;
}

export interface ExplorerDatesSummaryResponse {
  dates: Record<string, DateMediaCounts>;
}

export interface UploadSingleResponse {
  id: string;
  room: string;
  media_type: string;
  file_name: string;
  capture_date: string;
}

export interface ApiMyUpload {
  id: string;
  room_slug: string;
  room_name: string;
  media_type: string;
  file_name: string;
  capture_date: string;
  created_at: string;
  src: string;
  full_src: string | null;
  conversion_status?: string | null;
}

export interface ApiConversionStatus {
  status: 'pending' | 'processing' | 'ready' | 'failed' | 'unknown';
  error?: string | null;
}

export interface ApiPrecheckHash {
  duplicate: boolean;
  room_name?: string | null;
  capture_date?: string | null;
  display_name?: string | null;
}

export interface ApiBulkActionResult {
  affected: number;
  skipped: number;
}

export interface ApiProjectActivityEntry {
  id: string;
  project_id: string;
  user_id: string | null;
  username: string;
  // Dotted action key (e.g. 'upload.image', 'annotation.create',
  // 'report.publish', 'member.add', 'member.remove'). Kept as a string
  // (not a union) so new actions on the backend don't break the type.
  action: string;
  target_type: string | null;
  target_id: string | null;
  // Free-form bag of display fields written by the backend per action.
  // The feed component picks fields out of here by name; unknown actions
  // fall back to a generic rendering.
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export interface ApiReport {
  id: string;
  file_id: string;
  label: string | null;
  ai_description: string | null;
  manual_observations: string | null;
  flags: string[];
  screenshots: string[];
  created_by: string | null;
  pdf_url: string | null;
  created_at: string;
}

export interface ApiComparisonDraft {
  id: string;
  file_id: string;
  label: string | null;
  manual_observations: string | null;
  flags: string[];
  pdf_url: string | null;
  created_at: string;
}

export interface ApiComparisonDraftDetail extends ApiComparisonDraft {
  state_json: Record<string, unknown> | null;
}

export interface ApiViewerFieldDraft {
  id: string;
  file_id: string;
  viewer_kind: string;
  label: string | null;
  manual_observations: string | null;
  flags: string[];
  created_at: string;
}

export interface ApiViewerFieldDraftDetail extends ApiViewerFieldDraft {
  state_json: Record<string, unknown> | null;
}

export interface ApiAnnotation {
  id: string;
  file_id: string;
  x: number;
  y: number;
  text: string;
  // Optional category. The UI uses this to color the pin and render a
  // chip in the details modal. Same taxonomy as report flags.
  flag?: AnnotationFlag | null;
  // Same-file pointer to another annotation. Frontend resolves to the
  // annotation's index ("see #4") at render time.
  linked_annotation_id?: string | null;
  // Backend-served attachment URL when an image is attached. Null otherwise.
  attachment_url?: string | null;
  // The user who placed the annotation. Only the creator (or an admin) may
  // edit/delete it; null for legacy pins created before this was tracked.
  created_by_user_id?: string | null;
  created_at: string;
}

export type AnnotationFlag = 'safety' | 'quality' | 'delayed';

// ---------------------------------------------------------------------------
// Flexible payload data: shapes, capture records, measurements
// ---------------------------------------------------------------------------

export interface ApiShape {
  key: string;
  label: string;
  group: string;
  viewer: string | null;
  has_viewer: boolean;
  canonical_extension: string;
  bucket: string;
}

export interface ApiShapeGroup {
  key: string;
  label: string;
  always_show: boolean;
  download_only: boolean;
}

export interface ApiShapeRegistry {
  shapes: ApiShape[];
  groups: ApiShapeGroup[];
}

export interface ApiMeasurement {
  id: string;
  capture_id: string | null;
  waypoint_key: string | null;
  waypoint_name: string | null;
  name: string;
  value: number;
  unit: string | null;
  payload_id: string | null;
  payload_kind: string | null;
  captured_at: string;
  image_x: number | null;
  image_y: number | null;
  file_id: string | null;
}

export interface ApiCapture {
  id: string;
  project_id: string;
  project_slug: string | null;
  room_id: string | null;
  room_name: string | null;
  room_slug: string | null;
  waypoint_key: string | null;
  waypoint_name: string | null;
  capture_point_id: string | null;
  mission_id: string | null;
  step_index: number | null;
  robot_username: string | null;
  source: string;
  captured_at: string;
  capture_date: string;
  pose: Record<string, number | string> | null;
  map_version: string | null;
  payloads: Array<Record<string, unknown>>;
  files: ApiMediaFile[];
  measurements: ApiMeasurement[];
}

export interface ApiMeasurementNameSummary {
  name: string;
  unit: string | null;
  count: number;
  last_value: number | null;
  last_at: string | null;
}

export interface ApiMeasuredWaypoint {
  waypoint_key: string;
  waypoint_name: string | null;
  room_name: string | null;
  last_at: string | null;
  names: ApiMeasurementNameSummary[];
}

export interface ApiMeasurementThreshold {
  name: string;
  min_value: number | null;
  max_value: number | null;
}

export interface ApiMeasurementPoint {
  id: string;
  captured_at: string;
  value: number;
  unit: string | null;
  capture_id: string | null;
  file_id: string | null;
  payload_id: string | null;
  mission_id: string | null;
}

export interface ApiMeasurementSeries {
  waypoint_key: string;
  waypoint_name: string | null;
  name: string | null;
  names: ApiMeasurementNameSummary[];
  points: ApiMeasurementPoint[];
  threshold: ApiMeasurementThreshold | null;
  can_edit_threshold: boolean;
}

export interface ApiWaypointVisit {
  capture_id: string;
  waypoint_name: string | null;
  captured_at: string;
  capture_date: string;
  mission_id: string | null;
  step_index: number | null;
  room_name: string | null;
  robot_username: string | null;
  file_count: number;
  measurement_count: number;
  thumbnail: string | null;
  payload_names: string[];
}
