/* ============================================================
   Bosh sahifa — maktab pasporti, «Bugun» rejimi, jonli
   ko'rsatkichlar, modul kartalari va boshlash yo'riqnomasi.
   ============================================================ */

import { useEffect, useMemo, useState } from "react";
import { useApp } from "../store/AppProvider.jsx";
import { useToast } from "../components/Toast.jsx";
import { findConflicts, generateSchedule } from "../lib/scheduler.js";
import {
  DAYS,
  LESSON_SLOTS,
  classDays,
  fmtDate,
  minutesOfDay,
  overdueOf,
  todayISO,
} from "../lib/helpers.js";

const STEPS = [
  {
    title: "Jadvalni tuzing",
    text: "«Dars jadvali» bo'limida tugmani bosing — dastur 11 sinf uchun haftalik jadvalni o'zi tuzadi.",
    teacherOnly: true,
  },
  {
    title: "Test o'tkazing",
    text: "Har bir fandan 15 savolli test bor. O'quvchi ismini yozib, 5 daqiqada yechish mumkin.",
    studentsOnly: true,
  },
  {
    title: "Yo'lni toping",
    text: "«Navigatsiya»da qayerdan va qayerga ketishni tanlang — eng qisqa yo'l chiziladi.",
  },
  {
    title: "Jurnalni yuriting",
    text: "«Jurnal»da sinf va darsni tanlab, davomat va baholarni belgilang — statistika o'zi hisoblanadi.",
    teacherOnly: true,
  },
  {
    title: "Kitob bering",
    text: "«Kutubxona»da o'quvchiga kitob bering; qaytarish muddati va kechikishlar kuzatiladi.",
  },
];

