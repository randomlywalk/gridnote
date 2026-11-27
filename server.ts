import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '1mb' }));

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
    return {
      status: 403,
      message: 'Gemini API 키 설정을 확인해 주세요 (Settings > Secrets).',
    };
  }
  if (msg.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: '요청 한도가 일시적으로 초과되었습니다. 잠시 후 다시 시도해 주세요.',
    };
  }
  return {
    status: 500,
    message: `AI 응답 생성 중 오류가 발생했습니다: ${msg}`,
  };
}

// 1. Derivative step-by-step Socratic hint (never spoils the answer when incorrect)
app.post('/api/ai/derivative-hint', async (req, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'GEMINI_API_KEY가 설정되지 않았습니다. Settings > Secrets 패널에서 키를 확인해 주세요.',
    });
    return;
  }

  try {
    const {
      functionFormula,
      functionDisplay,
      topicTag,
      domainNote,
      studentDerivative,
      differentiationMethod,
      isMatched,
      checkDetails,
      order = 1,
    } = req.body ?? {};

    const targetLabel = order === 2 ? "이계도함수 f''(x)" : "도함수 f'(x)";

    const systemInstruction = `당신은 대한민국 고등학교 '미적분 II' 수업의 소크라테스식 수학 코치입니다.
학생이 주어진 함수의 ${targetLabel}를 직접 구하는 단계에 있습니다.
절대 원칙:
1. 학생이 틀렸을 때 완성된 정답 도함수 수식을 절대 직접 알려주지 마세요.
2. 학생이 쓴 식과 적용한 미분법을 보고, 어느 규칙(곱의 미분 둘째 항, 몫의 미분 분자 부호와 분모 제곱, 합성함수 속미분, 지수/로그/삼각함수 미분)에서 차이가 생겼는지 짚어 주세요.
3. 스스로 오류를 찾아 고칠 수 있도록 구체적인 반문 질문 1개를 제시하세요.
4. 이미 동치로 판정되었다면(isMatched === true), 계산을 잘 마친 점을 인정하고 이제 ${order === 1 ? "이 도함수의 부호 변화와 0이 되는 지점을 그래프 개형(증가·감소, 극값)과 어떻게 연결할지" : "이계도함수의 부호를 통해 아래로 볼록·위로 볼록과 변곡점을 어떻게 찾을지"} 질문을 던지세요.
5. 모든 응답은 간결하고 친절한 한국어 교사 어조로 작성하세요.`;

    const prompt = `문제 함수: ${functionDisplay || functionFormula} (식: ${functionFormula})
핵심 개념: ${topicTag}
정의역 참고: ${domainNote}
학생이 입력한 ${targetLabel}: ${studentDerivative || '(비어 있음)'}
학생이 설명한 미분법: ${differentiationMethod || '(작성 전)'}
수식 동치 판정 결과: ${isMatched ? '동치(일치)' : '불일치'} — ${checkDetails || ''}`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            feedbackSummary: {
              type: Type.STRING,
              description: '학생의 도함수 계산 시도에 대한 1~2문장 피드백.',
            },
            ruleCheck: {
              type: Type.STRING,
              description: '적용한 미분법(곱/몫/합성함수 미분 등)에서 점검할 포인트.',
            },
            guidingQuestion: {
              type: Type.STRING,
              description: '정답을 직접 말하지 않고 학생 스스로 고치거나 다음 단계로 나아가게 하는 질문.',
            },
            encourageNextStep: {
              type: Type.BOOLEAN,
              description: '도함수가 맞아서 그래프 개형/성질 연결 단계로 넘어가도 되는지 여부.',
            },
          },
          required: ['feedbackSummary', 'ruleCheck', 'guidingQuestion', 'encourageNextStep'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json(parsed);
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// 2. Analyze full student reasoning + canvas markers/intervals
app.post('/api/ai/analyze-reasoning', async (req, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'GEMINI_API_KEY가 설정되지 않았습니다. Settings > Secrets 패널에서 키를 확인해 주세요.',
    });
    return;
  }

  try {
    const {
      problemTitle,
      functionFormula,
      domainNote,
      studentDerivative,
      studentSecondDerivative,
      differentiationMethod,
      derivativeVerified,
      intervalsSummary,
      extremaAndInflection,
      asymptotesAndDomain,
      reasoningSteps,
      markers,
      shadedIntervals,
    } = req.body ?? {};

    const systemInstruction = `당신은 고등학교 '미적분 II' 그래프 해석 활동을 돕는 수학 교육 멘토입니다.
학생이 도함수를 구한 뒤 그래프 개형(증가·감소, 극대·극소, 변곡점·볼록성, 정의역·점근선)을 설명했습니다.
반드시 지켜야 할 원칙:
1. 정답(정확한 극값 좌표, 변곡점 좌표, 최종 개형)을 직접 제시하지 마세요.
2. 학생의 설명과 모눈 캔버스 표시에서 '논리적으로 잘 연결된 부분'을 구체적으로 짚어 주세요.
3. 오개념이나 빠진 논리 고리(예: f'(a)=0이지만 부호 변화가 없는 경우, ln(x)에서 정의역 x>0 누락, x→±∞ 점근선 거동 생략, f''(x)=0만으로 변곡점 단정)가 있다면 '더 생각해 볼 부분'으로 제시하세요.
4. 학생이 스스로 이유를 찾도록 돕는 소크라테스식 유도 질문 2개를 제안하세요.
5. 한국어로 명료하고 따뜻하게 작성하세요.`;

    const prompt = `과제: ${problemTitle}
함수식: f(x) = ${functionFormula}
정의역 조건: ${domainNote}
학생이 구한 f'(x): ${studentDerivative} (수식 동치 검증: ${derivativeVerified ? '일치' : '미일치/미검증'})
학생이 구한 f''(x): ${studentSecondDerivative || '미입력'}
미분법 설명: ${differentiationMethod || '미입력'}
증가·감소 및 볼록성 요약: ${intervalsSummary || '미입력'}
극대·극소 및 변곡점 판단: ${extremaAndInflection || '미입력'}
정의역·점근선 해석: ${asymptotesAndDomain || '미입력'}
단계별 근거 서술: ${reasoningSteps || '미입력'}
캔버스 마커 표시: ${JSON.stringify(markers ?? [])}
캔버스 구간 표시: ${JSON.stringify(shadedIntervals ?? [])}`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            wellConnected: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '도함수/성질과 그래프 모양이 논리적으로 잘 연결된 부분 1~3개.',
            },
            thinkDeeper: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '보완하거나 다시 점검해 볼 논리적 지점 1~3개.',
            },
            socraticQuestions: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '정답을 직접 주지 않고 스스로 이유를 찾게 하는 유도 질문 2개.',
            },
            misconceptionAlert: {
              type: Type.STRING,
              description: '발견된 핵심 오개념 또는 누락된 미적분 II 조건 요약(없으면 빈 문자열 또는 긍정 격려).',
            },
          },
          required: ['wellConnected', 'thinkDeeper', 'socraticQuestions', 'misconceptionAlert'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json(parsed);
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// 3. Follow-up Socratic conversation
app.post('/api/ai/socratic-reply', async (req, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'GEMINI_API_KEY가 설정되지 않았습니다. Settings > Secrets 패널에서 키를 확인해 주세요.',
    });
    return;
  }

  try {
    const { problemContext, history = [], studentMessage } = req.body ?? {};
    const systemInstruction = `당신은 고등학교 '미적분 II' 소크라테스식 튜터입니다.
문제 맥락: ${problemContext}
규칙: 정답 수식이나 최종 좌표를 곧바로 말하지 말고, 학생의 방금 대답을 인정하거나 논리적 틈을 질문 하나로 짚어 2~4문장으로 답하세요.`;

    const transcript = (history as Array<{ role: string; text: string }>)
      .slice(-8)
      .map((turn) => `${turn.role === 'user' ? '학생' : 'AI 코치'}: ${turn.text}`)
      .join('\n');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `${transcript ? transcript + '\n' : ''}학생: ${studentMessage}`,
      config: {
        systemInstruction,
      },
    });

    res.json({ reply: (response.text ?? '').trim() });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// 4. Compare multiple peer submissions for classroom discussion
