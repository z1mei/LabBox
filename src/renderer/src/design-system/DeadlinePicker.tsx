import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { defaultDeadlineIso, formatDeadlineDisplay } from '../utils/formatters';

interface DeadlinePickerProps {
  value: string; // ISO string
  onChange: (nextIso: string) => void;
  compact?: boolean;
}

const WEEKDAY_HEADERS = ['一', '二', '三', '四', '五', '六', '日'];
const QUICK_TIMES: Array<[number, number, string]> = [
  [8, 0, '08:00'],
  [12, 0, '12:00'],
  [18, 0, '18:00'],
  [22, 0, '22:00'],
  [23, 59, '23:59']
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function DeadlinePicker({ value, onChange, compact = false }: DeadlinePickerProps) {
  const parsedDate = useMemo(() => {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? new Date(defaultDeadlineIso(7)) : d;
  }, [value]);

  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(parsedDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(parsedDate.getMonth());
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      setViewYear(parsedDate.getFullYear());
      setViewMonth(parsedDate.getMonth());
    }
  }, [open, parsedDate]);

  useEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const popoverHeight = 395;
      const popoverWidth = 316;
      const spaceBelow = window.innerHeight - rect.bottom;
      const top =
        spaceBelow >= popoverHeight + 8
          ? rect.bottom + 6
          : Math.max(12, rect.top - popoverHeight - 6);
      const left = Math.min(
        Math.max(12, rect.left),
        Math.max(12, window.innerWidth - popoverWidth - 12)
      );
      setCoords({ top, left });
    };

    updatePosition();

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open]);

  const calendarDays = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const startOffset = (firstOfMonth.getDay() + 6) % 7; // Monday = 0
    const gridStart = new Date(viewYear, viewMonth, 1 - startOffset);

    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(
        gridStart.getFullYear(),
        gridStart.getMonth(),
        gridStart.getDate() + i
      );
      return {
        date: d,
        inCurrentMonth: d.getMonth() === viewMonth
      };
    });
  }, [viewYear, viewMonth]);

  const today = new Date();
  const isSameDay = (a: Date, b: Date): boolean =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  const applyDate = (d: Date) => {
    const next = new Date(
      d.getFullYear(),
      d.getMonth(),
      d.getDate(),
      parsedDate.getHours(),
      parsedDate.getMinutes(),
      0,
      0
    );
    onChange(next.toISOString());
  };

  const applyTime = (hours: number, minutes: number) => {
    const next = new Date(parsedDate);
    next.setHours(hours, minutes, 0, 0);
    onChange(next.toISOString());
  };

  const applyPresetDays = (daysAhead: number) => {
    onChange(defaultDeadlineIso(daysAhead));
    setOpen(false);
  };

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const curHour = parsedDate.getHours();
  const curMin = parsedDate.getMinutes();

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`m3-date-trigger ${open ? 'open' : ''}`}
        style={compact ? { height: 36, fontSize: 12 } : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
          <Calendar size={15} color="#0B57D0" />
          <span className="tabular-nums" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {formatDeadlineDisplay(parsedDate.toISOString())}
          </span>
        </span>
        <Clock size={14} color="#5f6368" />
      </button>

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            className="m3-date-popover"
            style={{ top: coords.top, left: coords.left }}
          >
            {/* 快捷预设（默认 12:00） */}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
              <button
                type="button"
                className="m3-chip"
                style={{ height: 26, fontSize: 11, padding: '0 10px' }}
                onClick={() => applyPresetDays(1)}
              >
                明天 12:00
              </button>
              <button
                type="button"
                className="m3-chip"
                style={{ height: 26, fontSize: 11, padding: '0 10px' }}
                onClick={() => applyPresetDays(3)}
              >
                3天后 12:00
              </button>
              <button
                type="button"
                className="m3-chip"
                style={{ height: 26, fontSize: 11, padding: '0 10px' }}
                onClick={() => applyPresetDays(7)}
              >
                一周后 12:00
              </button>
            </div>

            {/* 月份头 */}
            <div className="m3-cal-header">
              <button type="button" className="m3-cal-nav-btn" onClick={prevMonth} aria-label="上个月">
                <ChevronLeft size={16} />
              </button>
              <span className="tabular-nums" style={{ fontWeight: 700, fontSize: 14 }}>
                {viewYear}年 {viewMonth + 1}月
              </span>
              <button type="button" className="m3-cal-nav-btn" onClick={nextMonth} aria-label="下个月">
                <ChevronRight size={16} />
              </button>
            </div>

            {/* 星期与日历网格 */}
            <div className="m3-cal-grid">
              {WEEKDAY_HEADERS.map((w) => (
                <div key={w} className="m3-cal-weekday">
                  {w}
                </div>
              ))}
              {calendarDays.map(({ date, inCurrentMonth }) => {
                const selected = isSameDay(date, parsedDate);
                const isToday = isSameDay(date, today);
                return (
                  <button
                    key={date.toISOString()}
                    type="button"
                    className={`m3-cal-day ${!inCurrentMonth ? 'muted' : ''} ${
                      isToday ? 'today' : ''
                    } ${selected ? 'selected' : ''}`}
                    onClick={() => applyDate(date)}
                  >
                    {date.getDate()}
                  </button>
                );
              })}
            </div>

            {/* 时刻选择 */}
            <div
              style={{
                borderTop: '1px solid var(--md-sys-color-outline-variant)',
                marginTop: 10,
                paddingTop: 10
              }}
            >
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 8 }}>
                {QUICK_TIMES.map(([h, m, label]) => {
                  const active = curHour === h && curMin === m;
                  return (
                    <button
                      key={label}
                      type="button"
                      className={`m3-chip ${active ? 'selected' : ''}`}
                      style={{ height: 24, fontSize: 11, padding: '0 8px' }}
                      onClick={() => applyTime(h, m)}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <select
                    className="m3-time-select"
                    aria-label="小时"
                    value={curHour}
                    onChange={(e) => applyTime(Number(e.target.value), curMin)}
                  >
                    {Array.from({ length: 24 }, (_, h) => (
                      <option key={h} value={h}>
                        {pad2(h)} 时
                      </option>
                    ))}
                  </select>
                  <span>:</span>
                  <select
                    className="m3-time-select"
                    aria-label="分钟"
                    value={curMin}
                    onChange={(e) => applyTime(curHour, Number(e.target.value))}
                  >
                    {Array.from({ length: 60 }, (_, m) => (
                      <option key={m} value={m}>
                        {pad2(m)} 分
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  className="m3-btn m3-btn-filled m3-btn-sm"
                  onClick={() => setOpen(false)}
                >
                  确定
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
