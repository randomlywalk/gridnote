import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  GitCompare,
  HelpCircle,
  MessageCircle,
  Send,
  ThumbsUp,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  addPeerCommentToFirestore,
  checkUserEndorsed,
  subscribeComments,
  toggleEndorsementInFirestore,
} from '../lib/firebase';
import { MiniSketchPreview } from './GraphPaperCanvas';
import type {
  CalculusProblem,
  PeerComment,
  PeerComparisonResponse,
  StudentSubmission,
} from '../types/calculus';

interface ClassroomBoardProps {
  problem: CalculusProblem;
  user: User | null;
  submissions: StudentSubmission[];
  onSignIn: () => Promise<void>;
  onGoToStudio: () => void;
}

interface SubmissionCardProps {
  problem: CalculusProblem;
  submission: StudentSubmission;
  user: User;
  selectedForCompare: boolean;
  onToggleCompare: (id: string) => void;
}

const SubmissionCard: React.FC<SubmissionCardProps> = ({
  problem,
  submission,
  user,
  selectedForCompare,
  onToggleCompare,
}) => {
  const [showRefCurve, setShowRefCurve] = useState(false);
  const [endorsed, setEndorsed] = useState(false);
  const [endorsing, setEndorsing] = useState(false);

  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<PeerComment[]>([]);
  const [commentKind, setCommentKind] = useState<'agree' | 'question'>('agree');
  const [commentText, setCommentText] = useState('');
  const [sendingComment, setSendingComment] = useState(false);

  useEffect(() => {
    let active = true;
    checkUserEndorsed(problem.id, submission.id, user.uid)
      .then((val) => {
        if (active) setEndorsed(val);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [problem.id, submission.id, user.uid]);

  useEffect(() => {
    if (!commentsOpen) return;
    const unsub = subscribeComments(problem.id, submission.id, setComments);
    return () => unsub();
  }, [commentsOpen, problem.id, submission.id]);

  const handleToggleEndorse = async () => {
    if (endorsing) return;
    setEndorsing(true);
    try {
      const next = await toggleEndorsementInFirestore(
        problem.id,
        submission.id,
        submission.endorsementCount,
        user
      );
      setEndorsed(next);
    } finally {
      setEndorsing(false);
    }
  };

  const handleSendComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim() || sendingComment) return;
    setSendingComment(true);
    try {
      await addPeerCommentToFirestore(
        problem.id,
        submission.id,
        commentKind,
        commentText.trim(),
        user
      );
      setCommentText('');
    } finally {
      setSendingComment(false);
    }
  };

  const timeLabel = submission.updatedAtMs
    ? new Date(submission.updatedAtMs).toLocaleTimeString('ko-KR', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '방금 전';

  return (
    <article className="bg-white border border-[#E2DFD5] rounded-xl p-5 flex flex-col gap-4">
      {/* Unboxed Metadata Header */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-[#1C2127]">{submission.authorName}</h3>
          <div className="flex items-center gap-2 text-xs text-[#57606A] mt-0.5 flex-wrap">
            <span className="tabular-nums">{timeLabel} 업데이트</span>
            <span aria-hidden="true">·</span>
            <span
              className={
                submission.derivativeVerified ? 'text-[#047857] font-medium' : 'text-[#B45309]'
              }
            >
              {submission.derivativeVerified ? "도함수 f'(x) 동치 확인" : "도함수 f'(x) 작성"}
            </span>
          </div>
        </div>

        <label className="inline-flex items-center gap-1.5 text-xs text-[#57606A] cursor-pointer whitespace-nowrap shrink-0">
          <input
            type="checkbox"
            checked={selectedForCompare}
            onChange={() => onToggleCompare(submission.id)}
            className="accent-[#1D4ED8] rounded"
          />
          비교 선택
        </label>
      </div>

      {/* Derived Formula & Method */}
      <div className="bg-[#FAF9F5] border border-[#E2DFD5] rounded-lg p-3 space-y-1 text-xs">
        <div className="font-mono text-[#1C2127] break-all">
          <span className="text-[#57606A]">f&apos;(x) = </span>
          <span className="font-semibold">{submission.studentDerivativeExpr}</span>
          {submission.studentSecondDerivativeExpr && (
            <span className="ml-3 text-[#57606A]">
              | f&apos;&apos;(x) = {submission.studentSecondDerivativeExpr}
            </span>
          )}
        </div>
        <p className="text-[#57606A]">미분법: {submission.differentiationMethod}</p>
      </div>

      {/* Student Graph Sketch Preview */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs text-[#57606A]">
          <span>직접 그린 개형 · 마커({submission.markers.length})</span>
          <button
            type="button"
            onClick={() => setShowRefCurve((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap"
          >
            <Eye className="w-3.5 h-3.5" />
            {showRefCurve ? '실제 f(x) 숨기기' : '실제 f(x) 겹쳐 보기'}
          </button>
        </div>
        <MiniSketchPreview
          expression={problem.expression}
          bounds={{
            xMin: problem.xMin,
            xMax: problem.xMax,
            yMin: problem.yMin,
            yMax: problem.yMax,
          }}
          strokes={submission.strokes}
          markers={submission.markers}
          shadedIntervals={submission.shadedIntervals}
          showReferenceCurve={showRefCurve}
        />
      </div>

      {/* Structured Reasoning */}
      <div className="space-y-2 text-xs leading-relaxed text-[#1C2127]">
        {submission.intervalsSummary && (
          <p>
            <span className="font-semibold text-[#57606A]">증가·감소/볼록: </span>
            {submission.intervalsSummary}
          </p>
        )}
        {submission.extremaAndInflection && (
          <p>
            <span className="font-semibold text-[#57606A]">극값·변곡점: </span>
            {submission.extremaAndInflection}
          </p>
        )}
        {submission.asymptotesAndDomain && (
          <p>
            <span className="font-semibold text-[#57606A]">정의역·점근선: </span>
            {submission.asymptotesAndDomain}
          </p>
        )}
        <p className="pt-1 text-sm text-[#1C2127] whitespace-pre-line">
          {submission.reasoningSteps}
        </p>
      </div>

      {/* Peer Interaction Actions */}
      <div className="pt-3 border-t border-[#E2DFD5] flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleToggleEndorse}
          disabled={endorsing}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
            endorsed
              ? 'bg-[#047857]/10 border-[#047857]/40 text-[#047857]'
              : 'bg-white border-[#E2DFD5] text-[#57606A] hover:text-[#1C2127]'
          }`}
        >
          <ThumbsUp className="w-3.5 h-3.5" />
          <span className="tabular-nums">공감 {submission.endorsementCount}</span>
        </button>

        <button
          type="button"
          onClick={() => setCommentsOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2DFD5] text-[#57606A] hover:text-[#1C2127] transition-colors whitespace-nowrap"
        >
          <MessageCircle className="w-3.5 h-3.5" />
          {commentsOpen ? '댓글 접기' : '동의 · 질문 남기기'}
        </button>
      </div>

      {/* Real-time Peer Comments Drawer */}
      {commentsOpen && (
        <div className="pt-3 border-t border-[#E2DFD5] space-y-3">
          {comments.length === 0 ? (
            <p className="text-xs text-[#57606A]">
              아직 질문이나 동의 댓글이 없습니다. 친구의 논리에 질문을 남겨 보세요.
            </p>
          ) : (
            <ul className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {comments.map((c) => (
                <li
                  key={c.id}
                  className="bg-[#FAF9F5] border border-[#E2DFD5] rounded-lg p-2.5 text-xs space-y-1"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[#1C2127]">{c.authorName}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        c.kind === 'agree'
                          ? 'text-[#047857] font-medium'
                          : 'text-[#B45309] font-medium'
                      }
                    >
                      {c.kind === 'agree' ? '동의·보충' : '질문'}
                    </span>
                  </div>
                  <p className="text-[#1C2127] leading-relaxed">{c.body}</p>
                </li>
              ))}
            </ul>
          )}

          <form onSubmit={handleSendComment} className="space-y-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCommentKind('agree')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md border transition-colors ${
                  commentKind === 'agree'
                    ? 'bg-[#047857]/10 border-[#047857]/40 text-[#047857] font-medium'
                    : 'border-[#E2DFD5] text-[#57606A]'
                }`}
              >
                <CheckCircle2 className="w-3 h-3" />
                동의·보충
              </button>
              <button
                type="button"
                onClick={() => setCommentKind('question')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md border transition-colors ${
                  commentKind === 'question'
                    ? 'bg-[#B45309]/10 border-[#B45309]/40 text-[#B45309] font-medium'
                    : 'border-[#E2DFD5] text-[#57606A]'
                }`}
              >
                <HelpCircle className="w-3 h-3" />
                질문하기
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder={
                  commentKind === 'agree'
                    ? '어떤 근거가 특히 설득력 있었나요?'
                    : '궁금하거나 다시 확인해 보고 싶은 지점을 적어 주세요...'
                }
                className="flex-1 px-3 py-1.5 text-xs bg-[#FAF9F5] border border-[#D6D2C4] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
              <button
                type="submit"
                disabled={!commentText.trim() || sendingComment}
                className="px-3 py-1.5 bg-[#1D4ED8] text-white rounded-lg hover:bg-[#1E40AF] disabled:opacity-50 transition-colors"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        </div>
      )}
    </article>
  );
};

export const ClassroomBoard: React.FC<ClassroomBoardProps> = ({
  problem,
  user,
  submissions,
  onSignIn,
  onGoToStudio,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [comparison, setComparison] = useState<PeerComparisonResponse | null>(null);
  const [comparing, setComparing] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);

  if (!user) {
    return (
      <section className="bg-white border border-[#E2DFD5] rounded-xl p-10 text-center max-w-2xl mx-auto my-8 space-y-4">
        <h2 className="text-xl font-semibold text-[#1C2127]">
          실시간 학급 공유 보드 참여하기
        </h2>
        <p className="text-sm text-[#57606A] leading-relaxed">
          Google 계정으로 로그인하면 다른 기기에 접속한 친구들이 직접 구한 도함수, 그래프 스케치, 단계별 근거를 실시간으로 보고 공감·질문을 나눌 수 있습니다.
        </p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={onSignIn}
            className="px-5 py-2.5 bg-[#1D4ED8] text-white text-sm font-medium rounded-lg hover:bg-[#1E40AF] transition-colors"
          >
            Google 로그인으로 입장하기
          </button>
          <button
            type="button"
            onClick={onGoToStudio}
            className="px-5 py-2.5 bg-[#F3F1EA] text-[#1C2127] text-sm font-medium rounded-lg hover:bg-[#E7E3D7] transition-colors"
          >
            탐구 스튜디오로 돌아가기
          </button>
        </div>
      </section>
    );
  }

  const handleToggleCompare = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleComparePeers = async () => {
    const targets =
      selectedIds.length >= 2
        ? submissions.filter((s) => selectedIds.includes(s.id))
        : submissions;

    if (targets.length < 2) return;

    setComparing(true);
    setCompareError(null);
    try {
      const res = await fetch('/api/ai/compare-peers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          problemTitle: problem.title,
          functionDisplay: problem.displayFormula,
          promptQuestion: problem.promptQuestion,
          submissions: targets.map((s) => ({
            authorName: s.authorName,
            studentDerivativeExpr: s.studentDerivativeExpr,
            differentiationMethod: s.differentiationMethod,
            derivativeVerified: s.derivativeVerified,
            intervalsSummary: s.intervalsSummary,
            extremaAndInflection: s.extremaAndInflection,
            asymptotesAndDomain: s.asymptotesAndDomain,
            reasoningSteps: s.reasoningSteps,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '학급 풀이 비교 요약에 실패했습니다.');
      }
      setComparison(data as PeerComparisonResponse);
    } catch (err) {
      setCompareError(err instanceof Error ? err.message : '비교 중 오류가 발생했습니다.');
    } finally {
      setComparing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* AI Peer Comparison Header Panel */}
      <section className="bg-white border border-[#E2DFD5] rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-[#1C2127]">
              학급 풀이 비교 및 생각 차이 정리
            </h2>
            <p className="text-xs text-[#57606A] mt-1">
              현재 과제에 <span className="font-mono tabular-nums font-semibold text-[#1C2127]">{submissions.length}명</span>의 풀이가 실시간으로 공유되었습니다. 2명 이상의 풀이를 선택하거나 전체 풀이를 AI로 비교해 토론해 보세요.
            </p>
          </div>

          <button
            type="button"
            onClick={handleComparePeers}
            disabled={submissions.length < 2 || comparing}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#1D4ED8] text-white text-xs font-medium rounded-lg hover:bg-[#1E40AF] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <GitCompare className="w-4 h-4" />
            {comparing
              ? '생각 차이 정리 중...'
              : selectedIds.length >= 2
              ? `선택한 ${selectedIds.length}명 풀이 비교하기`
              : '전체 학급 풀이 차이 정리하기'}
          </button>
        </div>

        {compareError && (
          <div className="p-3 rounded-lg bg-[#B91C1C]/5 border border-[#B91C1C]/30 text-xs text-[#B91C1C]">
            {compareError}
          </div>
        )}

        {comparison && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-2 border-t border-[#E2DFD5]">
            <div className="bg-[#FAF9F5] border border-[#E2DFD5] rounded-lg p-4 space-y-2">
              <h3 className="text-xs font-semibold text-[#047857]">
                공통으로 포착한 핵심 근거
              </h3>
              <ul className="space-y-1.5 text-xs text-[#1C2127] leading-relaxed list-disc pl-4">
                {comparison.sharedInsights.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>

            <div className="bg-[#FAF9F5] border border-[#E2DFD5] rounded-lg p-4 space-y-2">
              <h3 className="text-xs font-semibold text-[#B45309]">
                접근 방식 및 해석의 차이
              </h3>
              <ul className="space-y-2 text-xs text-[#1C2127] leading-relaxed">
                {comparison.keyDifferences.map((diff, idx) => (
                  <li key={idx}>
                    <span className="font-semibold block text-[#1C2127]">{diff.aspect}</span>
                    <span className="text-[#57606A]">{diff.comparison}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="bg-[#FAF9F5] border border-[#E2DFD5] rounded-lg p-4 space-y-2">
              <h3 className="text-xs font-semibold text-[#1D4ED8]">
                함께 이야기 나눌 학급 토론 질문
              </h3>
              <ul className="space-y-1.5 text-xs text-[#1C2127] leading-relaxed list-decimal pl-4">
                {comparison.discussionPrompts.map((q, idx) => (
                  <li key={idx}>{q}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </section>

      {/* Submissions Grid */}
      {submissions.length === 0 ? (
        <div className="bg-white border border-[#E2DFD5] rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-medium text-[#1C2127]">
            아직 이 과제에 공유된 풀이가 없습니다
          </p>
          <p className="text-xs text-[#57606A]">
            탐구 스튜디오에서 직접 도함수를 구하고 개형을 스케치한 뒤 첫 번째 풀이를 올려 보세요.
          </p>
          <button
            type="button"
            onClick={onGoToStudio}
            className="px-4 py-2 bg-[#1D4ED8] text-white text-xs font-medium rounded-lg hover:bg-[#1E40AF] transition-colors"
          >
            탐구 스튜디오로 이동
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {submissions.map((sub) => (
            <SubmissionCard
              key={sub.id}
              problem={problem}
              submission={sub}
              user={user}
              selectedForCompare={selectedIds.includes(sub.id)}
              onToggleCompare={handleToggleCompare}
            />
          ))}
        </div>
      )}
    </div>
  );
};
