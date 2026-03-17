import { FormEvent, useEffect, useMemo, useState } from "react";
import { api } from "../api/client";
import type { CalendarEvent, EventProposal, User } from "../types";

type Props = {
  me: User;
  onLogout: () => void;
  onPendingCountChange?: (count: number) => void;
};

type EventForm = {
  title: string;
  description: string;
  startsAt: string;
  endsAt: string;
};

function toIso(value: string) {
  return new Date(value).toISOString();
}

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function parseDateKey(key: string) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function CalendarPage({ me, onLogout, onPendingCountChange }: Props) {
  const [viewDate, setViewDate] = useState(new Date());
  const [selectedDay, setSelectedDay] = useState(dateKey(new Date()));
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [myProposals, setMyProposals] = useState<EventProposal[]>([]);
  const [adminProposals, setAdminProposals] = useState<EventProposal[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [showProposalForm, setShowProposalForm] = useState(false);
  const [showCreateEventForm, setShowCreateEventForm] = useState(false);
  const [proposalForm, setProposalForm] = useState<EventForm>({ title: "", description: "", startsAt: "", endsAt: "" });
  const [eventForm, setEventForm] = useState<EventForm>({ title: "", description: "", startsAt: "", endsAt: "" });

  const monthLabel = useMemo(
    () => viewDate.toLocaleString("ru-RU", { month: "long", year: "numeric" }),
    [viewDate]
  );

  const eventsByDay = useMemo(() => {
    const map: Record<string, CalendarEvent[]> = {};
    for (const event of events) {
      const key = dateKey(new Date(event.startsAt));
      if (!map[key]) {
        map[key] = [];
      }
      map[key].push(event);
    }

    for (const key of Object.keys(map)) {
      map[key].sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
    }

    return map;
  }, [events]);

  const selectedEvents = eventsByDay[selectedDay] ?? [];

  const monthDays = useMemo(() => {
    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const totalDays = new Date(year, month + 1, 0).getDate();
    const leading = (firstDay.getDay() + 6) % 7;

    const cells: Array<{ key: string; dayNumber: number; inMonth: boolean }> = [];

    for (let i = 0; i < leading; i += 1) {
      cells.push({ key: `pad-start-${i}`, dayNumber: 0, inMonth: false });
    }

    for (let day = 1; day <= totalDays; day += 1) {
      const key = dateKey(new Date(year, month, day));
      cells.push({ key, dayNumber: day, inMonth: true });
    }

    const trailing = (7 - (cells.length % 7)) % 7;
    for (let i = 0; i < trailing; i += 1) {
      cells.push({ key: `pad-end-${i}`, dayNumber: 0, inMonth: false });
    }

    return cells;
  }, [viewDate]);

  const loadCalendar = async () => {
    setLoading(true);
    try {
      const from = new Date(viewDate.getFullYear(), viewDate.getMonth(), 1, 0, 0, 0, 0);
      const to = new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 0, 23, 59, 59, 999);

      const eventsResponse = await api.get<{ events: CalendarEvent[] }>("/events/calendar", {
        params: {
          from: from.toISOString(),
          to: to.toISOString()
        }
      });
      setEvents(eventsResponse.data.events);

      if (me.role === "ADMIN") {
        const proposalsResponse = await api.get<{ proposals: EventProposal[] }>("/events/admin/proposals");
        setAdminProposals(proposalsResponse.data.proposals);
        const pendingCount = proposalsResponse.data.proposals.filter((item) => item.status === "PENDING").length;
        onPendingCountChange?.(pendingCount);
      } else {
        const myResponse = await api.get<{ proposals: EventProposal[] }>("/events/proposals/mine");
        setMyProposals(myResponse.data.proposals);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCalendar();
  }, [viewDate.getFullYear(), viewDate.getMonth(), me.role]);

  const submitProposal = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setMessage(null);

    try {
      await api.post("/events/proposals", {
        title: proposalForm.title,
        description: proposalForm.description,
        startsAt: toIso(proposalForm.startsAt),
        ...(proposalForm.endsAt ? { endsAt: toIso(proposalForm.endsAt) } : {})
      });

      setProposalForm({ title: "", description: "", startsAt: "", endsAt: "" });
      setShowProposalForm(false);
      setMessage("Заявка отправлена администратору");
      await loadCalendar();
    } finally {
      setSubmitting(false);
    }
  };

  const createEvent = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setMessage(null);

    try {
      await api.post("/events/admin/events", {
        title: eventForm.title,
        description: eventForm.description,
        startsAt: toIso(eventForm.startsAt),
        ...(eventForm.endsAt ? { endsAt: toIso(eventForm.endsAt) } : {})
      });

      setEventForm({ title: "", description: "", startsAt: "", endsAt: "" });
      setShowCreateEventForm(false);
      setMessage("Мероприятие добавлено в календарь");
      await loadCalendar();
    } finally {
      setSubmitting(false);
    }
  };

  const approve = async (proposalId: string) => {
    await api.post(`/events/admin/proposals/${proposalId}/approve`);
    setMessage("Заявка принята");
    await loadCalendar();
  };

  const reject = async (proposalId: string) => {
    const reason = window.prompt("Причина отклонения (необязательно):") || undefined;
    await api.post(`/events/admin/proposals/${proposalId}/reject`, reason ? { reviewComment: reason } : {});
    setMessage("Заявка отклонена");
    await loadCalendar();
  };

  const todayKey = dateKey(new Date());

  return (
    <main className="calendar-page">
      <section className="calendar-panel">
        <header className="calendar-head">
          <div>
            <h1>Календарь мероприятий</h1>
            <p>Даты с событиями отмечены точкой. Нажмите на день, чтобы посмотреть детали.</p>
          </div>
          <button onClick={onLogout}>Выйти</button>
        </header>

        {message ? <div className="calendar-notice">{message}</div> : null}

        <div className="calendar-toolbar">
          <button onClick={() => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() - 1, 1))}>←</button>
          <strong>{monthLabel}</strong>
          <button onClick={() => setViewDate(new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 1))}>→</button>
        </div>

        <div className="calendar-grid-weekdays">
          {"Пн Вт Ср Чт Пт Сб Вс".split(" ").map((label) => (
            <span key={label}>{label}</span>
          ))}
        </div>

        <div className="calendar-grid-days">
          {monthDays.map((cell) => {
            if (!cell.inMonth) {
              return <div key={cell.key} className="calendar-day empty" />;
            }

            const hasEvents = (eventsByDay[cell.key] ?? []).length > 0;
            const isSelected = selectedDay === cell.key;
            const isToday = todayKey === cell.key;

            return (
              <button
                key={cell.key}
                className={`calendar-day ${hasEvents ? "has-events" : ""} ${isSelected ? "selected" : ""} ${isToday ? "today" : ""}`.trim()}
                onClick={() => setSelectedDay(cell.key)}
              >
                <span>{cell.dayNumber}</span>
                {hasEvents ? <i /> : null}
              </button>
            );
          })}
        </div>
      </section>

      <aside className="calendar-side">
        <section className="calendar-card">
          <h2>События на {parseDateKey(selectedDay).toLocaleDateString("ru-RU")}</h2>
          {selectedEvents.length === 0 ? <p>На этот день мероприятий нет.</p> : null}
          {selectedEvents.map((event) => (
            <article key={event.id} className="event-item">
              <strong>{event.title}</strong>
              <p>{event.description}</p>
              <small>
                {new Date(event.startsAt).toLocaleString("ru-RU")}
                {event.endsAt ? ` - ${new Date(event.endsAt).toLocaleString("ru-RU")}` : ""}
              </small>
            </article>
          ))}
        </section>

        {me.role === "ADMIN" ? (
          <>
            <section className="calendar-card">
              <button className="calendar-action" onClick={() => setShowCreateEventForm((prev) => !prev)}>
                {showCreateEventForm ? "Скрыть форму" : "Создать мероприятие"}
              </button>
              {showCreateEventForm ? (
                <form className="calendar-form" onSubmit={createEvent}>
                  <input placeholder="Название" value={eventForm.title} onChange={(e) => setEventForm((prev) => ({ ...prev, title: e.target.value }))} required />
                  <textarea
                    placeholder="Описание"
                    value={eventForm.description}
                    onChange={(e) => setEventForm((prev) => ({ ...prev, description: e.target.value }))}
                    required
                  />
                  <input type="datetime-local" value={eventForm.startsAt} onChange={(e) => setEventForm((prev) => ({ ...prev, startsAt: e.target.value }))} required />
                  <input type="datetime-local" value={eventForm.endsAt} onChange={(e) => setEventForm((prev) => ({ ...prev, endsAt: e.target.value }))} />
                  <button type="submit" disabled={submitting}>{submitting ? "Сохранение..." : "Сохранить"}</button>
                </form>
              ) : null}
            </section>

            <section className="calendar-card">
              <h2>Заявки на мероприятия</h2>
              {loading ? <p>Загрузка...</p> : null}
              {!loading && adminProposals.length === 0 ? <p>Заявок нет.</p> : null}
              {adminProposals.map((proposal) => (
                <article key={proposal.id} className="proposal-item">
                  <strong>{proposal.title}</strong>
                  <p>{proposal.description}</p>
                  <small>
                    {new Date(proposal.startsAt).toLocaleString("ru-RU")}
                    {proposal.endsAt ? ` - ${new Date(proposal.endsAt).toLocaleString("ru-RU")}` : ""}
                  </small>
                  <small>
                    Автор: {proposal.proposer?.fullName || "Неизвестно"} ({proposal.proposer?.role || "-"})
                  </small>
                  <small>Статус: {proposal.status}</small>
                  {proposal.reviewComment ? <small>Комментарий: {proposal.reviewComment}</small> : null}
                  {proposal.status === "PENDING" ? (
                    <div className="proposal-actions">
                      <button onClick={() => void approve(proposal.id)}>Принять</button>
                      <button className="danger" onClick={() => void reject(proposal.id)}>
                        Отклонить
                      </button>
                    </div>
                  ) : null}
                </article>
              ))}
            </section>
          </>
        ) : (
          <>
            <section className="calendar-card">
              <button className="calendar-action" onClick={() => setShowProposalForm((prev) => !prev)}>
                {showProposalForm ? "Скрыть форму" : "Подать заявку на мероприятие"}
              </button>
              {showProposalForm ? (
                <form className="calendar-form" onSubmit={submitProposal}>
                  <input placeholder="Название" value={proposalForm.title} onChange={(e) => setProposalForm((prev) => ({ ...prev, title: e.target.value }))} required />
                  <textarea
                    placeholder="Описание"
                    value={proposalForm.description}
                    onChange={(e) => setProposalForm((prev) => ({ ...prev, description: e.target.value }))}
                    required
                  />
                  <input
                    type="datetime-local"
                    value={proposalForm.startsAt}
                    onChange={(e) => setProposalForm((prev) => ({ ...prev, startsAt: e.target.value }))}
                    required
                  />
                  <input type="datetime-local" value={proposalForm.endsAt} onChange={(e) => setProposalForm((prev) => ({ ...prev, endsAt: e.target.value }))} />
                  <button type="submit" disabled={submitting}>{submitting ? "Отправка..." : "Отправить заявку"}</button>
                </form>
              ) : null}
            </section>

            <section className="calendar-card">
              <h2>Мои заявки</h2>
              {loading ? <p>Загрузка...</p> : null}
              {!loading && myProposals.length === 0 ? <p>Вы пока не отправляли заявок.</p> : null}
              {myProposals.map((proposal) => (
                <article key={proposal.id} className="proposal-item">
                  <strong>{proposal.title}</strong>
                  <small>{new Date(proposal.startsAt).toLocaleString("ru-RU")}</small>
                  <small>Статус: {proposal.status}</small>
                  {proposal.reviewComment ? <small>Комментарий: {proposal.reviewComment}</small> : null}
                </article>
              ))}
            </section>
          </>
        )}
      </aside>
    </main>
  );
}
