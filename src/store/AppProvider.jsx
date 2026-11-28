/* ============================================================
   Yagona holat ombori: Context + useReducer + localStorage.
   Har o'zgarishdan keyin ma'lumot brauzerda saqlanadi.
   ============================================================ */

import { createContext, useContext, useEffect, useReducer } from "react";
import { defaultDB } from "../data/seed.js";
import { DAYS, HOURS, normName, uid } from "../lib/helpers.js";
import { generateSchedule } from "../lib/scheduler.js";
import { DEFAULT_TEACHER_CODE } from "../lib/auth.js";

export const STORAGE_KEY = "smartmaktab.v2";

/* Seed versiyasi: namunaviy testlar faqat versiya oshganda bir marta
   qo'shiladi/sinxronlanadi — o'chirilgan testlar qayta tirilmaydi. */
const SEED_VERSION = 2;

/* Navigatsiya rejasi versiyasi: reja (xonalar joylashuvi) o'zgarganda
   oshiriladi — saqlangan eski reja o'rniga yangisi olinadi. */
const NAV_VERSION = 24;

/* Kutubxona versiyasi: katalogga yangi namunaviy kitoblar qo'shilganda
   oshiriladi — saqlangan katalogga yetishmayotgan nomlar qo'shiladi. */
const LIB_VERSION = 2;

/* O'qituvchi paroli versiyasi: parol o'zgarganda oshiriladi — eski
   saqlangan parol o'rniga yangi standart parol qo'yiladi. */
const TEACHER_CODE_VERSION = 1;

const AppContext = createContext(null);

/* Eski saqlangan ma'lumotni yangi seed bilan uyg'unlashtirish:
   sinflar ro'yxati o'zgargan bo'lsa jadval eskirgan hisoblanadi va
   tozalanadi, yetishmayotgan namunaviy testlar esa qo'shiladi. */
function normalize(saved) {
  const seed = defaultDB();
  let next = saved;

  const sameClasses =
    Array.isArray(saved.school.classes) &&
    saved.school.classes.length === seed.school.classes.length &&
    saved.school.classes.every((c, i) => c.id === seed.school.classes[i].id);

  if (!sameClasses) {
    next = {
      ...next,
      school: { ...next.school, classes: seed.school.classes, schedule: [], stats: null },
      journal: [],
    };
  }

  const list = Array.isArray(next.tests) ? next.tests : [];
  const seedMeta = next.meta && typeof next.meta === "object" ? next.meta : {};
  const seeded = seedMeta.seedVersion === SEED_VERSION;

  if (!seeded) {
    const seedById = new Map(seed.tests.map((t) => [t.id, t]));
    const known = new Set(list.map((t) => t.id));
    let testsChanged = false;

    // Namunaviy testlarni seed bilan sinxronlash: nom, fan va yangi savollar
    const merged = list.map((t) => {
      const fresh = seedById.get(t.id);
      if (!fresh) return t;

      const current = Array.isArray(t.questions) ? t.questions : [];
      const questionIds = new Set(current.map((q) => q.id));
      const extraQuestions = fresh.questions.filter((q) => !questionIds.has(q.id));
      const metaChanged = fresh.title !== t.title || fresh.subject !== t.subject;

      if (!metaChanged && !extraQuestions.length) return t;

      testsChanged = true;
      return {
        ...t,
        title: fresh.title,
        subject: fresh.subject,
        questions: extraQuestions.length ? [...current, ...extraQuestions] : current,
      };
    });

    // Yetishmayotgan namunaviy testlarni qo'shish
    const missing = seed.tests.filter((t) => !known.has(t.id));
    if (missing.length) {
      testsChanged = true;
      merged.push(...missing);
    }

    if (testsChanged) next = { ...next, tests: merged };
  }

  /* Jadval bo'sh bo'lsa yoki eskirgan bo'lsa avtomatik tuzamiz:
     • birinchi ochilishda jadval hali tuzilmagan bo'ladi;
     • kuniga 6 soatga o'tilganda (eski 7 soatlik jadval);
     • 5–11-sinflar 6 kunga o'tganda (eski jadvalda shanba yo'q).
     Jadval tuzilgan paytdagi kun va soat soni `stats`da saqlanadi — shuning uchun
     qo'lda almashtirilgan darslar har safar qayta tuzilib ketmaydi. */
  const schedule = Array.isArray(next.school.schedule) ? next.school.schedule : [];
  const stats = next.school.stats;
  const stale = !stats || stats.days !== DAYS.length || stats.hours !== HOURS;
  if (schedule.length === 0 || schedule.some((x) => x.hour >= HOURS) || stale) {
    const res = generateSchedule(next);
    next = {
      ...next,
      school: {
        ...next.school,
        schedule: res.ok ? res.schedule : [],
        stats: res.ok ? res.stats : null,
      },
    };
  }

  const students =
    Array.isArray(next.school.students) && next.school.students.length
      ? next.school.students
      : seed.school.students;

  /* Jurnal bir marta namunaviy yozuvlar bilan to'ldiriladi;
     foydalanuvchi ularni o'chirsa, qayta tiklanmaydi. */
  const meta = next.meta && typeof next.meta === "object" ? next.meta : {};

  /* Evakuatsiya sxemasi bo'yicha chizilgan yangi reja eski saqlangan
     koordinatalar ustiga yoziladi. */
  if (meta.navVersion !== NAV_VERSION) {
    next = { ...next, nav: seed.nav };
  }

  /* Katalogga yangi kitoblar qo'shiladi: mavjud yozuvlar (berilgan kitoblar,
     navbatlar) o'zgartirilmaydi, faqat yetishmayotgan nomlar qo'shiladi. */
  if (meta.libraryVersion !== LIB_VERSION) {
    const lib = next.library && typeof next.library === "object" ? next.library : {};
    const savedBooks = Array.isArray(lib.books) ? lib.books : [];
    const known = new Set(savedBooks.map((b) => b.id));
    const missing = seed.library.books.filter((b) => !known.has(b.id));
    next = { ...next, library: { ...lib, books: [...savedBooks, ...missing] } };
  }

  let journal = Array.isArray(next.journal) ? next.journal : [];
  if (!meta.journalSeeded && journal.length === 0) journal = seed.journal;

  /* Testlar bo'sh qolganda (masalan, o'quvchi profili'da testlar ni o'chirganda)
     avtomatik qayta to'ldiriladi — seed versiyasi oshgani sari faqat yangi
     namunaviy itemlar qo'shiladi, eski tayyorlar qayta yaratilmaydi. */
  let tests = Array.isArray(next.tests) ? next.tests : [];
  if (tests.length === 0 || meta.seedVersion !== SEED_VERSION) {
    tests = normalizeTests(tests, seed);
  }

  next = {
    ...next,
    school: { ...next.school, students },
    journal,
    tests,
    meta: {
      ...meta,
      journalSeeded: true,
      seedVersion: SEED_VERSION,
      navVersion: NAV_VERSION,
      libraryVersion: LIB_VERSION,
      teacherCode:
        meta.codeVersion === TEACHER_CODE_VERSION
          ? meta.teacherCode || DEFAULT_TEACHER_CODE
          : DEFAULT_TEACHER_CODE,
      codeVersion: TEACHER_CODE_VERSION,
    },
    library: normalizeLibrary(next.library),
  };
  return next;
}

