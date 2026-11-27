import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Compass,
  MessageSquare,
  Send,
  Share2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  checkDerivativeEquivalence,
  type DerivativeCheckResult,
} from '../lib/calculusEngine';
import type {
  CalculusProblem,
  ChatTurn,
  DerivativeHintResponse,
  GraphMarker,
  ReasoningAnalysisResponse,
  ShadedInterval,
  SketchStroke,
} from '../types/calculus';

export type DeckStep = 'derive' | 'explain' | 'coach';

interface ReasoningDeckProps {
  problem: CalculusProblem;
  user: User | null;
  studentDerivativeExpr: string;
  onChangeStudentDerivativeExpr: (val: string) => void;
  studentSecondDerivativeExpr: string;
  onChangeStudentSecondDerivativeExpr: (val: string) => void;
  differentiationMethod: string;
  onChangeDifferentiationMethod: (val: string) => void;
  derivativeVerified: boolean;
  onChangeDerivativeVerified: (val: boolean) => void;
  intervalsSummary: string;
  onChangeIntervalsSummary: (val: string) => void;
  extremaAndInflection: string;
  onChangeExtremaAndInflection: (val: string) => void;
  asymptotesAndDomain: string;
  onChangeAsymptotesAndDomain: (val: string) => void;
  reasoningSteps: string;
  onChangeReasoningSteps: (val: string) => void;
  strokes: SketchStroke[];
  markers: GraphMarker[];
  shadedIntervals: ShadedInterval[];
  aiAnalysis: ReasoningAnalysisResponse | null;
  onChangeAiAnalysis: (val: ReasoningAnalysisResponse | null) => void;
  onSubmitToBoard: () => Promise<void>;
  isSubmitting: boolean;
  submitNotice: string | null;
}

const MATH_SNIPPETS = ['e^(-x)', 'ln(x)', 'sin(x)', 'cos(x)', 'x^2', '()'];
const METHOD_CHIPS = [
  '곱의 미분법',
  '몫의 미분법',
  '합성함수의 미분법',
  '지수·로그함수 미분',
  '삼각함수 미분',
];

