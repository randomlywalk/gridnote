export type MarkerKind = 'max' | 'min' | 'inflection' | 'asymptote';

export type IntervalTrend = 'inc' | 'dec' | 'concave_up' | 'concave_down';

export interface SketchPoint {
  x: number;
  y: number;
}

export interface SketchStroke {
  id: string;
  color: string;
  points: SketchPoint[];
}

export interface GraphMarker {
  id: string;
  x: number;
  y: number;
  kind: MarkerKind;
  label: string;
}

export interface ShadedInterval {
  id: string;
  startX: number;
  endX: number;
  trend: IntervalTrend;
}

export interface CalculusProblem {
  id: string;
  title: string;
  expression: string;
  displayFormula: string;
  topicTag: string;
  promptQuestion: string;
  domainNote: string;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  authorUid: string;
  authorName: string;
  isPreset: boolean;
  visibility: 'classroom';
  createdAtMs?: number;
}

export interface StudentSubmission {
  id: string;
  problemId: string;
  authorUid: string;
  authorName: string;
  studentDerivativeExpr: string;
  studentSecondDerivativeExpr?: string;
  differentiationMethod: string;
  derivativeVerified: boolean;
  intervalsSummary?: string;
  extremaAndInflection?: string;
  asymptotesAndDomain?: string;
  reasoningSteps: string;
  strokes: SketchStroke[];
  markers: GraphMarker[];
  shadedIntervals: ShadedInterval[];
  aiStrengths?: string;
  aiNextPrompt?: string;
  endorsementCount: number;
  visibility: 'classroom';
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface PeerComment {
  id: string;
  problemId: string;
  submissionId: string;
  authorUid: string;
  authorName: string;
  kind: 'agree' | 'question';
  body: string;
  createdAtMs?: number;
}

export interface DerivativeHintResponse {
  feedbackSummary: string;
  ruleCheck: string;
  guidingQuestion: string;
  encourageNextStep: boolean;
}

export interface ReasoningAnalysisResponse {
  wellConnected: string[];
  thinkDeeper: string[];
  socraticQuestions: string[];
  misconceptionAlert: string;
}

export interface PeerComparisonResponse {
  sharedInsights: string[];
  keyDifferences: Array<{
    aspect: string;
    comparison: string;
  }>;
  discussionPrompts: string[];
}

export interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}
