import React, { useState, useEffect, useRef, useMemo } from 'react';
import './ProblemSolving.css';
import { Question, Progress } from '../../types';
import { apiRequest } from '../../api/client';
import {
  fetchQuestionDetail,
  getCachedQuestionDetail,
  isFullQuestion
} from '../../api/cache';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  XCircle,
  FileText,
  Code2,
  Lightbulb
} from 'lucide-react';
import { IdeWorkspace } from '../../ide/IdeWorkspace';
import { IdeLanguage, SubmitResult } from '../../ide/types';
import { ExamFullscreenPopup, exitFullscreenSafe } from '../../pop-up';

interface ProblemSolvingProps {
  questionId: string;
  questions?: Question[];
  onSelectQuestion?: (qid: string) => void;
  onBack: () => void;
  onBackHome?: () => void;
  onSolvedSuccess: (xpAwarded: number, updatedProgress?: Progress, dailyBonus?: number) => void;
}

const difficultyMeta = (level?: number) =>
  level === 3
    ? { label: 'Hard', cls: 'hard' }
    : level === 2
      ? { label: 'Medium', cls: 'medium' }
      : { label: 'Easy', cls: 'easy' };

const formatTopic = (topic?: string) =>
  (topic || '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

export const ProblemSolving: React.FC<ProblemSolvingProps> = ({
  questionId,
  questions: propQuestions,
  onSelectQuestion,
  onBack,
  onBackHome,
  onSolvedSuccess
}) => {
  const [bankItems, setBankItems] = useState<Question[]>(propQuestions || []);
  const [question, setQuestion] = useState<Question | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // MCQ state
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [quizResult, setQuizResult] = useState<{
    correct: boolean;
    correctAnswer?: number;
    explain?: string;
  } | null>(null);

  // Coding state
  const [sourceCode, setSourceCode] = useState('');
  const [starterCode, setStarterCode] = useState('');
  const [lang, setLang] = useState<IdeLanguage>('c');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitResults, setSubmitResults] = useState<SubmitResult | null>(null);
  const [showHint, setShowHint] = useState(false);

  // Split pane state
  const splitRef = useRef<HTMLDivElement | null>(null);
  const [leftPct, setLeftPct] = useState<number>(38);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [isMobile, setIsMobile] = useState<boolean>(
    () => typeof window !== 'undefined' && window.innerWidth <= 768
  );

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (propQuestions && propQuestions.length > 0) {
      setBankItems(propQuestions);
    }
  }, [propQuestions]);

  useEffect(() => {
    setSelectedOption(null);
    setQuizResult(null);
    setSubmitResults(null);
    setShowHint(false);
    setError(null);

    let cancelled = false;

    async function load() {
      try {
        const items = propQuestions && propQuestions.length > 0 ? propQuestions : bankItems;
        const summaryOrFull = items.find((item) => item.id === questionId) || null;
        const cachedFull = getCachedQuestionDetail(questionId);

        let fullQ: Question | null = cachedFull || (isFullQuestion(summaryOrFull) ? summaryOrFull : null);

        if (!fullQ) {
          setLoading(true);
          try {
            fullQ = await fetchQuestionDetail(questionId);
          } catch {
            // Fallback to /bank if backend hasn't registered /questions/:id
            const bank = await apiRequest<{ items: Question[] }>('/bank');
            const bankList = bank.items || [];
            if (!cancelled) setBankItems(bankList);
            fullQ = bankList.find((item) => item.id === questionId) || null;
          }
        }

        if (cancelled) return;

        if (fullQ) {
          setQuestion(fullQ);
          const initial =
            fullQ.starter ||
            '#include <stdio.h>\n\nint main(void) {\n    printf("Hello World\\n");\n    return 0;\n}\n';
          setStarterCode(initial);
          setSourceCode(initial);
        } else {
          setError('Question not found');
        }
      } catch (err: any) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [questionId]);

  useEffect(() => {
    if (!isDraggingSplit) return;
    const onMove = (e: MouseEvent) => {
      const el = splitRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setLeftPct(Math.max(24, Math.min(60, pct)));
    };
    const onUp = () => setIsDraggingSplit(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isDraggingSplit]);

  // Determine the next question (prefer same topic, then fall back to overall list).
  // On mobile while doing MCQs, skip coding questions so Next Question advances directly to the next MCQ.
  const nextQuestion = useMemo<Question | null>(() => {
    if (!question || bankItems.length <= 1) return null;
    const eligible =
      isMobile && question.type === 'mcq'
        ? bankItems.filter((q) => q.type === 'mcq')
        : bankItems;

    const sameTopic = eligible.filter((q) => q.topic === question.topic);
    const topicIdx = sameTopic.findIndex((q) => q.id === question.id);
    if (topicIdx >= 0 && topicIdx + 1 < sameTopic.length) {
      return sameTopic[topicIdx + 1];
    }
    const globalIdx = eligible.findIndex((q) => q.id === question.id);
    if (globalIdx >= 0 && globalIdx + 1 < eligible.length) {
      return eligible[globalIdx + 1];
    }
    return null;
  }, [question, bankItems, isMobile]);

  const handleMcqSubmit = async () => {
    if (selectedOption === null) return;
    setIsSubmitting(true);
    try {
      const res = await apiRequest<{
        correct: boolean;
        correctAnswer?: number;
        explain?: string;
        awarded: number;
        dailyBonus?: number;
        progress?: Progress;
      }>('/quiz', {
        method: 'POST',
        body: JSON.stringify({ activity_id: questionId, answer: selectedOption })
      });
      setQuizResult({
        correct: res.correct,
        correctAnswer: res.correctAnswer,
        explain: res.explain
      });
      if (res.correct) {
        onSolvedSuccess(res.awarded || 0, res.progress, res.dailyBonus || 0);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCodeSubmit = async () => {
    setIsSubmitting(true);
    setSubmitResults(null);
    try {
      const res = await apiRequest('/submit', {
        method: 'POST',
        body: JSON.stringify({ activity_id: questionId, source_code: sourceCode, lang })
      });
      setSubmitResults(res);
      if (res.success) {
        onSolvedSuccess(res.awarded || 0, res.progress, res.dailyBonus || 0);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleBackToList = async () => {
    await exitFullscreenSafe();
    onBack();
  };

  const handleBackHome = () => {
    if (onBackHome) onBackHome();
    else onBack();
  };

  const handleGoNext = () => {
    if (nextQuestion && onSelectQuestion) {
      onSelectQuestion(nextQuestion.id);
    }
  };

  const guardActive = Boolean(question) && !error;
  const diff = difficultyMeta(question?.level);

  return (
    <>
      <ExamFullscreenPopup
        active={guardActive}
        title={question?.title}
        examType={question?.type === 'mcq' ? 'MCQ' : 'Coding'}
        maxViolations={3}
        allowClipboard={false}
        onBackHome={handleBackHome}
        onViolation={(reason, _count, detail) => {
          apiRequest('/event', {
            method: 'POST',
            body: JSON.stringify({
              type: reason,
              activity_id: question?.id || questionId,
              metadata: { detail: detail || reason, source: question?.type || 'problem' }
            })
          }).catch(() => {});
        }}
      />

      {loading ? (
        <div className="cr-skel-split" aria-label="Loading problem">
          <div className="cr-skel-card">
            <span className="cr-skel cr-skel-pill" style={{ width: '88px' }} />
            <span className="cr-skel cr-skel-line-lg" style={{ width: '74%' }} />
            <span className="cr-skel cr-skel-line" style={{ width: '96%' }} />
            <span className="cr-skel cr-skel-line" style={{ width: '88%' }} />
            <span className="cr-skel cr-skel-line" style={{ width: '70%' }} />
            <span className="cr-skel" style={{ height: '120px', marginTop: '8px' }} />
          </div>
          <div className="cr-skel-card" style={{ minHeight: '360px' }}>
            <span className="cr-skel cr-skel-line-sm" style={{ width: '120px' }} />
            <span className="cr-skel" style={{ flex: 1, minHeight: '280px' }} />
          </div>
        </div>
      ) : error || !question ? (
        <div className="ps-mcq-page">
          <div className="ps-mcq-shell">
            <div className="ps-card ps-state-card">
              <p className="ps-error-text">{error || 'Question unavailable'}</p>
              <button className="ps-btn ps-btn-secondary" onClick={handleBackToList}>
                <ArrowLeft size={14} /> Back to Problems
              </button>
            </div>
          </div>
        </div>
      ) : question.type === 'mcq' ? (
        <div className="ps-mcq-page">
          <div className="ps-mcq-shell">
            <div className="ps-topbar">
              <button className="ps-back-btn" onClick={handleBackToList}>
                <ArrowLeft size={15} />
                <span>Back to Problems</span>
              </button>

              <div className="ps-meta-row">
                <span className="ps-badge ps-badge-type">MCQ</span>
                <span className="ps-meta-sep" />
                <span className={`ps-diff ${diff.cls}`}>{diff.label}</span>
                <span className="ps-meta-sep" />
                <span className="ps-meta-text">{formatTopic(question.topic)}</span>
                <span className="ps-meta-sep" />
                <span className="ps-xp-badge">+{question.xp} XP</span>
              </div>
            </div>

            <div className="ps-card">
              <div className="ps-question-head">
                <h1 className="ps-question-title">{question.title}</h1>
                {(question.statement || question.q) && (
                  <p className="ps-question-prompt">{question.statement || question.q}</p>
                )}

                {question.code?.trim() && (
                  <div className="ps-code-block">
                    <div className="ps-code-header">
                      <Code2 size={13} />
                      <span>Code Snippet</span>
                    </div>
                    <pre className="ps-code-pre">
                      <code>{question.code.trim()}</code>
                    </pre>
                  </div>
                )}
              </div>

              <div className="ps-options-section">
                <div className="ps-section-label">Select the correct answer</div>
                <div className="ps-options-list" role="radiogroup" aria-label="Answer choices">
                  {question.options?.map((opt, idx) => {
                    const isSelected = selectedOption === idx;
                    const isCorrectOpt =
                      quizResult &&
                      (quizResult.correctAnswer === idx || (quizResult.correct && isSelected));
                    const isWrongSelected = quizResult && !quizResult.correct && isSelected;

                    let stateClass = '';
                    if (quizResult) {
                      if (isCorrectOpt) stateClass = 'correct';
                      else if (isWrongSelected) stateClass = 'incorrect';
                    } else if (isSelected) {
                      stateClass = 'selected';
                    }

                    return (
                      <button
                        key={idx}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        disabled={Boolean(quizResult)}
                        className={`ps-option ${stateClass}`}
                        onClick={() => !quizResult && setSelectedOption(idx)}
                      >
                        <span className="ps-option-key">{String.fromCharCode(65 + idx)}</span>
                        <span className="ps-option-text">{opt}</span>
                        {isCorrectOpt && (
                          <CheckCircle2 size={17} className="ps-option-icon ps-icon-ok" />
                        )}
                        {isWrongSelected && (
                          <XCircle size={17} className="ps-option-icon ps-icon-bad" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="ps-card-footer">
                {!quizResult ? (
                  <div className="ps-footer-row">
                    <button
                      type="button"
                      className="ps-btn ps-btn-primary"
                      onClick={handleMcqSubmit}
                      disabled={selectedOption === null || isSubmitting}
                    >
                      {isSubmitting ? 'Checking...' : 'Check Answer'}
                    </button>

                    {nextQuestion && onSelectQuestion && (
                      <button
                        type="button"
                        className="ps-btn ps-btn-secondary"
                        onClick={handleGoNext}
                        title={`Next: ${nextQuestion.title}`}
                      >
                        <span>Next Question</span>
                        <ArrowRight size={15} />
                      </button>
                    )}
                  </div>
                ) : (
                  <div className={`ps-feedback ${quizResult.correct ? 'ok' : 'bad'}`}>
                    <div className="ps-feedback-head">
                      {quizResult.correct ? <CheckCircle2 size={17} /> : <XCircle size={17} />}
                      <span>
                        {quizResult.correct
                          ? 'Correct! Well done.'
                          : 'Not quite right. Review the explanation below.'}
                      </span>
                    </div>
                    {quizResult.explain && (
                      <p className="ps-feedback-explain">{quizResult.explain}</p>
                    )}
                    <div className="ps-feedback-actions">
                      <button type="button" className="ps-btn ps-btn-secondary" onClick={handleBackToList}>
                        Back to Problems
                      </button>
                      {nextQuestion && onSelectQuestion && (
                        <button
                          type="button"
                          className="ps-btn ps-btn-primary"
                          onClick={handleGoNext}
                          title={`Next: ${nextQuestion.title}`}
                        >
                          <span>Next Question</span>
                          <ArrowRight size={15} />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="lc-workspace">
          <div className="lc-subbar">
            <div className="lc-subbar-left">
              <button className="lc-back-btn" onClick={handleBackToList}>
                <ArrowLeft size={14} /> Problem List
              </button>
              <h1 className="lc-title">{question.title}</h1>
            </div>

            <div className="lc-subbar-meta">
              <span className="ps-badge ps-badge-type">CODE</span>
              <span className={`ps-diff ${diff.cls}`}>{diff.label}</span>
              <span className="ps-meta-text">{formatTopic(question.topic)}</span>
              <span className="ps-xp-badge">+{question.xp} XP</span>
              {nextQuestion && onSelectQuestion && (
                <button
                  type="button"
                  className={`lc-next-btn ${submitResults?.success ? 'ready' : ''}`}
                  onClick={handleGoNext}
                  title={`Next: ${nextQuestion.title}`}
                >
                  <span>Next Question</span>
                  <ArrowRight size={14} />
                </button>
              )}
            </div>
          </div>

          <div className="lc-split" ref={splitRef}>
            <section className="lc-problem-pane" style={{ width: `${leftPct}%` }}>
              <div className="lc-pane-tabs">
                <span className="lc-pane-tab">
                  <FileText size={14} /> Description
                </span>
              </div>

              <div className="lc-problem-scroll">
                <h2 className="lc-problem-heading">{question.title}</h2>
                <p className="lc-statement">{question.statement || question.q}</p>

                {question.samples && question.samples.length > 0 && (
                  <div className="lc-examples">
                    {question.samples.map((s, i) => (
                      <div key={i} className="lc-example-block">
                        <div className="lc-example-label">Example {i + 1}</div>
                        <pre className="lc-example-pre">
                          <strong>Input:</strong> {s.in || '(none)'}
                          {'\n'}
                          <strong>Output:</strong> {s.out}
                        </pre>
                      </div>
                    ))}
                  </div>
                )}

                {question.hint && (
                  <div className="lc-hint-wrap">
                    <button
                      type="button"
                      className="lc-hint-toggle"
                      onClick={() => setShowHint((prev) => !prev)}
                    >
                      <Lightbulb size={14} />
                      <span>{showHint ? 'Hide hint' : 'Show hint'}</span>
                    </button>
                    {showHint && <p className="lc-hint-body">{question.hint}</p>}
                  </div>
                )}
              </div>
            </section>

            <div
              className={`lc-v-resizer ${isDraggingSplit ? 'dragging' : ''}`}
              onMouseDown={() => setIsDraggingSplit(true)}
              title="Drag to resize problem & editor panes"
            />

            <section className="lc-ide-pane">
              <IdeWorkspace
                fullHeight
                disableContextMenu={guardActive}
                disableClipboard={guardActive}
                sourceCode={sourceCode}
                lang={lang}
                samples={question.samples}
                isSubmitting={isSubmitting}
                submitResults={submitResults}
                onCodeChange={setSourceCode}
                onLangChange={setLang}
                onReset={() => setSourceCode(starterCode)}
                onSubmit={handleCodeSubmit}
              />
            </section>
          </div>
        </div>
      )}
    </>
  );
};
