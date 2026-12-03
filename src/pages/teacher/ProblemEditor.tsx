import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type {
  ErrorType,
  Grade,
  Problem,
  ProblemAnswerKey,
  Subject,
} from '../../../shared/contracts';
import { CONCEPTS, ERROR_ORDER, ERROR_TYPES, conceptLabel } from '../../../shared/concepts';
import { isAllowedMediaUrl } from '../../../shared/media';
import { api, uploadProblemImage } from '../../lib/api';
import {
  cn,
  difficultyLabel,
  gradeLabel,
  parseCommaList,
  useApiQuery,
  useDocumentTitle,
} from '../../lib/utils';
import { Icon } from '../../components/Icon';
import { Button, buttonClass } from '../../components/ui/Button';
import { PageHeader, useTeacherData } from '../../components/ui/Shell';
import { useToast } from '../../components/ui/Toast';

type ProblemKind = 'choice' | 'short' | 'essay';

interface StepDraft {
  text: string;
  conceptTag: string;
}

interface MisconceptionDraft {
  statement: string;
  probe: string;
  remediationTitle: string;
  remediation: string;
  example: string;
  errorType: ErrorType;
  triggers: string;
  distractorAnswer: string;
}

interface SimilarDraft {
  text: string;
  answer: string;
  acceptableAnswers: string;
}

interface FormState {
  subject: Subject;
  grade: Grade;
  unit: string;
  text: string;
  mediaText: string;
  mediaUrl: string;
  mediaAlt: string;
  mediaCaption: string;
  kind: ProblemKind;
  options: string[];
  conceptTags: string[];
  difficulty: 1 | 2 | 3;
  source: string;
  answer: string;
  acceptableAnswers: string;
  solutionSteps: StepDraft[];
  misconceptions: MisconceptionDraft[];
  similarProblems: SimilarDraft[];
  prerequisiteLabel: string;
  prerequisiteProbe: string;
  transferProbe: string;
  nextQuestion: string;
}

const EMPTY_FORM: FormState = {
  subject: 'math',
  grade: 5,
  unit: '',
  text: '',
  mediaText: '',
  mediaUrl: '',
  mediaAlt: '',
  mediaCaption: '',
  kind: 'short',
  options: ['', ''],
  conceptTags: [],
  difficulty: 1,
  source: '',
  answer: '',
  acceptableAnswers: '',
  solutionSteps: [{ text: '', conceptTag: '' }],
  misconceptions: [
    {
      statement: '',
      probe: '',
      remediationTitle: '',
      remediation: '',
      example: '',
      errorType: 'concept_gap',
      triggers: '',
      distractorAnswer: '',
    },
  ],
  similarProblems: [{ text: '', answer: '', acceptableAnswers: '' }],
  prerequisiteLabel: '',
  prerequisiteProbe: '',
  transferProbe: '',
  nextQuestion: '',
};

function fromData(problem: Problem, key: ProblemAnswerKey): FormState {
  return {
    subject: problem.subject,
    grade: problem.grade,
    unit: problem.unit,
    text: problem.text,
    mediaText: problem.media?.text ?? '',
    mediaUrl: problem.media?.url ?? '',
    mediaAlt: problem.media?.alt ?? '',
    mediaCaption: problem.media?.caption ?? '',
    kind: problem.kind,
    options: problem.options && problem.options.length > 0 ? problem.options : ['', ''],
    conceptTags: problem.conceptTags,
    difficulty: problem.difficulty,
    source: problem.source ?? '',
    answer: key.answer,
    acceptableAnswers: key.acceptableAnswers.filter((answer) => answer !== key.answer).join(', '),
    solutionSteps: key.solutionSteps.map((step) => ({
      text: step.text,
      conceptTag: step.conceptTag ?? '',
    })),
    misconceptions: key.misconceptions.map((item) => ({
      statement: item.statement,
      probe: item.probe,
      remediationTitle: item.remediationTitle,
      remediation: item.remediation,
      example: item.example,
      errorType: item.errorType,
      triggers: item.triggers.join(', '),
      distractorAnswer: item.distractorAnswer ?? '',
    })),
    similarProblems: key.similarProblems.map((item) => ({
      text: item.text,
      answer: item.answer,
      acceptableAnswers: item.acceptableAnswers.filter((answer) => answer !== item.answer).join(', '),
    })),
    prerequisiteLabel: key.prerequisiteLabel ?? '',
    prerequisiteProbe: key.prerequisiteProbe ?? '',
    transferProbe: key.transferProbe ?? '',
    nextQuestion: key.nextQuestion ?? '',
  };
}