export default function Dashboard({ onGo, isTeacher = false, profile = null }) {
  const { db, dispatch } = useApp();
  const toast = useToast();
  const [building, setBuilding] = useState(false);

  /* «Jadvalni tuzish» tugmasi: jadval yo'q bo'lsa darhol tuziladi */
  function handleScheduleCta() {
    if (!isTeacher) {
      onGo("schedule");
      return;
    }
    setBuilding(true);
    setTimeout(() => {
      const res = generateSchedule(db);
      setBuilding(false);
      if (!res.ok) {
        toast(res.message);
        return;
      }
      dispatch({ type: "setSchedule", schedule: res.schedule, stats: res.stats });
      toast("Jadval tuzildi: " + res.lessons + " dars · " + res.ms + " ms");
      onGo("schedule");
    }, 30);
  }

  const [now, setNow] = useState(() => new Date());
  const [todayClass, setTodayClass] = useState("");

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(id);
  }, []);

  /* O'quvchi «Bugun» blokida ham faqat o'z sinfini ko'radi */
  const classOptions =
    !isTeacher && profile?.classId
      ? db.school.classes.filter((c) => c.id === profile.classId)
      : db.school.classes;
  const todayClassId = classOptions.some((c) => c.id === todayClass)
    ? todayClass
    : classOptions[0]?.id || "";

  /* «Bugun» rejimi: hozirgi va keyingi dars */
  const today = useMemo(() => {
    const subjects = new Map(db.school.subjects.map((s) => [s.id, s]));
    const teachers = new Map(db.school.teachers.map((t) => [t.id, t]));
    const rooms = new Map(db.school.rooms.map((r) => [r.id, r]));

    const weekday = now.getDay() - 1; // 0 — dushanba, -1 — yakshanba
    const cls = db.school.classes.find((c) => c.id === todayClassId) || null;
    /* 1–4-sinflar shanba kuni o'qimaydi */
    const dayOff = weekday < 0 || weekday >= classDays(cls).length;
    const minutes = now.getHours() * 60 + now.getMinutes();
    const slotOf = (h) => LESSON_SLOTS[h] || LESSON_SLOTS[LESSON_SLOTS.length - 1];

    const lessons = db.school.schedule
      .filter((x) => x.classId === todayClassId && !dayOff && x.day === weekday)
      .sort((a, b) => a.hour - b.hour)
      .map((x) => {
        const slot = slotOf(x.hour);
        return {
          ...x,
          subject: subjects.get(x.subjectId)?.name || "?",
          teacher: teachers.get(x.teacherId)?.name || "—",
          room: rooms.get(x.roomId)?.name || "—",
          slot,
          start: minutesOfDay(slot.start),
          end: minutesOfDay(slot.end),
        };
      });

    const current = lessons.find((l) => minutes >= l.start && minutes < l.end) || null;
    const next = lessons.find((l) => l.start > minutes) || null;

    return { weekday, dayOff, minutes, lessons, current, next };
  }, [db.school, todayClassId, now]);

  const data = useMemo(() => {
    const lessons = db.school.schedule.length;
    const conflicts = lessons ? findConflicts(db.school.schedule).length : 0;
    const attempts = db.attempts.length;
    const avg = attempts
      ? Math.round(
          (db.attempts.reduce((s, a) => s + a.correct / a.total, 0) / attempts) * 100
        )
      : null;

    const loaned = db.library.books.reduce((s, b) => s + b.loans.length, 0);
    const overdue = db.library.books.reduce((s, b) => s + overdueOf(b), 0);
    const copies = db.library.books.reduce((s, b) => s + b.copies, 0);
    const navPoints = db.nav.nodes.filter((n) => n.kind !== "corridor").length;
    const tests = db.tests.length;
    const questions = db.tests.reduce((s, t) => s + t.questions.length, 0);

    const journal = db.journal || [];
    const todayMarks = journal
      .filter((e) => e.date === todayISO())
      .flatMap((e) => Object.values(e.marks || {}));
    const came = todayMarks.filter((m) => m.attendance !== "absent").length;
    const attendance = todayMarks.length ? Math.round((came / todayMarks.length) * 100) : null;

    return {
      lessons,
      conflicts,
      attempts,
      avg,
      loaned,
      overdue,
      copies,
      navPoints,
      navLinks: db.nav.edges.length,
      tests,
      questions,
      classes: db.school.classes.length,
      teachers: db.school.teachers.length,
      rooms: db.school.rooms.length,
      subjects: db.school.subjects.length,
      books: db.library.books.length,
      journal: journal.length,
      attendance,
    };
  }, [db]);

  /* Hero ko'rsatkichlari: o'quvchi o'z sinfi bo'yicha, o'qituvchi butun maktab bo'yicha */
  const facts = useMemo(() => {
    const classId = profile?.classId;
    if (isTeacher || !classId) {
      return [
        { value: data.classes, label: "sinf" },
        { value: data.teachers, label: "o'qituvchi" },
        { value: data.rooms, label: "xona" },
        { value: data.subjects, label: "fan" },
      ];
    }

    /* Sinfning o'z ko'rsatkichlari: o'quvchilar, baholar, davomat va haftalik darslar.
       Bu qiymatlar har bir sinf uchun har xil bo'ladi. */
    const students = (db.school.students || []).filter((s) => s.classId === classId).length;
    const lessons = db.school.schedule.filter((x) => x.classId === classId);
    const marks = (db.journal || [])
      .filter((e) => e.classId === classId)
      .flatMap((e) => Object.values(e.marks || {}));
    const grades = marks.map((m) => Number(m.grade)).filter((g) => g >= 2 && g <= 5);
    const avg = grades.length ? grades.reduce((a, b) => a + b, 0) / grades.length : null;
    const came = marks.filter((m) => m.attendance !== "absent").length;
    const attendance = marks.length ? Math.round((came / marks.length) * 100) : null;

    return [
      { value: students, label: "o'quvchi" },
      { value: avg !== null ? avg.toFixed(1).replace(".", ",") : "—", label: "o'rtacha baho" },
      { value: attendance !== null ? attendance + "%" : "—", label: "davomat" },
      { value: lessons.length || "—", label: "haftalik dars" },
    ];
  }, [data, db.school, db.journal, isTeacher, profile?.classId]);

  const stats = [
    {
      label: "Dars jadvali",
      value: data.lessons ? data.lessons + " ta dars" : "—",
      tone: data.lessons ? (data.conflicts ? " is-danger" : " is-ok") : "",
    },
    {
      label: "Elektron jurnal",
      value: data.journal ? data.journal + " yozuv" : "—",
      teacherOnly: true,
      tone:
        data.attendance !== null && data.attendance < 80
          ? " is-danger"
          : data.attendance !== null
          ? " is-ok"
          : "",
    },
    {
      label: "Test natijalari",
      value: data.avg !== null ? data.avg + "%" : "—",
      studentsOnly: true,
      tone: data.avg !== null && data.avg < 60 ? " is-danger" : data.avg !== null ? " is-ok" : "",
    },
    {
      label: "Kutubxona",
      value: data.books + " kitob",
      tone: "",
    },
    {
      label: "Muddati o'tgan",
      value: data.overdue + " ta",
      teacherOnly: true,
      tone: data.overdue ? " is-danger" : " is-ok",
    },
    {
      label: "Navigatsiya",
      value: data.navPoints + " ta joy",
      tone: "",
    },
  ];

  const modules = [
    {
      tab: "schedule",
      icon: "📅",
      title: "Dars jadvali",
      text: "Haftalik jadvalni avtomatik tuzadi va o'qituvchi, xona, sinf konfliktlarini tekshiradi.",
    },
    {
      tab: "journal",
      icon: "🗒",
      title: "Elektron jurnal",
      text: "Davomat, baholar va uy vazifasi — dars bo'yicha belgilanadi, statistika avtomatik chiqadi.",
    },
    {
      tab: "grades",
      icon: "🏅",
      title: "Baholar va reyting",
      text: "Haftalik baholar eMaktab uslubidagi kartalarda va sinf reytingi — eng yaxshi o'quvchilar bilan.",
    },
    {
      tab: "tests",
      icon: "📝",
      title: "TestLab",
      text: "Test yechish, avtomatik baholash va mavzular bo'yicha zaif joylarni aniqlash.",
      studentsOnly: true,
    },
    {
      tab: "nav",
      icon: "🧭",
      title: "Navigatsiya",
      text: "Maktab rejasida ikki nuqta orasidagi eng qisqa yo'lni Dijkstra bilan topadi.",
    },
    {
      tab: "library",
      icon: "📚",
      title: "Kutubxona",
      text: "Kitob berish, qaytarish va muddatni kuzatish — kechikkanlar qizil rangda.",
    },
  ];

  const ctaLabel = data.lessons || !isTeacher ? "📅 Jadvalni ko'rish" : "⚙ Jadvalni tuzish";

  return (
    <>
      <div className="pane-head">
        <h2>{isTeacher ? "Umumiy holat" : (profile?.className || "Sinfingiz") + " holati"}</h2>
        <p>
          {isTeacher
            ? "Oltita modul bitta platformada. Ma'lumot brauzerda saqlanadi — internet shart emas."
            : (profile?.className || "Sinfingiz") +
              " bo'yicha o'quvchilar, baholar, davomat va haftalik darslar. Ma'lumot brauzerda saqlanadi."}
        </p>
      </div>

      <section className="hero">
        <div className="hero-copy">
          <span className="hero-badge">
            {isTeacher
              ? "● Oflayn · internet shart emas"
              : "🎒 " + (profile?.className || "O'quvchi") + " · oflayn"}
          </span>
          <h2>
            {isTeacher
              ? "Maktab hayotini bitta oynada boshqaring"
              : (profile?.className || "Sinfingiz") + " hayoti bitta oynada"}
          </h2>
          <p>
            {isTeacher
              ? "Dars jadvali, elektron jurnal, baholar va reyting, ichki navigatsiya va kutubxona — bitta ilovada. Har bir modul mustaqil ishlaydi, ma'lumot esa shu brauzerda saqlanadi."
              : "Dars jadvali, baholar, testlar, kutubxona va navigatsiya — hammasi " +
                (profile?.className || "sinfingiz") +
                " uchun bir joyda. Ma'lumot shu brauzerda saqlanadi."}
          </p>
          <div className="hero-actions">
            <button
              className="btn btn-primary"
              onClick={data.lessons ? () => onGo("schedule") : handleScheduleCta}
              disabled={building}
            >
              {building ? "⏳ Jadval tuzilmoqda…" : ctaLabel}
            </button>
            {!isTeacher && (
              <button className="btn" onClick={() => onGo("tests")}>
                Testni yechish
              </button>
            )}
          </div>
        </div>

        <div className="hero-facts">
          {facts.map((f) => (
            <div className="fact" key={f.label}>
              <b>{f.value}</b>
              <span>{f.label}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="panel today">
        <div className="today-head">
          <div>
            <span className="today-kicker">Bugun</span>
            <h3>
              {today.dayOff ? "Dam olish kuni" : DAYS[today.weekday]} · {fmtDate(todayISO())}
            </h3>
          </div>

          {classOptions.length > 1 && (
            <label className="field">
              <span>Sinf</span>
              <select value={todayClassId} onChange={(e) => setTodayClass(e.target.value)}>
                {classOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {db.school.schedule.length === 0 ? (
          <p className="today-empty">
            Jadval hali tuzilmagan — «Dars jadvali»da tuzsangiz, bu yerda bugungi darslar ko'rinadi.{" "}
            <button className="btn btn-sm" onClick={handleScheduleCta} disabled={building}>
              {building
                ? "⏳ Jadval tuzilmoqda…"
                : isTeacher
                  ? "Jadvalni tuzish →"
                  : "Jadvalni ko'rish →"}
            </button>
          </p>
        ) : today.dayOff ? (
          <p className="today-empty">Bugun dars yo'q — dam olish kuni.</p>
        ) : (
          <div className="today-body">
            <div className={"today-now" + (today.current ? " is-live" : "")}>
              {today.current ? (
                <>
                  <span className="today-label">● Hozir ketmoqda</span>
                  <b>{today.current.subject}</b>
                  <span>
                    {today.current.slot.start}–{today.current.slot.end} · {today.current.room}
                  </span>
                  <span className="hint">
                    {today.current.teacher} · tugashiga {today.current.end - today.minutes} daqiqa
                  </span>
                </>
              ) : today.next ? (
                <>
                  <span className="today-label">Keyingi dars</span>
                  <b>{today.next.subject}</b>
                  <span>
                    {today.next.slot.start}–{today.next.slot.end} · {today.next.room}
                  </span>
                  <span className="hint">
                    {today.next.teacher} · boshlanishiga {today.next.start - today.minutes} daqiqa
                  </span>
                </>
              ) : (
                <>
                  <span className="today-label">Bugun</span>
                  <b>Darslar tugadi</b>
                  <span className="hint">{today.lessons.length} dars o'tildi</span>
                </>
              )}
            </div>

            <div className="today-list">
              {today.lessons.map((l) => (
                <span
                  className={"today-chip" + (today.current?.hour === l.hour ? " is-live" : "")}
                  key={l.hour}
                >
                  <i>{l.hour + 1}</i>
                  {l.subject}
                  <em>{l.slot.start}</em>
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      <div className="stat-grid">
        {stats
          .filter((s) => (isTeacher ? !s.studentsOnly : !s.teacherOnly))
          .map((s) => (
            <div className={"stat" + s.tone} key={s.label}>
              <span className="stat-value">{s.value}</span>
              <span className="stat-label">{s.label}</span>
            </div>
          ))}
      </div>

      <h3 className="section-title">Modullar</h3>
      <div className="module-grid">
        {modules
          .filter((m) => !(isTeacher && m.studentsOnly))
          .map((m) => (
          <button className="module-card" key={m.tab} onClick={() => onGo(m.tab)}>
            <span className="mc-icon">{m.icon}</span>
            <h4>{m.title}</h4>
            <p>{m.text}</p>
            <span className="mc-arrow">
              <b>→</b>
            </span>
          </button>
        ))}
      </div>

      <h3 className="section-title">Qanday boshlash kerak</h3>
      <div className="steps">
        {STEPS.filter(
          (s) => !(isTeacher && s.studentsOnly) && !(!isTeacher && s.teacherOnly)
        ).map((s, i) => (
          <div className="step" key={s.title}>
            <span className="step-num">{i + 1}</span>
            <div>
              <b>{s.title}</b>
              <span>{s.text}</span>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
