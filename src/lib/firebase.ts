import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  CalculusProblem,
  GraphMarker,
  PeerComment,
  ShadedInterval,
  SketchStroke,
  StudentSubmission,
} from '../types/calculus';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export async function signInWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

function clampStr(val: string | undefined, max: number): string {
  return (val || '').trim().slice(0, max);
}

function downsampleStroke(stroke: SketchStroke): SketchStroke {
  const pts = stroke.points;
  if (pts.length <= 70) {
    return {
      id: clampStr(stroke.id, 64),
      color: clampStr(stroke.color, 32),
      points: pts.map((p) => ({
        x: Math.round(p.x * 1000) / 1000,
        y: Math.round(p.y * 1000) / 1000,
      })),
    };
  }
  const step = Math.ceil(pts.length / 70);
  const reduced = pts.filter((_, idx) => idx % step === 0 || idx === pts.length - 1);
  return {
    id: clampStr(stroke.id, 64),
    color: clampStr(stroke.color, 32),
    points: reduced.map((p) => ({
      x: Math.round(p.x * 1000) / 1000,
      y: Math.round(p.y * 1000) / 1000,
    })),
  };
}

export async function ensureProblemInFirestore(
  problem: CalculusProblem,
  user: User
): Promise<void> {
  const path = `problems/${problem.id}`;
  try {
    const ref = doc(db, 'problems', problem.id);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        title: clampStr(problem.title, 140),
        expression: clampStr(problem.expression, 160),
        displayFormula: clampStr(problem.displayFormula, 200),
        topicTag: clampStr(problem.topicTag, 80),
        promptQuestion: clampStr(problem.promptQuestion, 600),
        domainNote: clampStr(problem.domainNote, 160),
        xMin: problem.xMin,
        xMax: problem.xMax,
        yMin: problem.yMin,
        yMax: problem.yMax,
        authorUid: user.uid,
        authorName: clampStr(user.displayName || '교실 참여자', 80),
        isPreset: Boolean(problem.isPreset),
        visibility: 'classroom',
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createCustomProblemInFirestore(
  input: Omit<CalculusProblem, 'id' | 'authorUid' | 'authorName' | 'isPreset' | 'visibility' | 'createdAtMs'>,
  user: User
): Promise<string> {
  const problemId = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const path = `problems/${problemId}`;
  try {
    await setDoc(doc(db, 'problems', problemId), {
      title: clampStr(input.title, 140),
      expression: clampStr(input.expression, 160),
      displayFormula: clampStr(input.displayFormula, 200),
      topicTag: clampStr(input.topicTag, 80),
      promptQuestion: clampStr(input.promptQuestion, 600),
      domainNote: clampStr(input.domainNote, 160),
      xMin: Number(input.xMin),
      xMax: Number(input.xMax),
      yMin: Number(input.yMin),
      yMax: Number(input.yMax),
      authorUid: user.uid,
      authorName: clampStr(user.displayName || '익명 학생', 80),
      isPreset: false,
      visibility: 'classroom',
      createdAt: serverTimestamp(),
    });
    return problemId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeClassroomProblems(
  onData: (problems: CalculusProblem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'problems';
  const q = query(collection(db, 'problems'), where('visibility', '==', 'classroom'));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: CalculusProblem[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          title: String(data.title || ''),
          expression: String(data.expression || ''),
          displayFormula: String(data.displayFormula || ''),
          topicTag: String(data.topicTag || ''),
          promptQuestion: String(data.promptQuestion || ''),
          domainNote: String(data.domainNote || ''),
          xMin: Number(data.xMin ?? -5),
          xMax: Number(data.xMax ?? 5),
          yMin: Number(data.yMin ?? -4),
          yMax: Number(data.yMax ?? 4),
          authorUid: String(data.authorUid || ''),
          authorName: String(data.authorName || ''),
          isPreset: Boolean(data.isPreset),
          visibility: 'classroom',
          createdAtMs: data.createdAt?.toMillis ? data.createdAt.toMillis() : undefined,
        };
      });
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeSubmissions(
  problemId: string,
  onData: (submissions: StudentSubmission[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `problems/${problemId}/submissions`;
  const q = query(
    collection(db, 'problems', problemId, 'submissions'),
    where('problemId', '==', problemId),
    where('visibility', '==', 'classroom')
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: StudentSubmission[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          problemId: String(data.problemId || problemId),
          authorUid: String(data.authorUid || ''),
          authorName: String(data.authorName || '학생'),
          studentDerivativeExpr: String(data.studentDerivativeExpr || ''),
          studentSecondDerivativeExpr: data.studentSecondDerivativeExpr
            ? String(data.studentSecondDerivativeExpr)
            : '',
          differentiationMethod: String(data.differentiationMethod || ''),
          derivativeVerified: Boolean(data.derivativeVerified),
          intervalsSummary: data.intervalsSummary ? String(data.intervalsSummary) : '',
          extremaAndInflection: data.extremaAndInflection ? String(data.extremaAndInflection) : '',
          asymptotesAndDomain: data.asymptotesAndDomain ? String(data.asymptotesAndDomain) : '',
          reasoningSteps: String(data.reasoningSteps || ''),
          strokes: Array.isArray(data.strokes) ? (data.strokes as SketchStroke[]) : [],
          markers: Array.isArray(data.markers) ? (data.markers as GraphMarker[]) : [],
          shadedIntervals: Array.isArray(data.shadedIntervals)
            ? (data.shadedIntervals as ShadedInterval[])
            : [],
          aiStrengths: data.aiStrengths ? String(data.aiStrengths) : '',
          aiNextPrompt: data.aiNextPrompt ? String(data.aiNextPrompt) : '',
          endorsementCount: Number(data.endorsementCount || 0),
          visibility: 'classroom',
          createdAtMs: data.createdAt?.toMillis ? data.createdAt.toMillis() : undefined,
          updatedAtMs: data.updatedAt?.toMillis ? data.updatedAt.toMillis() : undefined,
        };
      });
      list.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export interface SubmissionDraftPayload {
  studentDerivativeExpr: string;
  studentSecondDerivativeExpr: string;
  differentiationMethod: string;
  derivativeVerified: boolean;
  intervalsSummary: string;
  extremaAndInflection: string;
  asymptotesAndDomain: string;
  reasoningSteps: string;
  strokes: SketchStroke[];
  markers: GraphMarker[];
  shadedIntervals: ShadedInterval[];
  aiStrengths?: string;
  aiNextPrompt?: string;
}

export async function saveSubmissionToFirestore(
  problem: CalculusProblem,
  draft: SubmissionDraftPayload,
  user: User
): Promise<void> {
  await ensureProblemInFirestore(problem, user);
  const submissionId = user.uid;
  const path = `problems/${problem.id}/submissions/${submissionId}`;
  const ref = doc(db, 'problems', problem.id, 'submissions', submissionId);

  const payload = {
    problemId: problem.id,
    authorUid: user.uid,
    authorName: clampStr(user.displayName || '참여 학생', 80),
    studentDerivativeExpr: clampStr(draft.studentDerivativeExpr, 200),
    studentSecondDerivativeExpr: clampStr(draft.studentSecondDerivativeExpr, 200),
    differentiationMethod: clampStr(draft.differentiationMethod, 400) || '직접 미분 유도',
    derivativeVerified: Boolean(draft.derivativeVerified),
    intervalsSummary: clampStr(draft.intervalsSummary, 600),
    extremaAndInflection: clampStr(draft.extremaAndInflection, 600),
    asymptotesAndDomain: clampStr(draft.asymptotesAndDomain, 400),
    reasoningSteps: clampStr(draft.reasoningSteps, 2500),
    strokes: draft.strokes.slice(0, 30).map(downsampleStroke),
    markers: draft.markers.slice(0, 20),
    shadedIntervals: draft.shadedIntervals.slice(0, 15),
    aiStrengths: clampStr(draft.aiStrengths, 1200),
    aiNextPrompt: clampStr(draft.aiNextPrompt, 1200),
    visibility: 'classroom' as const,
  };

  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        ...payload,
        endorsementCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        studentDerivativeExpr: payload.studentDerivativeExpr,
        studentSecondDerivativeExpr: payload.studentSecondDerivativeExpr,
        differentiationMethod: payload.differentiationMethod,
        derivativeVerified: payload.derivativeVerified,
        intervalsSummary: payload.intervalsSummary,
        extremaAndInflection: payload.extremaAndInflection,
        asymptotesAndDomain: payload.asymptotesAndDomain,
        reasoningSteps: payload.reasoningSteps,
        strokes: payload.strokes,
        markers: payload.markers,
        shadedIntervals: payload.shadedIntervals,
        aiStrengths: payload.aiStrengths,
        aiNextPrompt: payload.aiNextPrompt,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function checkUserEndorsed(
  problemId: string,
  submissionId: string,
  userId: string
): Promise<boolean> {
  const path = `problems/${problemId}/submissions/${submissionId}/endorsements/${userId}`;
  try {
    const snap = await getDoc(
      doc(db, 'problems', problemId, 'submissions', submissionId, 'endorsements', userId)
    );
    return snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function toggleEndorsementInFirestore(
  problemId: string,
  submissionId: string,
  currentCount: number,
  user: User
): Promise<boolean> {
  const path = `problems/${problemId}/submissions/${submissionId}/endorsements/${user.uid}`;
  const subRef = doc(db, 'problems', problemId, 'submissions', submissionId);
  const endRef = doc(
    db,
    'problems',
    problemId,
    'submissions',
    submissionId,
    'endorsements',
    user.uid
  );

  try {
    const existing = await getDoc(endRef);
    const batch = writeBatch(db);
    if (existing.exists()) {
      batch.delete(endRef);
      batch.update(subRef, {
        endorsementCount: Math.max(0, currentCount - 1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return false;
    } else {
      batch.set(endRef, {
        problemId,
        submissionId,
        userId: user.uid,
        createdAt: serverTimestamp(),
      });
      batch.update(subRef, {
        endorsementCount: currentCount + 1,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return true;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeComments(
  problemId: string,
  submissionId: string,
  onData: (comments: PeerComment[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `problems/${problemId}/submissions/${submissionId}/comments`;
  const q = query(
    collection(db, 'problems', problemId, 'submissions', submissionId, 'comments'),
    where('problemId', '==', problemId),
    where('submissionId', '==', submissionId)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: PeerComment[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          problemId: String(data.problemId || problemId),
          submissionId: String(data.submissionId || submissionId),
          authorUid: String(data.authorUid || ''),
          authorName: String(data.authorName || '학생'),
          kind: data.kind === 'question' ? 'question' : 'agree',
          body: String(data.body || ''),
          createdAtMs: data.createdAt?.toMillis ? data.createdAt.toMillis() : undefined,
        };
      });
      list.sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function addPeerCommentToFirestore(
  problemId: string,
  submissionId: string,
  kind: 'agree' | 'question',
  body: string,
  user: User
): Promise<void> {
  const commentId = `c-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const path = `problems/${problemId}/submissions/${submissionId}/comments/${commentId}`;
  try {
    await setDoc(
      doc(db, 'problems', problemId, 'submissions', submissionId, 'comments', commentId),
      {
        problemId,
        submissionId,
        authorUid: user.uid,
        authorName: clampStr(user.displayName || '참여 학생', 80),
        kind,
        body: clampStr(body, 1000),
        createdAt: serverTimestamp(),
      }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