export default function ProblemEditor() {
  const { problemId } = useParams<{ problemId: string }>();
  const isEdit = Boolean(problemId);
  useDocumentTitle(isEdit ? '문제 편집' : '새 문제');
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { data: teacherData } = useTeacherData();
  const { data, loading, error } = useApiQuery<{ problem: Problem; answerKey: ProblemAnswerKey }>(
    problemId ? `/teacher/problems/${problemId}` : null,
  );
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [initialized, setInitialized] = useState(false);
  const [saving, setSaving] = useState<'draft' | 'publish' | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [originalStatus, setOriginalStatus] = useState<Problem['status']>('draft');
  const mediaInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isEdit) {
      setInitialized(true);
      return;
    }
    if (data) {
      setForm(fromData(data.problem, data.answerKey));
      setOriginalStatus(data.problem.status);
      setInitialized(true);
    }
  }, [data, isEdit]);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((previous) => ({ ...previous, [key]: value }));
  }

  const conceptEntries = Object.entries(CONCEPTS).filter(([tag]) => {
    if (form.subject === 'science') return tag.startsWith('science-');
    if (form.subject === 'korean') return tag.startsWith('korean-');
    if (form.subject === 'social') return tag.startsWith('social-');
    return !tag.startsWith('science-') && !tag.startsWith('korean-') && !tag.startsWith('social-');
  });

  function changeSubject(subject: Subject) {
    setForm((previous) => ({
      ...previous,
      subject,
      conceptTags: [],
      solutionSteps: previous.solutionSteps.map((step) => ({ ...step, conceptTag: '' })),
    }));
  }

  function toggleConcept(tag: string) {
    setForm((previous) => ({
      ...previous,
      conceptTags: previous.conceptTags.includes(tag)
        ? previous.conceptTags.filter((item) => item !== tag)
        : [...previous.conceptTags, tag].slice(0, 6),
    }));
  }

  function updateStep(index: number, patch: Partial<StepDraft>) {
    setForm((previous) => ({
      ...previous,
      solutionSteps: previous.solutionSteps.map((step, stepIndex) =>
        stepIndex === index ? { ...step, ...patch } : step,
      ),
    }));
  }

  function updateMisconception(index: number, patch: Partial<MisconceptionDraft>) {
    setForm((previous) => ({
      ...previous,
      misconceptions: previous.misconceptions.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item,
      ),
    }));
  }

  function updateSimilar(index: number, patch: Partial<SimilarDraft>) {
    setForm((previous) => ({
      ...previous,
      similarProblems: previous.similarProblems.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item,
      ),
    }));
  }

  async function handleMediaUpload(file: File | undefined) {
    if (!file) return;
    setFormError(null);
    setUploadingMedia(true);
    try {
      const result = await uploadProblemImage(file);
      setForm((previous) => ({
        ...previous,
        mediaUrl: result.upload.url,
        mediaAlt:
          previous.mediaAlt.trim() ||
          file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '),
      }));
      showToast('이미지를 올렸어요. 문제를 저장하면 학생 화면에 보여요.', 'success');
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : '이미지를 올리지 못했어요.');
    } finally {
      setUploadingMedia(false);
      if (mediaInputRef.current) mediaInputRef.current.value = '';
    }
  }

  function validate(): string[] {
    const errors: string[] = [];
    if (form.unit.trim().length < 2) errors.push('단원을 2자 이상 입력해 주세요.');
    if (form.text.trim().length < 5) errors.push('문제를 5자 이상 입력해 주세요.');
    if (form.conceptTags.length === 0) errors.push('개념 태그를 하나 이상 골라 주세요.');
    if (form.kind === 'choice' && form.options.map((option) => option.trim()).filter(Boolean).length < 2) {
      errors.push('객관식은 보기가 2개 이상 필요해요.');
    }
    if (!form.answer.trim()) errors.push('정답을 입력해 주세요.');
    if (form.mediaUrl.trim() && !isAllowedMediaUrl(form.mediaUrl.trim())) {
      errors.push('이미지는 https 주소, 업로드 주소, /materials/ 경로만 사용할 수 있어요.');
    }
    const steps = form.solutionSteps.filter((step) => step.text.trim().length >= 2);
    if (steps.length === 0) errors.push('풀이 단계를 하나 이상 입력해 주세요.');
    const badMisconception = form.misconceptions.some(
      (item) =>
        !item.statement.trim() ||
        !item.probe.trim() ||
        !item.remediationTitle.trim() ||
        !item.remediation.trim() ||
        !item.example.trim(),
    );
    if (badMisconception) {
      errors.push('오개념 카드의 설명·확인 질문·처방·예시를 모두 입력해 주세요.');
    }
    const badSimilar = form.similarProblems.some(
      (item) => !item.text.trim() || !item.answer.trim(),
    );
    if (badSimilar) errors.push('유사문제의 문제와 정답을 모두 입력해 주세요.');
    return errors;
  }

  function buildPayload() {
    return {
      problem: {
        subject: form.subject,
        grade: form.grade,
        unit: form.unit.trim(),
        text: form.text.trim(),
        ...(form.mediaText.trim() || form.mediaUrl.trim()
          ? {
              media: {
                type: form.mediaUrl.trim() ? 'image' : 'text',
                text: form.mediaText.trim() || undefined,
                url: form.mediaUrl.trim() || undefined,
                alt: form.mediaAlt.trim() || form.mediaCaption.trim() || undefined,
                caption: form.mediaCaption.trim() || undefined,
              },
            }
          : {}),
        kind: form.kind,
        options:
          form.kind === 'choice'
            ? form.options.map((option) => option.trim()).filter(Boolean)
            : undefined,
        conceptTags: form.conceptTags,
        difficulty: form.difficulty,
        source: form.source.trim() || undefined,
      },
      answerKey: {
        answer: form.answer.trim(),
        acceptableAnswers: parseCommaList(form.acceptableAnswers),
        solutionSteps: form.solutionSteps
          .filter((step) => step.text.trim())
          .map((step, index) => ({
            step: index + 1,
            text: step.text.trim(),
            conceptTag: step.conceptTag || undefined,
          })),
        misconceptions: form.misconceptions.map((item, index) => ({
          id: `m${index + 1}`,
          statement: item.statement.trim(),
          probe: item.probe.trim(),
          remediationTitle: item.remediationTitle.trim(),
          remediation: item.remediation.trim(),
          example: item.example.trim(),
          errorType: item.errorType,
          triggers: parseCommaList(item.triggers),
          distractorAnswer: item.distractorAnswer.trim() || undefined,
        })),
        similarProblems: form.similarProblems.map((item, index) => ({
          id: `s${index + 1}`,
          text: item.text.trim(),
          answer: item.answer.trim(),
          acceptableAnswers: parseCommaList(item.acceptableAnswers),
        })),
        prerequisiteLabel: form.prerequisiteLabel.trim() || undefined,
        prerequisiteProbe: form.prerequisiteProbe.trim() || undefined,
        transferProbe: form.transferProbe.trim() || undefined,
        nextQuestion: form.nextQuestion.trim() || undefined,
      },
    };
  }

  async function handleSave(mode: 'draft' | 'publish') {
    const errors = validate();
    if (errors.length > 0) {
      setFormError(errors[0]);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setFormError(null);
    setSaving(mode);
    try {
      const payload = buildPayload();
      let savedId = problemId;
      if (isEdit && problemId) {
        await api(`/teacher/problems/${problemId}`, { method: 'PUT', body: payload });
      } else {
        const created = await api<{ problem: Problem }>('/teacher/problems', {
          method: 'POST',
          body: payload,
        });
        savedId = created.problem.id;
      }
      if (mode === 'publish' && savedId) {
        await api(`/teacher/problems/${savedId}/publish`, {
          method: 'POST',
          body: { status: 'published' },
        });
      }
      showToast(
        mode === 'publish'
          ? '문제를 공개했어요. 학급 배정은 문제 은행에서 할 수 있어요.'
          : '문제를 저장했어요.',
        'success',
      );
      navigate('/teacher/problems');
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : '저장하지 못했어요.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSaving(null);
    }
  }

  if (isEdit && loading) {
    return (
      <div className="container page">
        <div className="inline-loader" role="status">
          <span className="inline-loader__dot" />
          문제를 불러오는 중…
        </div>
      </div>
    );
  }

  if (isEdit && (error || !data || !initialized)) {
    return (
      <div className="container page">
        <div className="panel panel--paper error-panel">
          <Icon name="alert" size={24} />
          <h1>문제를 불러오지 못했어요</h1>
          <p>{error ?? '문제를 찾을 수 없어요.'}</p>
          <Link to="/teacher/problems" className={buttonClass({ variant: 'secondary', size: 'md' })}>
            문제 은행으로
          </Link>
        </div>
      </div>
    );
  }

  const isPublished = originalStatus === 'published';
  const checks = [
    { label: '단원', ok: form.unit.trim().length >= 2 },
    { label: '문제 텍스트', ok: form.text.trim().length >= 5 },
    { label: '개념 태그', ok: form.conceptTags.length > 0 },
    { label: '정답', ok: form.answer.trim().length > 0 },
    { label: '풀이 단계', ok: form.solutionSteps.some((step) => step.text.trim()) },
    { label: '오개념', ok: form.misconceptions.every((item) => item.statement.trim() && item.remediation.trim()) },
    { label: '유사문제', ok: form.similarProblems.every((item) => item.text.trim() && item.answer.trim()) },
  ];
  const ready = checks.every((check) => check.ok);

  return (
    <div className="container page editor-page">
      <div className="editor-topbar">
        <Link to="/teacher/problems" className="text-link">
          <Icon name="arrow-left" size={15} />
          문제 은행
        </Link>
        <span className={`problem-status problem-status--${isPublished ? 'success' : 'sun'}`}>
          {isPublished ? '공개 중' : isEdit ? '초안' : '새 문제'}
        </span>
        <span className="editor-topbar__hint">
          <Icon name="shield" size={14} />
          답안 키는 학생에게 직접 공개되지 않아요
        </span>
      </div>

      <PageHeader
        eyebrow="문제 편집"
        title={isEdit ? '문제를 다듬어요.' : '새 문제를 만들어요.'}
        description="문제·정답·풀이·오개념·유사문제를 한 번에 준비해요. 저장한 뒤 문제 은행에서 학급에 배정할 수 있어요."
      />

      {formError ? (
        <div className="form-error editor-error" role="alert">
          <Icon name="alert" size={17} />
          <span>{formError}</span>
        </div>
      ) : null}

      <div className="editor-layout">
        <div className="editor-main">
          <section className="panel panel--paper editor-section">
            <div className="editor-section__head">
              <span className="editor-section__num mono">01</span>
              <div>
                <h2>기본 정보</h2>
                <p>학생이 문제를 고를 때 보는 정보예요.</p>
              </div>
            </div>
            <div className="field-grid field-grid--3">
              <label className="field">
                <span className="field__label">과목</span>
                <select
                  className="input"
                  value={form.subject}
                  onChange={(event) => changeSubject(event.target.value as Subject)}
                >
                  <option value="math">수학</option>
                  <option value="science">과학</option>
                  <option value="korean">국어</option>
                  <option value="social">사회</option>
                </select>
              </label>
              <label className="field">
                <span className="field__label">학년</span>
                <select
                  className="input"
                  value={form.grade}
                  onChange={(event) => update('grade', Number(event.target.value) as Grade)}
                >
                  <option value={3}>3학년</option>
                  <option value={4}>4학년</option>
                  <option value={5}>5학년</option>
                  <option value={6}>6학년</option>
                </select>
              </label>
              <label className="field">
                <span className="field__label">문제 유형</span>
                <select
                  className="input"
                  value={form.kind}
                  onChange={(event) => update('kind', event.target.value as ProblemKind)}
                >
                  <option value="short">단답형</option>
                  <option value="choice">객관식</option>
                  <option value="essay">서술형</option>
                </select>
              </label>
              <label className="field">
                <span className="field__label">난이도</span>
                <select
                  className="input"
                  value={form.difficulty}
                  onChange={(event) => update('difficulty', Number(event.target.value) as 1 | 2 | 3)}
                >
                  <option value={1}>1 · 쉬움</option>
                  <option value={2}>2 · 보통</option>
                  <option value={3}>3 · 도전</option>
                </select>
              </label>
            </div>
            <div className="field-grid field-grid--2">
              <label className="field">
                <span className="field__label">단원</span>
                <input
                  className="input"
                  value={form.unit}
                  onChange={(event) => update('unit', event.target.value)}
                  placeholder="예: 분수의 크기 비교"
                  maxLength={40}
                />
              </label>
              <label className="field">
                <span className="field__label">출처 (선택)</span>
                <input
                  className="input"
                  value={form.source}
                  onChange={(event) => update('source', event.target.value)}
                  placeholder="예: 기본 문제 은행, 5-2 수학"
                  maxLength={80}
                />
              </label>
            </div>
            <label className="field">
              <span className="field__label">문제</span>
              <textarea
                className="input input--area"
                rows={4}
                value={form.text}
                onChange={(event) => update('text', event.target.value)}
                placeholder="학생에게 보여줄 문제를 입력하세요."
                maxLength={400}
              />
              <span className="field__hint">{form.text.length}/400</span>
            </label>

            <div className="field-grid field-grid--2">
              <label className="field">
                <span className="field__label">자료 텍스트 (선택)</span>
                <textarea
                  className="input input--area"
                  rows={4}
                  value={form.mediaText}
                  onChange={(event) => update('mediaText', event.target.value)}
                  placeholder="사회·과학 자료처럼 문제와 함께 읽을 글을 입력하세요."
                  maxLength={2000}
                />
                <span className="field__hint">{form.mediaText.length}/2000</span>
              </label>
              <div className="field">
                <span className="field__label">이미지 자료 (선택)</span>
                <input
                  ref={mediaInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={(event) => void handleMediaUpload(event.target.files?.[0])}
                  aria-label="이미지 파일 선택"
                />
                <div className="media-upload">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    icon="plus"
                    loading={uploadingMedia}
                    disabled={uploadingMedia}
                    onClick={() => mediaInputRef.current?.click()}
                  >
                    {form.mediaUrl ? '이미지 바꾸기' : '이미지 올리기'}
                  </Button>
                  {form.mediaUrl ? (
                    <Button
                      type="button"
                      variant="quiet"
                      size="sm"
                      icon="x"
                      onClick={() => update('mediaUrl', '')}
                    >
                      지우기
                    </Button>
                  ) : null}
                  <span className="field__hint">PNG·JPEG·WebP · 긴 변 1600px로 자동 조정</span>
                  <span className="field__hint">학생 얼굴·이름 등 개인정보가 담긴 사진은 올리지 마세요.</span>
                </div>
                {form.mediaUrl ? (
                  <div className="media-preview">
                    <img
                      src={form.mediaUrl}
                      alt={form.mediaAlt.trim() || form.mediaCaption.trim() || '업로드한 문제 자료 미리보기'}
                    />
                  </div>
                ) : null}
                <input
                  className="input"
                  value={form.mediaUrl}
                  onChange={(event) => update('mediaUrl', event.target.value)}
                  placeholder="업로드하거나 https:// 주소를 붙여 넣으세요."
                  maxLength={500}
                  aria-label="이미지 URL"
                />
              </div>
            </div>
            <div className="field-grid field-grid--2">
              <label className="field">
                <span className="field__label">이미지 대체 텍스트 (선택)</span>
                <input
                  className="input"
                  value={form.mediaAlt}
                  onChange={(event) => update('mediaAlt', event.target.value)}
                  placeholder="예: 햇빛을 받는 화분과 상자 속 화분"
                  maxLength={200}
                />
                <span className="field__hint">그림을 볼 수 없는 학생에게 설명해 주는 문장이에요.</span>
              </label>
              <label className="field">
                <span className="field__label">자료 설명 (선택)</span>
                <input
                  className="input"
                  value={form.mediaCaption}
                  onChange={(event) => update('mediaCaption', event.target.value)}
                  placeholder="예: 지도, 인구 그래프, 실험 사진"
                  maxLength={200}
                />
              </label>
            </div>

            {form.kind === 'choice' ? (
              <div className="field">
                <span className="field__label">보기</span>
                <div className="editor-options">
                  {form.options.map((option, index) => (
                    <div key={index} className="editor-option">
                      <span className="editor-option__letter">{String.fromCharCode(65 + index)}</span>
                      <input
                        className="input"
                        value={option}
                        onChange={(event) =>
                          update(
                            'options',
                            form.options.map((item, optionIndex) =>
                              optionIndex === index ? event.target.value : item,
                            ),
                          )
                        }
                        placeholder={`보기 ${index + 1}`}
                        maxLength={80}
                        aria-label={`보기 ${index + 1}`}
                      />
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() =>
                          update('options', form.options.filter((_, optionIndex) => optionIndex !== index))
                        }
                        disabled={form.options.length <= 2}
                        aria-label={`보기 ${index + 1} 삭제`}
                      >
                        <Icon name="x" size={15} />
                      </button>
                    </div>
                  ))}
                </div>
                <Button
                  variant="quiet"
                  size="sm"
                  icon="plus"
                  onClick={() => update('options', [...form.options, ''])}
                  disabled={form.options.length >= 6}
                >
                  보기 추가
                </Button>
              </div>
            ) : null}

            <fieldset className="field">
              <legend className="field__label">
                개념 태그 <span className="field__optional">1~6개</span>
              </legend>
              <div className="concept-picker">
                {conceptEntries.map(([tag, label]) => (
                  <button
                    key={tag}
                    type="button"
                    className={cn('concept-pick', form.conceptTags.includes(tag) && 'is-selected')}
                    aria-pressed={form.conceptTags.includes(tag)}
                    onClick={() => toggleConcept(tag)}
                  >
                    {form.conceptTags.includes(tag) ? <Icon name="check" size={13} /> : null}
                    {label}
                  </button>
                ))}
              </div>
              <span className="field__hint">히트맵과 진단의 기준이 돼요. 가장 가까운 개념을 골라 주세요.</span>
            </fieldset>
          </section>

          <section className="panel panel--paper editor-section">
            <div className="editor-section__head">
              <span className="editor-section__num mono">02</span>
              <div>
                <h2>정답과 풀이</h2>
                <p>AI 진단과 재검사가 참고하는 비공개 답안 키예요.</p>
              </div>
            </div>
            <div className="field-grid field-grid--2">
              <label className="field">
                <span className="field__label">정답</span>
                <input
                  className="input"
                  value={form.answer}
                  onChange={(event) => update('answer', event.target.value)}
                  placeholder="예: 1/4"
                  maxLength={80}
                />
              </label>
              <label className="field">
                <span className="field__label">허용 답안 (선택)</span>
                <input
                  className="input"
                  value={form.acceptableAnswers}
                  onChange={(event) => update('acceptableAnswers', event.target.value)}
                  placeholder="쉼표로 구분 · 예: 사분의 일"
                />
                <span className="field__hint">정답과 같게 인정할 표현을 쉼표로 구분해요.</span>
              </label>
            </div>

            <div className="field">
              <span className="field__label">풀이 단계</span>
              <div className="editor-steps">
                {form.solutionSteps.map((step, index) => (
                  <div key={index} className="editor-step">
                    <span className="editor-step__num mono">{index + 1}</span>
                    <input
                      className="input editor-step__text"
                      value={step.text}
                      onChange={(event) => updateStep(index, { text: event.target.value })}
                      placeholder="예: 분모는 전체를 몇 조각으로 나눴는지 확인한다."
                      maxLength={240}
                      aria-label={`${index + 1}단계 풀이`}
                    />
                    <select
                      className="input editor-step__concept"
                      value={step.conceptTag}
                      onChange={(event) => updateStep(index, { conceptTag: event.target.value })}
                      aria-label={`${index + 1}단계 개념 태그`}
                    >
                      <option value="">개념 태그 (선택)</option>
                      {conceptEntries.map(([tag, label]) => (
                        <option key={tag} value={tag}>
                          {label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() =>
                        update(
                          'solutionSteps',
                          form.solutionSteps.filter((_, stepIndex) => stepIndex !== index),
                        )
                      }
                      disabled={form.solutionSteps.length <= 1}
                      aria-label={`${index + 1}단계 삭제`}
                    >
                      <Icon name="x" size={15} />
                    </button>
                  </div>
                ))}
              </div>
              <Button
                variant="quiet"
                size="sm"
                icon="plus"
                onClick={() => update('solutionSteps', [...form.solutionSteps, { text: '', conceptTag: '' }])}
                disabled={form.solutionSteps.length >= 8}
              >
                풀이 단계 추가
              </Button>
            </div>
          </section>

          <section className="panel panel--paper editor-section">
            <div className="editor-section__head">
              <span className="editor-section__num mono">03</span>
              <div>
                <h2>흔한 오개념</h2>
                <p>학생이 이렇게 생각할 때 오미가 어떤 질문과 처방을 줄지 정해요.</p>
              </div>
            </div>
            <div className="editor-repeat">
              {form.misconceptions.map((item, index) => (
                <div key={index} className="editor-repeat__card">
                  <div className="editor-repeat__head">
                    <span className="mono">오개념 {index + 1}</span>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() =>
                        update(
                          'misconceptions',
                          form.misconceptions.filter((_, itemIndex) => itemIndex !== index),
                        )
                      }
                      disabled={form.misconceptions.length <= 1}
                      aria-label={`오개념 ${index + 1} 삭제`}
                    >
                      <Icon name="x" size={15} />
                    </button>
                  </div>
                  <label className="field">
                    <span className="field__label">학생의 생각</span>
                    <input
                      className="input"
                      value={item.statement}
                      onChange={(event) => updateMisconception(index, { statement: event.target.value })}
                      placeholder="예: 분모가 크면 분수가 크다."
                      maxLength={160}
                    />
                  </label>
                  <div className="field-grid field-grid--2">
                    <label className="field">
                      <span className="field__label">오류 유형</span>
                      <select
                        className="input"
                        value={item.errorType}
                        onChange={(event) =>
                          updateMisconception(index, { errorType: event.target.value as ErrorType })
                        }
                      >
                        {ERROR_ORDER.map((type) => (
                          <option key={type} value={type}>
                            {ERROR_TYPES[type].label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      <span className="field__label">오답 보기 (선택)</span>
                      <input
                        className="input"
                        value={item.distractorAnswer}
                        onChange={(event) =>
                          updateMisconception(index, { distractorAnswer: event.target.value })
                        }
                        placeholder="예: 1/8"
                        maxLength={80}
                      />
                    </label>
                  </div>
                  <label className="field">
                    <span className="field__label">확인 질문</span>
                    <textarea
                      className="input input--area"
                      rows={2}
                      value={item.probe}
                      onChange={(event) => updateMisconception(index, { probe: event.target.value })}
                      placeholder="예: 피자 8조각 중 1조각과 4조각 중 1조각을 비교하면 어느 쪽이 클까요?"
                      maxLength={240}
                    />
                  </label>
                  <div className="field-grid field-grid--2">
                    <label className="field">
                      <span className="field__label">처방 제목</span>
                      <input
                        className="input"
                        value={item.remediationTitle}
                        onChange={(event) =>
                          updateMisconception(index, { remediationTitle: event.target.value })
                        }
                        placeholder="예: 분모는 '조각 수'예요"
                        maxLength={50}
                      />
                    </label>
                    <label className="field">
                      <span className="field__label">오개념 신호 (선택)</span>
                      <input
                        className="input"
                        value={item.triggers}
                        onChange={(event) =>
                          updateMisconception(index, { triggers: event.target.value })
                        }
                        placeholder="쉼표로 구분 · 예: 분모가 크, 숫자가 커"
                      />
                      <span className="field__hint">학생 설명에 이 표현이 나오면 이 오개념을 의심해요.</span>
                    </label>
                  </div>
                  <label className="field">
                    <span className="field__label">처방</span>
                    <textarea
                      className="input input--area"
                      rows={2}
                      value={item.remediation}
                      onChange={(event) =>
                        updateMisconception(index, { remediation: event.target.value })
                      }
                      placeholder="개념을 한 문장으로 설명해 주세요."
                      maxLength={360}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">처방 예시</span>
                    <textarea
                      className="input input--area"
                      rows={2}
                      value={item.example}
                      onChange={(event) => updateMisconception(index, { example: event.target.value })}
                      placeholder="예: 피자 8조각 중 1조각은 4조각 중 1조각보다 작아요."
                      maxLength={360}
                    />
                  </label>
                </div>
              ))}
            </div>
            <Button
              variant="secondary"
              size="sm"
              icon="plus"
              onClick={() =>
                update('misconceptions', [
                  ...form.misconceptions,
                  {
                    statement: '',
                    probe: '',
                    remediationTitle: '',
                    remediation: '',
                    example: '',
                    errorType: 'concept_gap',
                    triggers: '',
                    distractorAnswer: '',
                  },
                ])
              }
              disabled={form.misconceptions.length >= 4}
            >
              오개념 추가
            </Button>
          </section>

          <section className="panel panel--paper editor-section">
            <div className="editor-section__head">
              <span className="editor-section__num mono">04</span>
              <div>
                <h2>유사문제</h2>
                <p>회복 확인에 쓰는 같은 개념의 새 문제예요. 2개를 권장해요.</p>
              </div>
            </div>
            <div className="editor-repeat">
              {form.similarProblems.map((item, index) => (
                <div key={index} className="editor-repeat__card">
                  <div className="editor-repeat__head">
                    <span className="mono">유사문제 {index + 1}</span>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() =>
                        update(
                          'similarProblems',
                          form.similarProblems.filter((_, itemIndex) => itemIndex !== index),
                        )
                      }
                      disabled={form.similarProblems.length <= 1}
                      aria-label={`유사문제 ${index + 1} 삭제`}
                    >
                      <Icon name="x" size={15} />
                    </button>
                  </div>
                  <label className="field">
                    <span className="field__label">문제</span>
                    <textarea
                      className="input input--area"
                      rows={2}
                      value={item.text}
                      onChange={(event) => updateSimilar(index, { text: event.target.value })}
                      placeholder="예: 1/3과 1/6 중 더 큰 분수는?"
                      maxLength={400}
                    />
                  </label>
                  <div className="field-grid field-grid--2">
                    <label className="field">
                      <span className="field__label">정답</span>
                      <input
                        className="input"
                        value={item.answer}
                        onChange={(event) => updateSimilar(index, { answer: event.target.value })}
                        placeholder="예: 1/3"
                        maxLength={80}
                      />
                    </label>
                    <label className="field">
                      <span className="field__label">허용 답안 (선택)</span>
                      <input
                        className="input"
                        value={item.acceptableAnswers}
                        onChange={(event) =>
                          updateSimilar(index, { acceptableAnswers: event.target.value })
                        }
                        placeholder="쉼표로 구분"
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>
            <Button
              variant="secondary"
              size="sm"
              icon="plus"
              onClick={() =>
                update('similarProblems', [
                  ...form.similarProblems,
                  { text: '', answer: '', acceptableAnswers: '' },
                ])
              }
              disabled={form.similarProblems.length >= 3}
            >
              유사문제 추가
            </Button>
          </section>

          <section className="panel panel--paper editor-section">
            <div className="editor-section__head">
              <span className="editor-section__num mono">05</span>
              <div>
                <h2>스캔 질문 (선택)</h2>
                <p>오미가 아래층 개념과 전이를 확인할 때 쓰는 질문이에요.</p>
              </div>
            </div>
            <div className="field-grid field-grid--2">
              <label className="field">
                <span className="field__label">선수 개념</span>
                <input
                  className="input"
                  value={form.prerequisiteLabel}
                  onChange={(event) => update('prerequisiteLabel', event.target.value)}
                  placeholder="예: 분수의 의미(전체를 똑같이 나눈 것)"
                  maxLength={120}
                />
              </label>
              <label className="field">
                <span className="field__label">다음에 확인할 질문</span>
                <input
                  className="input"
                  value={form.nextQuestion}
                  onChange={(event) => update('nextQuestion', event.target.value)}
                  placeholder="예: 분수를 비교할 때 가장 먼저 무엇을 확인하면 좋을까요?"
                  maxLength={240}
                />
              </label>
            </div>
            <div className="field-grid field-grid--2">
              <label className="field">
                <span className="field__label">선수 개념 확인 질문</span>
                <textarea
                  className="input input--area"
                  rows={2}
                  value={form.prerequisiteProbe}
                  onChange={(event) => update('prerequisiteProbe', event.target.value)}
                  placeholder="예: 1/8에서 아래쪽 8은 무엇을 나타내나요?"
                  maxLength={240}
                />
              </label>
              <label className="field">
                <span className="field__label">전이 질문</span>
                <textarea
                  className="input input--area"
                  rows={2}
                  value={form.transferProbe}
                  onChange={(event) => update('transferProbe', event.target.value)}
                  placeholder="예: 초콜릿 4칸 중 1칸과 8칸 중 1칸을 비교하면 어느 쪽이 더 많을까요?"
                  maxLength={240}
                />
              </label>
            </div>
          </section>

          <div className="editor-ai">
            <span className="editor-ai__icon">
              <Icon name="wand" size={18} />
            </span>
            <div>
              <strong>
                AI 오개념·유사문제 후보 <span className="phase-chip">Phase 2</span>
              </strong>
              <p>
                다음 단계에서 열려요. 지금은 교사가 직접 입력하고, 스캔은 규칙 기반
                진단으로 안정적으로 동작해요.
              </p>
            </div>
          </div>
        </div>

        <aside className="editor-side">
          <div className="editor-preview panel panel--paper">
            <div className="editor-preview__head">
              <span className="mono-label">학생 화면 미리보기</span>
              <Icon name="eye" size={16} />
            </div>
            <div className="preview-problem">
              <div className="preview-problem__meta">
                <span>{gradeLabel(form.grade)}</span>
                <span>{form.unit || '단원'}</span>
                <span>{difficultyLabel(form.difficulty)}</span>
              </div>
              <p>{form.text || '문제를 입력하면 여기에 보여요.'}</p>
              {form.mediaUrl ? (
                <img
                  className="preview-media"
                  src={form.mediaUrl}
                  alt={form.mediaAlt.trim() || '문제 자료 미리보기'}
                />
              ) : null}
              {form.mediaText ? <blockquote className="preview-media-text">{form.mediaText}</blockquote> : null}
              {form.kind === 'choice' ? (
                <ul className="preview-options">
                  {form.options.filter(Boolean).map((option, index) => (
                    <li key={index}>
                      <span>{String.fromCharCode(65 + index)}</span>
                      <span className="mono">{option}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="preview-input">
                  <span>{form.kind === 'essay' ? '내 생각을 적어요' : '답을 적어요'}</span>
                  <Icon name="calculator" size={15} />
                </div>
              )}
              <div className="preview-concepts">
                {form.conceptTags.map((tag) => (
                  <span key={tag} className="concept-chip">
                    {conceptLabel(tag)}
                  </span>
                ))}
              </div>
            </div>
            <div className="preview-answer-key">
              <span className="mono-label">답안 키 · 교사만 볼 수 있어요</span>
              <div className="preview-answer-key__row">
                <span>정답</span>
                <strong className="mono">{form.answer || '—'}</strong>
              </div>
              <div className="preview-answer-key__row">
                <span>풀이 단계</span>
                <strong>{form.solutionSteps.filter((step) => step.text.trim()).length}개</strong>
              </div>
              <div className="preview-answer-key__row">
                <span>오개념</span>
                <strong>{form.misconceptions.filter((item) => item.statement.trim()).length}개</strong>
              </div>
              <div className="preview-answer-key__row">
                <span>유사문제</span>
                <strong>{form.similarProblems.filter((item) => item.text.trim()).length}개</strong>
              </div>
            </div>
          </div>

          <div className="editor-checklist">
            <div className="editor-checklist__head">
              <span className="mono-label">공개 준비</span>
              <span className={ready ? 'is-ready' : 'is-not-ready'}>
                {ready ? '준비됨' : '확인 필요'}
              </span>
            </div>
            <ul>
              {checks.map((check) => (
                <li key={check.label} className={check.ok ? 'is-ok' : 'is-todo'}>
                  <Icon name={check.ok ? 'check-circle' : 'minus'} size={15} />
                  {check.label}
                </li>
              ))}
            </ul>
            {!ready ? (
              <p>모든 항목을 채우면 문제를 공개할 수 있어요.</p>
            ) : (
              <p className="is-ready-text">학급에 배정하면 학생이 스캔할 수 있어요.</p>
            )}
          </div>

          {isEdit && data ? (
            <div className="editor-assigned">
              <span className="mono-label">배정된 학급</span>
              <p>
                {data.problem.assignedClassrooms.length > 0
                  ? data.problem.assignedClassrooms
                      .map(
                        (code) =>
                          teacherData.classrooms.find((classroom) => classroom.code === code)?.name ??
                          code,
                      )
                      .join(' · ')
                  : '아직 배정되지 않았어요. 저장 후 문제 은행에서 배정할 수 있어요.'}
              </p>
            </div>
          ) : null}
        </aside>
      </div>

      <div className="editor-actions">
        <div className="editor-actions__info">
          <span className="mono-label">{isPublished ? '공개 중' : '초안'}</span>
          <p>
            {isPublished
              ? '변경 사항은 이미 시작된 스캔에는 소급되지 않아요.'
              : '공개해야 학생이 이 문제를 스캔할 수 있어요.'}
          </p>
        </div>
        <div className="editor-actions__buttons">
          <Link to="/teacher/problems" className={buttonClass({ variant: 'ghost', size: 'md' })}>
            취소
          </Link>
          {!isPublished ? (
            <Button
              variant="secondary"
              size="md"
              icon="save"
              loading={saving === 'draft'}
              disabled={saving !== null}
              onClick={() => handleSave('draft')}
            >
              초안 저장
            </Button>
          ) : null}
          <Button
            size="md"
            pulse={!isPublished}
            icon={isPublished ? 'save' : 'check-circle'}
            loading={saving === (isPublished ? 'draft' : 'publish')}
            disabled={saving !== null}
            onClick={() => handleSave(isPublished ? 'draft' : 'publish')}
          >
            {isPublished ? '변경 저장' : '문제 공개'}
          </Button>
        </div>
      </div>
    </div>
  );
}
