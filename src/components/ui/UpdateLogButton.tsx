import { useMemo, useState, type ReactNode } from 'react';
import rawLog from '../../../docs/UPDATELOG.md?raw';
import { Button } from './Button';
import { Dialog } from './Dialog';
import { Icon } from '../Icon';
import { formatDate } from '../../lib/utils';

interface LogSection {
  date: string;
  items: string[];
}

function parseLog(markdown: string): LogSection[] {
  const sections: LogSection[] = [];
  let current: LogSection | null = null;
  for (const rawLine of markdown.split('\n')) {
    const line = rawLine.trimEnd();
    if (line.startsWith('## ')) {
      current = { date: line.slice(3).trim(), items: [] };
      sections.push(current);
      continue;
    }
    if (!current) continue;
    if (line.startsWith('- ')) {
      current.items.push(line.slice(2).trim());
      continue;
    }
    if (line && !line.startsWith('#') && current.items.length > 0) {
      current.items[current.items.length - 1] += ` ${line.trim()}`;
    }
  }
  return sections.filter((section) => section.items.length > 0).reverse();
}

function displayDate(date: string): string {
  const parsed = new Date(`${date}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? date : formatDate(parsed.toISOString());
}

function renderInline(text: string): ReactNode[] {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((part, index) => {
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={index}>{part.slice(1, -1)}</code>;
    }
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    return <span key={index}>{part}</span>;
  });
}

export function UpdateLogButton({
  className,
  size = 'sm',
  label = '업데이트 내역',
}: {
  className?: string;
  size?: 'sm' | 'md';
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const sections = useMemo(() => parseLog(rawLog), []);

  return (
    <>
      <Button
        variant="quiet"
        size={size}
        icon="notebook"
        className={className}
        onClick={() => setOpen(true)}
      >
        {label}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="업데이트 내역"
        description="앱이 만들어진 날부터 지금까지, 어떤 점이 바뀌었는지 순서대로 모았어요."
        size="log"
        footer={
          <Button variant="secondary" onClick={() => setOpen(false)}>
            닫기
          </Button>
        }
      >
        <div className="update-log">
          {sections.map((section, index) => (
            <section key={`${section.date}-${index}`} className="update-log__section">
              <div className="update-log__rail" aria-hidden="true">
                <span className="update-log__dot" />
                {index < sections.length - 1 && <span className="update-log__line" />}
              </div>
              <div className="update-log__content">
                <div className="update-log__date-row">
                  <h3>{displayDate(section.date)}</h3>
                  {index === sections.length - 1 ? (
                    <span className="update-log__latest">가장 최근</span>
                  ) : null}
                </div>
                <ul>
                  {section.items.map((item, itemIndex) => (
                    <li key={itemIndex}>
                      <Icon name="check" size={14} />
                      <span>{renderInline(item)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          ))}
          {sections.length === 0 ? (
            <p className="muted">아직 기록이 없어요.</p>
          ) : null}
        </div>
      </Dialog>
    </>
  );
}