/* Testlar: eski tests royxati seed bilan sinxronlanadi — nom/fan o'zgarganda
   yangilandi va yangi savollar qo'shildi, testlar qo'shildi/yoki sealed qilinganda
   tozalandi. Seed versiyasi yo'q yoki o'zgarganda qayta ishga tushiriladi. */
function normalizeTests(saved, seed) {
  const seedById = new Map(seed.tests.map((t) => [t.id, t]));
  const byId = new Map(saved.map((t) => [t.id, t]));
  const merged = seed.tests.map((fresh) => {
    const current = byId.get(fresh.id);
    if (!current) return fresh;
    const currentQuestions = Array.isArray(current.questions) ? current.questions : [];
    const questionIds = new Set(currentQuestions.map((q) => q.id));
    const extra = fresh.questions.filter((q) => !questionIds.has(q.id));
    const metaChanged = fresh.title !== current.title || fresh.subject !== current.subject;
    if (!metaChanged && !extra.length && currentQuestions.length) return current;
    return {
      ...fresh,
      questions: extra.length ? [...currentQuestions, ...extra] : currentQuestions,
    };
  });
  return merged;
}

/* Kutubxona: o'quvchilar daftori va navbatlarni yangi formatga keltirish */
function normalizeLibrary(lib) {
  const source = lib && typeof lib === "object" ? lib : { books: [] };
  const borrowers = Array.isArray(source.borrowers) ? [...source.borrowers] : [];
  const byKey = new Map(borrowers.map((b) => [normName(b.name), b]));

  function ensure(name) {
    const key = normName(name);
    if (!key) return null;
    if (byKey.has(key)) return byKey.get(key);
    const fresh = { id: uid("br"), name: String(name).trim().replace(/\s+/g, " ") };
    borrowers.push(fresh);
    byKey.set(key, fresh);
    return fresh;
  }

  const books = (Array.isArray(source.books) ? source.books : []).map((b) => ({
    ...b,
    reservations: Array.isArray(b.reservations) ? b.reservations : [],
    loans: (Array.isArray(b.loans) ? b.loans : []).map((l) => {
      if (l.borrowerId) return l;
      const br = ensure(l.borrower);
      return { ...l, borrowerId: br ? br.id : "" };
    }),
  }));

  return { ...source, books, borrowers };
}