app.post('/api/ai/compare-peers', async (req, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'GEMINI_API_KEY가 설정되지 않았습니다. Settings > Secrets 패널에서 키를 확인해 주세요.',
    });
    return;
  }

  try {
    const { problemTitle, functionDisplay, promptQuestion, submissions = [] } = req.body ?? {};
    if (!Array.isArray(submissions) || submissions.length < 2) {
      res.status(400).json({ error: '비교하려면 최소 2명 이상의 학생 풀이가 필요합니다.' });
      return;
    }

    const systemInstruction = `당신은 고등학교 미적분 II 수업의 토론 촉진자입니다.
여러 학생이 제출한 도함수 계산 방식과 그래프 해석 설명을 비교해, 학생들끼리 서로 질문하고 토론할 수 있도록 생각의 공통점과 차이를 정리해 주세요.
특정 학생을 비난하지 말고 수학적 접근(예: 대수적 부호표 vs 그래프 기하 직관, 점근선·정의역 고려 여부, 도함수 변형 형태 차이)의 차이를 객관적으로 대비시켜 주세요.`;

    const formattedSubs = submissions
      .slice(0, 8)
      .map(
        (s: Record<string, unknown>, idx: number) =>
          `[학생 ${idx + 1}: ${s.authorName}]
- 구한 f'(x): ${s.studentDerivativeExpr} (동치여부: ${s.derivativeVerified ? '일치' : '미일치/미확인'})
- 미분법: ${s.differentiationMethod}
- 증가·감소/볼록성: ${s.intervalsSummary || '미기입'}
- 극값/변곡점: ${s.extremaAndInflection || '미기입'}
- 정의역/점근선: ${s.asymptotesAndDomain || '미기입'}
- 설명: ${s.reasoningSteps}`
      )
      .join('\n\n');

    const prompt = `과제: ${problemTitle} (${functionDisplay})
탐구 질문: ${promptQuestion}

제출된 학생 풀이들:
${formattedSubs}`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            sharedInsights: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '학생들이 공통으로 잘 짚어낸 핵심 수학적 근거 2~3개.',
            },
            keyDifferences: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  aspect: {
                    type: Type.STRING,
                    description: '비교 관점 (예: 도함수 변형 방식, 점근선 해석, 극값 판정 근거).',
                  },
                  comparison: {
                    type: Type.STRING,
                    description: '학생들 간의 구체적인 생각 차이 설명.',
                  },
                },
                required: ['aspect', 'comparison'],
              },
              description: '학생 풀이 간 주요 차이점 2~3개.',
            },
            discussionPrompts: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '학급 전체가 함께 이야기 나눌 토론 질문 2개.',
            },
          },
          required: ['sharedInsights', 'keyDifferences', 'discussionPrompts'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json(parsed);
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
