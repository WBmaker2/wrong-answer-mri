import { useEffect, useState, type ReactNode } from 'react';
import { api } from './api';

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function caseLabel(value: number): string {
  return `CASE #${String(value).padStart(3, '0')}`;
}

export function gradeLabel(grade: number): string {
  return `${grade}학년`;
}

export function difficultyLabel(value: number): string {
  return ['', '쉬움', '보통', '도전'][value] ?? '보통';
}

export function confidencePercent(value: number | undefined): string {
  if (value === undefined || Number.isNaN(value)) return '—';
  return `${Math.round(value * 100)}%`;
}

export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const now = new Date();
  const sameYear = date.getFullYear() === now.getFullYear();
  return new Intl.DateTimeFormat('ko-KR', {
    year: sameYear ? undefined : 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(date);
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('ko-KR', {
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('ko-KR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function relativeDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diff = Date.now() - date.getTime();
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return '방금';
  if (minutes < 60) return `${minutes}분 전`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}시간 전`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}일 전`;
  return formatDate(iso);
}

export function formatMinutes(minutes: number): string {
  if (!minutes) return '—';
  if (minutes < 1) return '1분 이내';
  return `${Math.round(minutes)}분`;
}

export function statusMeta(status: string): { label: string; tone: string } {
  switch (status) {
    case 'scanning':
      return { label: '스캔 중', tone: 'cyan' };
    case 'retest':
      return { label: '회복 확인 전', tone: 'sun' };
    case 'recovered':
      return { label: '회복', tone: 'success' };
    case 'paused':
      return { label: '잠시 멈춤', tone: 'coral' };
    case 'report':
      return { label: '리포트 완료', tone: 'navy' };
    case 'diagnosed':
      return { label: '원인 발견', tone: 'navy' };
    case 'prescribed':
      return { label: '처방 준비', tone: 'navy' };
    case 'intake':
      return { label: '입력 중', tone: 'muted' };
    default:
      return { label: status, tone: 'muted' };
  }
}

export function errorTone(type: string): string {
  switch (type) {
    case 'concept_gap':
      return 'blue';
    case 'procedure_error':
      return 'violet';
    case 'calculation_error':
      return 'orange';
    case 'reading_error':
      return 'green';
    case 'prerequisite_gap':
      return 'teal';
    case 'careless_error':
      return 'coral';
    case 'transfer_error':
      return 'indigo';
    case 'fragile_understanding':
      return 'sun';
    default:
      return 'muted';
  }
}

export function parseCommaList(value: string): string[] {
  return Array.from(
    new Set(
      value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  );
}

export function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  return `${value.slice(0, max - 1).trim()}…`;
}

export function useDocumentTitle(title: string): void {
  useEffect(() => {
    const previous = document.title;
    document.title = `${title} · 생각 MRI 연구소`;
    return () => {
      document.title = previous;
    };
  }, [title]);
}

export function useScrollTop(): void {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);
}

export function useApiQuery<T>(path: string | null): {
  data: T | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
  setData: (value: T | null) => void;
} {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(Boolean(path));
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!path) {
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    setError(null);
    api<T>(path)
      .then((result) => {
        if (alive) setData(result);
      })
      .catch((caught: unknown) => {
        if (!alive) return;
        setError(caught instanceof Error ? caught.message : '불러오지 못했어요.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [path, nonce]);

  return {
    data,
    loading,
    error,
    reload: () => setNonce((value) => value + 1),
    setData,
  };
}

export function InlineLoader({ label = '불러오는 중…' }: { label?: string }): ReactNode {
  return (
    <div className="inline-loader" role="status">
      <span className="inline-loader__dot" />
      <span>{label}</span>
    </div>
  );
}
