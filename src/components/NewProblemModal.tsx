import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { compileExpression, formatMathDisplay } from '../lib/calculusEngine';
import type { CalculusProblem } from '../types/calculus';

interface NewProblemModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (
    draft: Omit<
      CalculusProblem,
      'id' | 'authorUid' | 'authorName' | 'isPreset' | 'visibility' | 'createdAtMs'
    >
  ) => Promise<void>;
  isSignedIn: boolean;
  onRequireSignIn: () => Promise<void>;
}

export const NewProblemModal: React.FC<NewProblemModalProps> = ({
  open,
  onClose,
  onCreate,
  isSignedIn,
  onRequireSignIn,
}) => {
  const [title, setTitle] = useState('');
  const [expression, setExpression] = useState('x^2 * e^(-x)');
  const [topicTag, setTopicTag] = useState('곱의 미분 · 극값 · 변곡점');
  const [domainNote, setDomainNote] = useState('실수 전체 (x ∈ ℝ)');
  const [promptQuestion, setPromptQuestion] = useState(
    "직접 f'(x)와 f''(x)를 구해 극값·변곡점 및 점근선 거동을 설명해 보세요."
  );
  const [xMin, setXMin] = useState(-2);
  const [xMax, setXMax] = useState(5);
  const [yMin, setYMin] = useState(-1);
  const [yMax, setYMax] = useState(2);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const exprValidation = useMemo(() => compileExpression(expression), [expression]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSignedIn) {
      await onRequireSignIn();
      return;
    }
    if (!exprValidation.fn) {
      setError(exprValidation.error || '올바른 함수식을 입력해 주세요.');
      return;
    }
    if (xMin >= xMax || yMin >= yMax) {
      setError('좌표 범위의 최솟값은 최댓값보다 작아야 합니다.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onCreate({
        title: title.trim() || `탐구 함수: f(x) = ${formatMathDisplay(expression)}`,
        expression: expression.trim(),
        displayFormula: `f(x) = ${formatMathDisplay(expression)}`,
        topicTag: topicTag.trim() || '미적분 II 그래프 탐구',
        domainNote: domainNote.trim() || '정의역 확인 필요',
        promptQuestion: promptQuestion.trim(),
        xMin,
        xMax,
        yMin,
        yMax,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '과제를 저장하지 못했습니다.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
      <div className="bg-white border border-[#E2DFD5] rounded-xl max-w-lg w-full p-6 space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-[#1C2127]">새 미적분 II 탐구 과제 출제</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#57606A] hover:text-[#1C2127] rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#1C2127]">과제 제목</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="예: 지수함수가 포함된 그래프의 극값과 점근선"
              className="w-full px-3 py-2 text-sm bg-[#FAF9F5] border border-[#D6D2C4] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#1C2127]">
              함수식 f(x) (sin, cos, tan, e^(), ln(), sqrt() 지원)
            </label>
            <input
              type="text"
              value={expression}
              onChange={(e) => setExpression(e.target.value)}
              placeholder="예: x^2 * e^(-x) 또는 (x - 1) / (x^2 + 1)"
              className="w-full px-3 py-2 text-sm font-mono bg-[#FAF9F5] border border-[#D6D2C4] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
            />
            {exprValidation.error ? (
              <p className="text-xs text-[#B91C1C]">{exprValidation.error}</p>
            ) : (
              <p className="text-xs text-[#047857] font-mono">
                미리보기: f(x) = {formatMathDisplay(expression)}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#1C2127]">핵심 미적분 개념</label>
              <input
                type="text"
                value={topicTag}
                onChange={(e) => setTopicTag(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#FAF9F5] border border-[#D6D2C4] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#1C2127]">정의역 조건</label>
              <input
                type="text"
                value={domainNote}
                onChange={(e) => setDomainNote(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#FAF9F5] border border-[#D6D2C4] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2">
            <div>
              <label className="block text-[11px] text-[#57606A] mb-1">x 최솟값</label>
              <input
                type="number"
                step="0.5"
                value={xMin}
                onChange={(e) => setXMin(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#FAF9F5] border border-[#D6D2C4] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#57606A] mb-1">x 최댓값</label>
              <input
                type="number"
                step="0.5"
                value={xMax}
                onChange={(e) => setXMax(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#FAF9F5] border border-[#D6D2C4] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#57606A] mb-1">y 최솟값</label>
              <input
                type="number"
                step="0.5"
                value={yMin}
                onChange={(e) => setYMin(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#FAF9F5] border border-[#D6D2C4] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#57606A] mb-1">y 최댓값</label>
              <input
                type="number"
                step="0.5"
                value={yMax}
                onChange={(e) => setYMax(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#FAF9F5] border border-[#D6D2C4] rounded-lg"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#1C2127]">학생에게 제시할 탐구 질문</label>
            <textarea
              rows={2}
              value={promptQuestion}
              onChange={(e) => setPromptQuestion(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#FAF9F5] border border-[#D6D2C4] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>

          {error && <p className="text-xs text-[#B91C1C]">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-[#57606A] hover:text-[#1C2127]"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 bg-[#1D4ED8] text-white text-xs font-medium rounded-lg hover:bg-[#1E40AF] disabled:opacity-50 transition-colors"
            >
              {isSignedIn ? (saving ? '저장 중...' : '학급 보드에 과제 출제') : 'Google 로그인 후 출제'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