export const ReasoningDeck: React.FC<ReasoningDeckProps> = ({
  problem,
  user,
  studentDerivativeExpr,
  onChangeStudentDerivativeExpr,
  studentSecondDerivativeExpr,
  onChangeStudentSecondDerivativeExpr,
  differentiationMethod,
  onChangeDifferentiationMethod,
  derivativeVerified,
  onChangeDerivativeVerified,
  intervalsSummary,
  onChangeIntervalsSummary,
  extremaAndInflection,
  onChangeExtremaAndInflection,
  asymptotesAndDomain,
  onChangeAsymptotesAndDomain,
  reasoningSteps,
  onChangeReasoningSteps,
  markers,
  shadedIntervals,
  aiAnalysis,
  onChangeAiAnalysis,
  onSubmitToBoard,
  isSubmitting,
  submitNotice,
}) => {
  const [activeStep, setActiveStep] = useState<DeckStep>('derive');

  const [derivCheckResult, setDerivCheckResult] = useState<DerivativeCheckResult | null>(null);
  const [secondDerivResult, setSecondDerivResult] = useState<DerivativeCheckResult | null>(null);
  const [derivHint, setDerivHint] = useState<DerivativeHintResponse | null>(null);
  const [derivLoading, setDerivLoading] = useState(false);
  const [derivAiError, setDerivAiError] = useState<string | null>(null);

  const [reasoningLoading, setReasoningLoading] = useState(false);
  const [reasoningError, setReasoningError] = useState<string | null>(null);

  const [chatHistory, setChatHistory] = useState<ChatTurn[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);

  const handleCheckDerivative = async (order: 1 | 2 = 1) => {
    const expr = order === 1 ? studentDerivativeExpr : studentSecondDerivativeExpr;
    if (!expr.trim()) return;

    const check = checkDerivativeEquivalence(
      problem.expression,
      expr,
      problem.xMin,
      problem.xMax,
      order
    );

    if (order === 1) {
      setDerivCheckResult(check);
      onChangeDerivativeVerified(check.isEquivalent);
    } else {
      setSecondDerivResult(check);
    }

    if (!check.validSyntax) return;

    setDerivLoading(true);
    setDerivAiError(null);
    try {
      const res = await fetch('/api/ai/derivative-hint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          functionFormula: problem.expression,
          functionDisplay: problem.displayFormula,
          topicTag: problem.topicTag,
          domainNote: problem.domainNote,
          studentDerivative: expr,
          differentiationMethod,
          isMatched: check.isEquivalent,
          checkDetails: check.summaryText,
          order,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'AI 도함수 점검 요청에 실패했습니다.');
      }
      setDerivHint(data as DerivativeHintResponse);
    } catch (err) {
      setDerivAiError(err instanceof Error ? err.message : 'AI 힌트를 불러오지 못했습니다.');
    } finally {
      setDerivLoading(false);
    }
  };

  const handleAnalyzeReasoning = async () => {
    setReasoningLoading(true);
    setReasoningError(null);
    try {
      const res = await fetch('/api/ai/analyze-reasoning', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          problemTitle: problem.title,
          functionFormula: problem.expression,
          domainNote: problem.domainNote,
          studentDerivative: studentDerivativeExpr,
          studentSecondDerivative: studentSecondDerivativeExpr,
          differentiationMethod,
          derivativeVerified,
          intervalsSummary,
          extremaAndInflection,
          asymptotesAndDomain,
          reasoningSteps,
          markers,
          shadedIntervals,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'AI 논리 점검에 실패했습니다.');
      }
      onChangeAiAnalysis(data as ReasoningAnalysisResponse);
      setActiveStep('coach');
    } catch (err) {
      setReasoningError(err instanceof Error ? err.message : 'AI 논리 점검 중 오류가 발생했습니다.');
    } finally {
      setReasoningLoading(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const msg = chatInput.trim();
    if (!msg || chatLoading) return;

    const nextHistory: ChatTurn[] = [...chatHistory, { role: 'user', text: msg }];
    setChatHistory(nextHistory);
    setChatInput('');
    setChatLoading(true);

    try {
      const res = await fetch('/api/ai/socratic-reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          problemContext: `${problem.title} (${problem.expression}), 학생 도함수: ${studentDerivativeExpr}, 학생 서술: ${reasoningSteps}`,
          history: chatHistory,
          studentMessage: msg,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '응답 생성에 실패했습니다.');
      }
      setChatHistory([...nextHistory, { role: 'model', text: data.reply }]);
    } catch (err) {
      setChatHistory([
        ...nextHistory,
        {
          role: 'model',
          text: err instanceof Error ? err.message : '응답을 불러오지 못했습니다.',
        },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  return (
    <div className="bg-white border border-[#E2DFD5] rounded-xl flex flex-col overflow-hidden">
      {/* Step Navigation Tabs */}
      <div className="p-2 bg-[#FAF9F5] border-b border-[#E2DFD5] grid grid-cols-3 gap-1">
        <button
          type="button"
          onClick={() => setActiveStep('derive')}
          className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
            activeStep === 'derive'
              ? 'bg-white text-[#1C2127] shadow-xs'
              : 'text-[#57606A] hover:text-[#1C2127]'
          }`}
        >
          1. 도함수 구하기
        </button>
        <button
          type="button"
          onClick={() => setActiveStep('explain')}
          className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
            activeStep === 'explain'
              ? 'bg-white text-[#1C2127] shadow-xs'
              : 'text-[#57606A] hover:text-[#1C2127]'
          }`}
        >
          2. 성질 · 근거 설명
        </button>
        <button
          type="button"
          onClick={() => setActiveStep('coach')}
          className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
            activeStep === 'coach'
              ? 'bg-white text-[#1C2127] shadow-xs'
              : 'text-[#57606A] hover:text-[#1C2127]'
          }`}
        >
          3. AI 코칭 점검
        </button>
      </div>

      <div className="p-5 space-y-5 flex-1 overflow-y-auto max-h-[660px]">
        {activeStep === 'derive' && (
          <div className="space-y-4">
            <div>
              <h3 className="text-base font-semibold text-[#1C2127] mb-1">
                직접 도함수 f&apos;(x) 구하기
              </h3>
              <p className="text-xs text-[#57606A] leading-relaxed">
                그래프를 보기 전에 먼저 <span className="font-mono text-[#1C2127]">{problem.displayFormula}</span>를 직접 미분해 식을 적고, 어떤 미분법을 썼는지 기록하세요.
              </p>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-[#1C2127]">
                내가 구한 f&apos;(x) 수식
              </label>
              <input
                type="text"
                value={studentDerivativeExpr}
                onChange={(e) => {
                  onChangeStudentDerivativeExpr(e.target.value);
                  setDerivCheckResult(null);
                  onChangeDerivativeVerified(false);
                }}
                placeholder="예: (1 - x) * e^(-x) 또는 (1 - ln(x)) / x^2"
                className="w-full px-3 py-2 text-sm font-mono bg-[#FAF9F5] border border-[#D6D2C4] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
              <div className="flex flex-wrap gap-1.5">
                {MATH_SNIPPETS.map((snip) => (
                  <button
                    key={snip}
                    type="button"
                    onClick={() =>
                      onChangeStudentDerivativeExpr(`${studentDerivativeExpr}${snip}`)
                    }
                    className="px-2 py-1 text-xs font-mono bg-[#F3F1EA] hover:bg-[#E7E3D7] text-[#1C2127] rounded border border-[#E2DFD5] transition-colors"
                  >
                    {snip}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-[#1C2127]">
                적용한 미분법과 계산 과정
              </label>
              <div className="flex flex-wrap gap-1.5 mb-1">
                {METHOD_CHIPS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() =>
                      onChangeDifferentiationMethod(
                        differentiationMethod
                          ? `${differentiationMethod}, ${m}`
                          : m
                      )
                    }
                    className="px-2 py-1 text-xs bg-white hover:bg-[#FAF9F5] text-[#57606A] hover:text-[#1C2127] rounded border border-[#E2DFD5] transition-colors"
                  >
                    + {m}
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                value={differentiationMethod}
                onChange={(e) => onChangeDifferentiationMethod(e.target.value)}
                placeholder="예: 곱의 미분법을 사용해 앞 식 미분(1·e^-x) + 뒤 식 합성함수 미분(x·(-e^-x))으로 정리함"
                className="w-full px-3 py-2 text-sm bg-[#FAF9F5] border border-[#D6D2C4] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCheckDerivative(1)}
                disabled={!studentDerivativeExpr.trim() || derivLoading}
                className="px-4 py-2 bg-[#1D4ED8] text-white text-xs font-medium rounded-lg hover:bg-[#1E40AF] disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                {derivLoading ? '확인 중...' : "f'(x) 동치 확인 및 힌트 받기"}
              </button>
              <button
                type="button"
                onClick={() => setActiveStep('explain')}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-[#1C2127] bg-[#F3F1EA] hover:bg-[#E7E3D7] rounded-lg transition-colors whitespace-nowrap"
              >
                다음 단계 <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {derivCheckResult && (
              <div
                className={`p-3 rounded-lg border text-xs leading-relaxed ${
                  derivCheckResult.isEquivalent
                    ? 'bg-[#047857]/5 border-[#047857]/30 text-[#047857]'
                    : 'bg-[#B45309]/5 border-[#B45309]/30 text-[#92400E]'
                }`}
              >
                <div className="flex items-center gap-1.5 font-semibold mb-1">
                  {derivCheckResult.isEquivalent ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>도함수 동치 확인 완료</span>
                    </>
                  ) : (
                    <>
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>도함수 식 재점검 필요</span>
                    </>
                  )}
                </div>
                <p>{derivCheckResult.summaryText}</p>
              </div>
            )}

            {derivAiError && (
              <div className="p-3 rounded-lg border border-[#B91C1C]/30 bg-[#B91C1C]/5 text-xs text-[#B91C1C]">
                {derivAiError}
              </div>
            )}

            {derivHint && (
              <div className="p-4 rounded-lg bg-[#FAF9F5] border border-[#E2DFD5] space-y-2 text-xs leading-relaxed">
                <p className="font-semibold text-[#1C2127]">{derivHint.feedbackSummary}</p>
                <p className="text-[#57606A]">
                  <span className="font-medium text-[#1C2127]">미분법 점검:</span> {derivHint.ruleCheck}
                </p>
                <p className="text-[#1D4ED8] font-medium">
                  생각 질문: {derivHint.guidingQuestion}
                </p>
              </div>
            )}

            {/* Optional Second Derivative for Inflection & Concavity */}
            <div className="pt-3 border-t border-[#E2DFD5] space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-[#57606A]">
                  (선택) 이계도함수 f&apos;&apos;(x) 직접 구하기 — 변곡점 · 볼록성 탐구용
                </label>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={studentSecondDerivativeExpr}
                  onChange={(e) => {
                    onChangeStudentSecondDerivativeExpr(e.target.value);
                    setSecondDerivResult(null);
                  }}
                  placeholder="예: (x - 2) * e^(-x)"
                  className="flex-1 px-3 py-1.5 text-xs font-mono bg-[#FAF9F5] border border-[#D6D2C4] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                />
                <button
                  type="button"
                  onClick={() => handleCheckDerivative(2)}
                  disabled={!studentSecondDerivativeExpr.trim() || derivLoading}
                  className="px-3 py-1.5 text-xs font-medium bg-[#F3F1EA] hover:bg-[#E7E3D7] text-[#1C2127] rounded-lg transition-colors whitespace-nowrap"
                >
                  f&apos;&apos;(x) 확인
                </button>
              </div>
              {secondDerivResult && (
                <p
                  className={`text-xs ${
                    secondDerivResult.isEquivalent ? 'text-[#047857]' : 'text-[#B45309]'
                  }`}
                >
                  {secondDerivResult.summaryText}
                </p>
              )}
            </div>
          </div>
        )}

        {activeStep === 'explain' && (
          <div className="space-y-4">
            <div>
              <h3 className="text-base font-semibold text-[#1C2127] mb-1">
                도함수와 그래프 모양 연결하기
              </h3>
              <p className="text-xs text-[#57606A] leading-relaxed">
                방금 구한 <span className="font-mono text-[#1C2127]">f&apos;(x) = {studentDerivativeExpr || '?'}</span>의 부호 변화와 좌측 모눈 캔버스 스케치를 연결해 설명을 작성하세요.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#1C2127]">
                증가 · 감소 구간 및 오목 · 볼록
              </label>
              <input
                type="text"
                value={intervalsSummary}
                onChange={(e) => onChangeIntervalsSummary(e.target.value)}
                placeholder="예: x < 1에서 f'(x) > 0이므로 증가, x > 1에서 감소"
                className="w-full px-3 py-2 text-sm bg-[#FAF9F5] border border-[#D6D2C4] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#1C2127]">
                극대 · 극소 및 변곡점 판단 근거
              </label>
              <input
                type="text"
                value={extremaAndInflection}
                onChange={(e) => onChangeExtremaAndInflection(e.target.value)}
                placeholder="예: x=1 좌우에서 f'(x) 부호가 + → -로 바뀌어 극대"
                className="w-full px-3 py-2 text-sm bg-[#FAF9F5] border border-[#D6D2C4] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#1C2127]">
                정의역 조건 및 점근선 (극한 거동)
              </label>
              <input
                type="text"
                value={asymptotesAndDomain}
                onChange={(e) => onChangeAsymptotesAndDomain(e.target.value)}
                placeholder="예: x → ∞일 때 지수함수 증가 속도로 인해 f(x) → 0"
                className="w-full px-3 py-2 text-sm bg-[#FAF9F5] border border-[#D6D2C4] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#1C2127]">
                단계별 전체 논리 서술
              </label>
              <textarea
                rows={4}
                value={reasoningSteps}
                onChange={(e) => onChangeReasoningSteps(e.target.value)}
                placeholder="1단계(도함수 부호) → 2단계(극값·변곡점) → 3단계(점근선과 그래프 개형 연결) 순으로 자신의 말을 정리해 보세요."
                className="w-full px-3 py-2 text-sm bg-[#FAF9F5] border border-[#D6D2C4] rounded-lg focus:outline-none focus:border-[#1D4ED8] leading-relaxed"
              />
            </div>

            {reasoningError && (
              <div className="p-3 rounded-lg border border-[#B91C1C]/30 bg-[#B91C1C]/5 text-xs text-[#B91C1C]">
                {reasoningError}
              </div>
            )}

            {submitNotice && (
              <div className="p-3 rounded-lg border border-[#047857]/30 bg-[#047857]/5 text-xs text-[#047857]">
                {submitNotice}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleAnalyzeReasoning}
                disabled={!reasoningSteps.trim() || reasoningLoading}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#FAF9F5] border border-[#1D4ED8] text-[#1D4ED8] text-xs font-medium rounded-lg hover:bg-[#1D4ED8]/5 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <Compass className="w-3.5 h-3.5" />
                {reasoningLoading ? 'AI가 점검 중...' : 'AI 논리 점검받기'}
              </button>

              <button
                type="button"
                onClick={onSubmitToBoard}
                disabled={
                  !studentDerivativeExpr.trim() || !reasoningSteps.trim() || isSubmitting
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#1D4ED8] text-white text-xs font-medium rounded-lg hover:bg-[#1E40AF] disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <Share2 className="w-3.5 h-3.5" />
                {isSubmitting
                  ? '제출 중...'
                  : user
                  ? '학급 공유 보드에 올리기'
                  : 'Google 로그인 후 공유하기'}
              </button>
            </div>
          </div>
        )}

        {activeStep === 'coach' && (
          <div className="space-y-4">
            {!aiAnalysis ? (
              <div className="p-6 text-center bg-[#FAF9F5] border border-[#E2DFD5] rounded-lg space-y-3">
                <p className="text-sm font-medium text-[#1C2127]">
                  아직 AI 논리 점검을 요청하지 않았습니다
                </p>
                <p className="text-xs text-[#57606A] leading-relaxed">
                  2단계에서 도함수와 그래프 성질을 연결한 설명을 작성한 뒤 &apos;AI 논리 점검받기&apos;를 누르면, 잘 연결된 부분과 스스로 점검해 볼 질문을 받을 수 있습니다.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveStep('explain')}
                  className="px-4 py-2 bg-[#1D4ED8] text-white text-xs font-medium rounded-lg hover:bg-[#1E40AF] transition-colors"
                >
                  설명 작성하러 가기
                </button>
              </div>
            ) : (
              <>
                <div className="space-y-3">
                  <div className="p-3.5 rounded-lg bg-[#047857]/5 border border-[#047857]/25 space-y-1.5">
                    <h4 className="text-xs font-semibold text-[#047857] flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      논리적으로 잘 연결된 부분
                    </h4>
                    <ul className="space-y-1 text-xs text-[#1C2127] leading-relaxed list-disc pl-4">
                      {aiAnalysis.wellConnected.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="p-3.5 rounded-lg bg-[#B45309]/5 border border-[#B45309]/25 space-y-1.5">
                    <h4 className="text-xs font-semibold text-[#B45309] flex items-center gap-1.5">
                      <Compass className="w-4 h-4" />
                      더 생각해 볼 지점
                    </h4>
                    <ul className="space-y-1 text-xs text-[#1C2127] leading-relaxed list-disc pl-4">
                      {aiAnalysis.thinkDeeper.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                    {aiAnalysis.misconceptionAlert && (
                      <p className="text-xs text-[#92400E] pt-1 font-medium">
                        점검 메모: {aiAnalysis.misconceptionAlert}
                      </p>
                    )}
                  </div>

                  <div className="p-3.5 rounded-lg bg-[#FAF9F5] border border-[#E2DFD5] space-y-2">
                    <h4 className="text-xs font-semibold text-[#1D4ED8]">
                      스스로 이유를 찾는 질문
                    </h4>
                    <ul className="space-y-1.5 text-xs text-[#1C2127] leading-relaxed">
                      {aiAnalysis.socraticQuestions.map((q, idx) => (
                        <li key={idx}>
                          <button
                            type="button"
                            onClick={() => setChatInput(`"${q}" 질문에 대해 제 생각은 `)}
                            className="text-left hover:text-[#1D4ED8] transition-colors"
                          >
                            Q{idx + 1}. {q}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Interactive Socratic Follow-up Chat */}
                <div className="pt-3 border-t border-[#E2DFD5] space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1C2127]">
                    <MessageSquare className="w-3.5 h-3.5 text-[#1D4ED8]" />
                    AI 코치와 생각 이어가기
                  </div>

                  {chatHistory.length > 0 && (
                    <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                      {chatHistory.map((turn, idx) => (
                        <div
                          key={idx}
                          className={`p-2.5 rounded-lg text-xs leading-relaxed ${
                            turn.role === 'user'
                              ? 'bg-[#1D4ED8]/10 text-[#1C2127] ml-6'
                              : 'bg-[#FAF9F5] border border-[#E2DFD5] text-[#1C2127] mr-6'
                          }`}
                        >
                          <span className="font-semibold block mb-0.5 text-[11px] text-[#57606A]">
                            {turn.role === 'user' ? '나' : 'AI 소크라테스 코치'}
                          </span>
                          {turn.text}
                        </div>
                      ))}
                    </div>
                  )}

                  <form onSubmit={handleSendChat} className="flex gap-2">
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="질문에 대한 내 생각을 적어 답해 보세요..."
                      className="flex-1 px-3 py-2 text-xs bg-[#FAF9F5] border border-[#D6D2C4] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                    />
                    <button
                      type="submit"
                      disabled={!chatInput.trim() || chatLoading}
                      className="px-3 py-2 bg-[#1D4ED8] text-white rounded-lg hover:bg-[#1E40AF] disabled:opacity-50 transition-colors"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </div>

                <div className="pt-2 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveStep('explain')}
                    className="text-xs font-medium text-[#57606A] hover:text-[#1C2127]"
                  >
                    ← 설명 다듬기
                  </button>
                  <button
                    type="button"
                    onClick={onSubmitToBoard}
                    disabled={
                      !studentDerivativeExpr.trim() || !reasoningSteps.trim() || isSubmitting
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#1D4ED8] text-white text-xs font-medium rounded-lg hover:bg-[#1E40AF] disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    {isSubmitting ? '제출 중...' : '학급 공유 보드에 반영하기'}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
