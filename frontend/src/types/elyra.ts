export type EmotionClass =
  | "angry"
  | "disgust"
  | "fear"
  | "happy"
  | "neutral"
  | "sad"
  | "surprise";

export type PredictedExpression = EmotionClass | "uncertain";

export const CNN_EMOTIONS: EmotionClass[] = [
  "angry",
  "disgust",
  "fear",
  "happy",
  "neutral",
  "sad",
  "surprise",
];

export const EMOTION_COLORS: Record<PredictedExpression, string> = {
  happy: "#829A55",
  surprise: "#B4CF78",
  neutral: "#A8B5A5",
  sad: "#648C82",
  fear: "#C5A869",
  angry: "#D97762",
  disgust: "#7C8C4E",
  uncertain: "#7A867D",
};

export interface UserSummary {
  id: string;
  name: string;
  email: string;
  role: string;
  createdAt: string;
}

export interface CameraPreferences {
  preferredDeviceId: string;
  mirrorVideo: boolean;
  inferenceIntervalMs: number;
  confidenceThreshold: number;
}

export interface PrivacyPreferences {
  webcamConsentGranted: boolean;
  autoSaveSessions: boolean;
  storeFrameImages: boolean;
}

export interface NotificationPreferences {
  sessionCompleteAlert: boolean;
  modelIntegrityAlert: boolean;
}

export interface UserProfile extends UserSummary {
  cameraPreferences: string;
  privacyPreferences: string;
  notificationPreferences: string;
  theme: string;
}

export interface ModelStatus {
  status: string;
  modelName: string;
  modelVersion: string;
  trainedWeightsLoaded: boolean;
  integrityVerified: boolean;
  sha256Checksum: string | null;
  inputShape: number[];
  emotionClasses: EmotionClass[];
  message: string;
}

export interface ModelVersionInfo {
  modelName: string;
  version: string;
  inputShape: string;
  classMapping: Record<string, string>;
  sha256Checksum: string | null;
}

export interface InferencePrediction {
  success: boolean;
  modelVersion: string;
  modelName: string;
  predictedExpression: PredictedExpression;
  confidence: number;
  uncertain: boolean;
  confidenceThreshold: number;
  probabilities: Record<EmotionClass, number>;
  faceDetected: boolean;
  facesCount: number;
  inferenceLatencyMs: number;
  preprocessingApplied: string;
  selectedFace?: { trackId: number; box: { x: number; y: number; width: number; height: number }; confidence: number } | null;
  allFaces?: Array<{ trackId: number; box: { x: number; y: number; width: number; height: number }; confidence: number }>;
  persistedRecordId?: number | null;
}

export interface AnalysisSessionSummary {
  id: string;
  title: string;
  sessionStart: string;
  sessionEnd: string | null;
  durationSeconds: number;
  modelVersion: string;
  dominantExpression: string | null;
  averageConfidence: number;
  totalFrames: number;
  createdAt: string;
}

export interface ExpressionStatistic {
  expressionClass: string;
  occurrenceCount: number;
  averageConfidence: number;
}

export interface ExpressionResultRecord {
  id: number;
  expressionClass: string;
  confidence: number;
  uncertain: boolean;
  probabilities: Record<string, number>;
  inferenceLatencyMs: number;
  timestamp: string;
  modelVersion: string;
}

export interface AnalysisSessionDetail {
  session: AnalysisSessionSummary;
  statistics: ExpressionStatistic[];
  results: ExpressionResultRecord[];
}

export interface PagedResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface InsightsOverview {
  totalSessions: number;
  totalFramesAnalyzed: number;
  totalDurationSeconds: number;
  dominantExpression: string | null;
  averageConfidence: number;
  latestSession: AnalysisSessionSummary | null;
}

export interface DistributionItem {
  expressionClass: string;
  occurrenceCount: number;
  percentage: number;
  averageConfidence: number;
}

export interface InsightsDistribution {
  totalOccurrences: number;
  items: DistributionItem[];
}

export interface TrendPoint {
  date: string;
  frameCount: number;
  averageConfidence: number;
  dominantExpression: string;
  angry: number;
  disgust: number;
  fear: number;
  happy: number;
  neutral: number;
  sad: number;
  surprise: number;
}

export interface InsightsTrends {
  points: TrendPoint[];
  recentSessions: AnalysisSessionSummary[];
}

export interface ReportSummaryContent {
  sessionId: string;
  sessionStart: string;
  sessionEnd: string | null;
  durationSeconds: number;
  modelVersion: string;
  totalFrames: number;
  dominantExpression: string | null;
  averageConfidence: number;
  distribution: ExpressionStatistic[];
  observations: string[];
}

export interface ReportRecord {
  id: string;
  sessionId: string;
  title: string;
  sha256Checksum: string;
  summary: ReportSummaryContent;
  createdAt: string;
}

export interface AdminUserRecord {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  emailVerified: boolean;
  failedLoginAttempts: number;
  lockedUntil: string | null;
  sessionsCount: number;
  totalFrames: number;
  createdAt: string;
  lastActivityAt: string | null;
}

export interface AdminActivityRecord {
  id: number | string;
  userId: string | null;
  userEmail: string | null;
  userName: string | null;
  eventType: string;
  summary: string;
  createdAt: string;
}

export interface AdminSessionRecord {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  title: string;
  modelVersion: string;
  dominantExpression: string | null;
  averageConfidence: number;
  totalFrames: number;
  createdAt: string;
}

export interface AdminDashboardData {
  stats: {
    totalUsers: number;
    activeUsers: number;
    adminUsers: number;
    suspendedUsers: number;
    verifiedUsers: number;
    lockedUsers: number;
    totalSessions: number;
    totalFramesAnalyzed: number;
    totalActivities: number;
  };
  users: AdminUserRecord[];
  activities: AdminActivityRecord[];
  sessions: AdminSessionRecord[];
}

