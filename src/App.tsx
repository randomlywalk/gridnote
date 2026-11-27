import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { ClassroomBoard } from './components/ClassroomBoard';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GraphPaperCanvas } from './components/GraphPaperCanvas';
import { NewProblemModal } from './components/NewProblemModal';
import { ReasoningDeck } from './components/ReasoningDeck';
import { PRESET_PROBLEMS } from './data/presetProblems';
import {
  auth,
  createCustomProblemInFirestore,
  saveSubmissionToFirestore,
  signInWithGoogle,
  signOutUser,
  subscribeClassroomProblems,
  subscribeSubmissions,
} from './lib/firebase';
import type {
  CalculusProblem,
  GraphMarker,
  ReasoningAnalysisResponse,
  ShadedInterval,
  SketchStroke,
  StudentSubmission,
} from './types/calculus';

type ActiveView = 'studio' | 'board';

function AppShell() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [activeView, setActiveView] = useState<ActiveView>('studio');
  const [newProblemOpen, setNewProblemOpen] = useState(false);

  const [cloudProblems, setCloudProblems] = useState<CalculusProblem[]>([]);
  const [selectedProblemId, setSelectedProblemId] = useState<string>(PRESET_PROBLEMS[0].id);
  const [submissions, setSubmissions] = useState<StudentSubmission[]>([]);

  // Student Workspace State for the active problem
  const [studentDerivativeExpr, setStudentDerivativeExpr] = useState('');
  const [studentSecondDerivativeExpr, setStudentSecondDerivativeExpr] = useState('');
  const [differentiationMethod, setDifferentiationMethod] = useState('');
  const [derivativeVerified, setDerivativeVerified] = useState(false);

  const [intervalsSummary, setIntervalsSummary] = useState('');
  const [extremaAndInflection, setExtremaAndInflection] = useState('');
  const [asymptotesAndDomain, setAsymptotesAndDomain] = useState('');
  const [reasoningSteps, setReasoningSteps] = useState('');

  const [strokes, setStrokes] = useState<SketchStroke[]>([]);
  const [markers, setMarkers] = useState<GraphMarker[]>([]);
  const [shadedIntervals, setShadedIntervals] = useState<ShadedInterval[]>([]);
  const [showActualCurve, setShowActualCurve] = useState(false);

  const [aiAnalysis, setAiAnalysis] = useState<ReasoningAnalysisResponse | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitNotice, setSubmitNotice] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!authReady || !user) {
      setCloudProblems([]);
      return;
    }
    const unsub = subscribeClassroomProblems(setCloudProblems);
    return () => unsub();
  }, [authReady, user]);

  const allProblems = useMemo(() => {
    const map = new Map<string, CalculusProblem>();
    PRESET_PROBLEMS.forEach((p) => map.set(p.id, p));
    cloudProblems.forEach((p) => map.set(p.id, p));
    return Array.from(map.values());
  }, [cloudProblems]);

  const activeProblem = useMemo(
    () => allProblems.find((p) => p.id === selectedProblemId) || PRESET_PROBLEMS[0],
    [allProblems, selectedProblemId]
  );

  useEffect(() => {
    if (!authReady || !user) {
      setSubmissions([]);
      return;
    }
    const unsub = subscribeSubmissions(activeProblem.id, setSubmissions);
    return () => unsub();
  }, [authReady, user, activeProblem.id]);

  // Reset local workspace draft cleanly when switching problems
  const handleSelectProblem = (problemId: string) => {
    setSelectedProblemId(problemId);
    setStudentDerivativeExpr('');
    setStudentSecondDerivativeExpr('');
    setDifferentiationMethod('');
    setDerivativeVerified(false);
    setIntervalsSummary('');
    setExtremaAndInflection('');
    setAsymptotesAndDomain('');
    setReasoningSteps('');
    setStrokes([]);
    setMarkers([]);
    setShadedIntervals([]);
    setShowActualCurve(false);
    setAiAnalysis(null);
    setSubmitNotice(null);
  };

  // If user already submitted on this problem and hasn't edited yet, allow easy loading or keep synced
  useEffect(() => {
    if (!user) return;
    const mine = submissions.find((s) => s.authorUid === user.uid);
    if (mine && !studentDerivativeExpr && !reasoningSteps && strokes.length === 0) {
      setStudentDerivativeExpr(mine.studentDerivativeExpr);
      setStudentSecondDerivativeExpr(mine.studentSecondDerivativeExpr || '');
      setDifferentiationMethod(mine.differentiationMethod);
      setDerivativeVerified(mine.derivativeVerified);
      setIntervalsSummary(mine.intervalsSummary || '');
      setExtremaAndInflection(mine.extremaAndInflection || '');
      setAsymptotesAndDomain(mine.asymptotesAndDomain || '');
      setReasoningSteps(mine.reasoningSteps);
      setStrokes(mine.strokes);
      setMarkers(mine.markers);
      setShadedIntervals(mine.shadedIntervals);
    }
  }, [user, submissions]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : '로그인을 완료하지 못했습니다.');
    }
  };

  const handleSubmitToBoard = async () => {
    if (!user) {
      await handleSignIn();
      return;
    }
    setIsSubmitting(true);
    setSubmitNotice(null);
    try {
      await saveSubmissionToFirestore(
        activeProblem,
        {
          studentDerivativeExpr,
          studentSecondDerivativeExpr,
          differentiationMethod,
          derivativeVerified,
          intervalsSummary,
          extremaAndInflection,
          asymptotesAndDomain,
          reasoningSteps,
          strokes,
          markers,
          shadedIntervals,
          aiStrengths: aiAnalysis?.wellConnected.join(' / '),
          aiNextPrompt: aiAnalysis?.socraticQuestions[0],
        },
        user
      );
      setSubmitNotice('학급 공유 보드에 저장되었습니다. 상단의 "학급 공유 보드"에서 친구들과 비교해 보세요.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateProblem = async (
    draft: Omit<
      CalculusProblem,
      'id' | 'authorUid' | 'authorName' | 'isPreset' | 'visibility' | 'createdAtMs'
    >
  ) => {
    if (!user) return;
    const newId = await createCustomProblemInFirestore(draft, user);
    handleSelectProblem(newId);
    setActiveView('studio');
  };

  return (
    <div className="min-h-screen bg-[#FAF9F5] text-[#1C2127] flex flex-col">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="bg-white border-b border-[#E2DFD5] px-6 py-3.5">
        <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveView('studio');
            }}
            className="text-lg font-bold tracking-tight text-[#1C2127] whitespace-nowrap shrink-0"
          >
            GridNote
          </a>

          <nav className="flex items-center gap-6 text-sm font-medium text-[#57606A]">
            <button
              type="button"
              onClick={() => setActiveView('studio')}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                activeView === 'studio'
                  ? 'text-[#1D4ED8] underline underline-offset-8 decoration-2'
                  : 'hover:text-[#1C2127]'
              }`}
            >
              탐구 스튜디오
            </button>
            <button
              type="button"
              onClick={() => setActiveView('board')}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                activeView === 'board'
                  ? 'text-[#1D4ED8] underline underline-offset-8 decoration-2'
                  : 'hover:text-[#1C2127]'
              }`}
            >
              학급 공유 보드
            </button>
            <button
              type="button"
              onClick={() => setNewProblemOpen(true)}
              className="hover:text-[#1C2127] transition-colors whitespace-nowrap shrink-0"
            >
              새 과제 출제
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {user ? (
              <div className="flex items-center gap-3">
                <span className="hidden sm:inline text-xs font-medium text-[#57606A] truncate max-w-[140px]">
                  {user.displayName || '참여 학생'}
                </span>
                <button
                  type="button"
                  onClick={signOutUser}
                  className="px-4 py-2 text-xs font-medium text-[#1C2127] bg-[#F3F1EA] hover:bg-[#E7E3D7] rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  로그아웃
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Google 로그인
              </button>
            )}
          </div>
        </div>
      </header>

      {authError && (
        <div className="max-w-[1440px] w-full mx-auto px-6 pt-3">
          <div className="p-3 bg-[#B91C1C]/5 border border-[#B91C1C]/30 rounded-lg text-xs text-[#B91C1C]">
            {authError}
          </div>
        </div>
      )}

      {/* Problem Selector & Context Strip */}
      <section className="max-w-[1440px] w-full mx-auto px-6 pt-6 pb-4 space-y-4">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {allProblems.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => handleSelectProblem(p.id)}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                p.id === activeProblem.id
                  ? 'bg-[#1C2127] text-white border-[#1C2127]'
                  : 'bg-white text-[#57606A] border-[#E2DFD5] hover:border-[#94A3B8] hover:text-[#1C2127]'
              }`}
            >
              {p.displayFormula}
            </button>
          ))}
        </div>

        <div className="bg-white border border-[#E2DFD5] rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-3xl">
            <div className="flex items-center gap-2 text-xs text-[#57606A] flex-wrap">
              <span>미적분 II</span>
              <span aria-hidden="true">·</span>
              <span>{activeProblem.topicTag}</span>
              <span aria-hidden="true">·</span>
              <span>정의역: {activeProblem.domainNote}</span>
            </div>
            <h1 className="text-xl font-semibold text-[#1C2127]">{activeProblem.title}</h1>
            <p className="text-sm text-[#57606A] leading-relaxed">{activeProblem.promptQuestion}</p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveView(activeView === 'studio' ? 'board' : 'studio')}
              className="px-4 py-2 text-xs font-medium bg-[#FAF9F5] border border-[#D6D2C4] hover:border-[#1D4ED8] text-[#1C2127] rounded-lg transition-colors whitespace-nowrap"
            >
              {activeView === 'studio'
                ? `학급 공유 보드 보기 (${submissions.length})`
                : '탐구 스튜디오로 돌아가기'}
            </button>
          </div>
        </div>
      </section>

      {/* Main Content Stage */}
      <main className="max-w-[1440px] w-full mx-auto px-6 pb-12 flex-1">
        {activeView === 'studio' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7">
              <GraphPaperCanvas
                expression={activeProblem.expression}
                studentDerivativeExpr={studentDerivativeExpr}
                initialBounds={{
                  xMin: activeProblem.xMin,
                  xMax: activeProblem.xMax,
                  yMin: activeProblem.yMin,
                  yMax: activeProblem.yMax,
                }}
                strokes={strokes}
                markers={markers}
                shadedIntervals={shadedIntervals}
                onChangeStrokes={setStrokes}
                onChangeMarkers={setMarkers}
                onChangeIntervals={setShadedIntervals}
                showActualCurve={showActualCurve}
                onToggleActualCurve={() => setShowActualCurve((v) => !v)}
              />
            </div>

            <div className="lg:col-span-5">
              <ReasoningDeck
                problem={activeProblem}
                user={user}
                studentDerivativeExpr={studentDerivativeExpr}
                onChangeStudentDerivativeExpr={setStudentDerivativeExpr}
                studentSecondDerivativeExpr={studentSecondDerivativeExpr}
                onChangeStudentSecondDerivativeExpr={setStudentSecondDerivativeExpr}
                differentiationMethod={differentiationMethod}
                onChangeDifferentiationMethod={setDifferentiationMethod}
                derivativeVerified={derivativeVerified}
                onChangeDerivativeVerified={setDerivativeVerified}
                intervalsSummary={intervalsSummary}
                onChangeIntervalsSummary={setIntervalsSummary}
                extremaAndInflection={extremaAndInflection}
                onChangeExtremaAndInflection={setExtremaAndInflection}
                asymptotesAndDomain={asymptotesAndDomain}
                onChangeAsymptotesAndDomain={setAsymptotesAndDomain}
                reasoningSteps={reasoningSteps}
                onChangeReasoningSteps={setReasoningSteps}
                strokes={strokes}
                markers={markers}
                shadedIntervals={shadedIntervals}
                aiAnalysis={aiAnalysis}
                onChangeAiAnalysis={setAiAnalysis}
                onSubmitToBoard={handleSubmitToBoard}
                isSubmitting={isSubmitting}
                submitNotice={submitNotice}
              />
            </div>
          </div>
        ) : (
          <ClassroomBoard
            problem={activeProblem}
            user={user}
            submissions={submissions}
            onSignIn={handleSignIn}
            onGoToStudio={() => setActiveView('studio')}
          />
        )}
      </main>

      <NewProblemModal
        open={newProblemOpen}
        onClose={() => setNewProblemOpen(false)}
        onCreate={handleCreateProblem}
        isSignedIn={Boolean(user)}
        onRequireSignIn={handleSignIn}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