function loadDB() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.school && parsed.library && parsed.nav) return normalize(parsed);
    }
  } catch (e) {
    console.warn("Saqlangan ma'lumotni o'qib bo'lmadi:", e);
  }
  return normalize(defaultDB());
}

function reducer(state, action) {
  switch (action.type) {
    case "setSchedule":
      return {
        ...state,
        school: { ...state.school, schedule: action.schedule, stats: action.stats },
      };

    case "addTest":
      return { ...state, tests: [...state.tests, action.test] };

    case "addQuestion":
      return {
        ...state,
        tests: state.tests.map((t) =>
          t.id === action.testId ? { ...t, questions: [...t.questions, action.question] } : t
        ),
      };

    case "addQuestions":
      return {
        ...state,
        tests: state.tests.map((t) =>
          t.id === action.testId
            ? { ...t, questions: [...t.questions, ...action.questions] }
            : t
        ),
      };

    case "updateTest":
      return {
        ...state,
        tests: state.tests.map((t) => (t.id === action.testId ? { ...t, ...action.patch } : t)),
      };

    case "deleteTest":
      return {
        ...state,
        tests: state.tests.filter((t) => t.id !== action.testId),
        attempts: state.attempts.filter((a) => a.testId !== action.testId),
      };

    case "updateQuestion":
      return {
        ...state,
        tests: state.tests.map((t) =>
          t.id === action.testId
            ? {
                ...t,
                questions: t.questions.map((q) =>
                  q.id === action.questionId ? { ...q, ...action.patch } : q
                ),
              }
            : t
        ),
      };

    case "deleteQuestion":
      return {
        ...state,
        tests: state.tests.map((t) =>
          t.id === action.testId
            ? { ...t, questions: t.questions.filter((q) => q.id !== action.questionId) }
            : t
        ),
      };

    case "addAttempt":
      return { ...state, attempts: [action.attempt, ...state.attempts] };

    case "saveJournal": {
      const entry = action.entry;
      const same = (e) =>
        e.date === entry.date && e.classId === entry.classId && e.hour === entry.hour;
      const exists = state.journal.some(same);
      return {
        ...state,
        journal: exists
          ? state.journal.map((e) => (same(e) ? { ...entry, id: e.id } : e))
          : [entry, ...state.journal],
      };
    }

    case "issueBook":
      return {
        ...state,
        library: {
          ...state.library,
          books: state.library.books.map((b) =>
            b.id === action.bookId
              ? {
                  ...b,
                  loans: [...b.loans, action.loan],
                  reservations: b.reservations.filter(
                    (r) => r.borrowerId !== action.loan.borrowerId
                  ),
                }
              : b
          ),
        },
      };

    case "addBorrower":
      if (
        state.library.borrowers.some(
          (b) => normName(b.name) === normName(action.borrower.name)
        )
      ) {
        return state;
      }
      return {
        ...state,
        library: {
          ...state.library,
          borrowers: [...state.library.borrowers, action.borrower],
        },
      };

    case "reserveBook":
      return {
        ...state,
        library: {
          ...state.library,
          books: state.library.books.map((b) =>
            b.id === action.bookId
              ? { ...b, reservations: [...b.reservations, action.reservation] }
              : b
          ),
        },
      };

    case "cancelReservation":
      return {
        ...state,
        library: {
          ...state.library,
          books: state.library.books.map((b) =>
            b.id === action.bookId
              ? {
                  ...b,
                  reservations: b.reservations.filter((r) => r.id !== action.reservationId),
                }
              : b
          ),
        },
      };

    case "returnBook":
      return {
        ...state,
        library: {
          ...state.library,
          books: state.library.books.map((b) =>
            b.id === action.bookId
              ? { ...b, loans: b.loans.filter((l) => l.id !== action.loanId) }
              : b
          ),
        },
      };

    case "addBook":
      return {
        ...state,
        library: { ...state.library, books: [...state.library.books, action.book] },
      };

    case "updateBook":
      return {
        ...state,
        library: {
          ...state.library,
          books: state.library.books.map((b) =>
            b.id === action.bookId ? { ...b, ...action.patch } : b
          ),
        },
      };

    default:
      return state;
  }
}

export function AppProvider({ children }) {
  const [db, dispatch] = useReducer(reducer, undefined, loadDB);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch (e) {
      console.warn("Saqlashda xatolik yuz berdi:", e);
    }
  }, [db]);

  return <AppContext.Provider value={{ db, dispatch }}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp faqat AppProvider ichida ishlatiladi");
  return ctx;
}
