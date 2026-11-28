/* ============================================================
   Profil — hisob ma'lumotlari, o'quvchi kirish kodi va shu yerdan
   boshqa hisob bilan kirish.
   ============================================================ */

import { useMemo } from "react";
import { useApp } from "../store/AppProvider.jsx";
import { studentCode } from "../lib/auth.js";
import { daysLeft, fineOf, fmtDate, genreIcon, hueOf, normName } from "../lib/helpers.js";
import LoginForm from "../components/LoginForm.jsx";

function fmtMoment(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("uz-UZ", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function ProfilePage({ session, onLogin, onLogout }) {
  const { db } = useApp();

  const isTeacher = session.role === "teacher";
  const student = isTeacher
    ? null
    : (db.school.students || []).find((s) => s.id === session.studentId) || null;

  const code = student ? studentCode(student) : "";
  const initial = (session.name || "?").trim().charAt(0).toUpperCase();

  /* O'quvchi qo'lidagi kitoblar (kutubxona daftori ismi bo'yicha) */
  const myBooks = useMemo(() => {
    if (isTeacher || !student) return [];
    const lib = db.library || { books: [], borrowers: [] };
    const key = normName(student.name);
    const ids = new Set(
      (lib.borrowers || [])
        .filter(
          (br) =>
            (br.studentId && br.studentId === student.id) || normName(br.name) === key
        )
        .map((br) => br.id)
    );
    const rows = [];
    (lib.books || []).forEach((book) =>
      (book.loans || []).forEach((loan) => {
        const mine =
          ids.has(loan.borrowerId) ||
          (loan.studentId && loan.studentId === student.id) ||
          (!loan.borrowerId && normName(loan.borrower || "") === key);
        if (mine) rows.push({ book, loan });
      })
    );
    return rows.sort((a, b) => a.loan.due.localeCompare(b.loan.due));
  }, [db.library, student, isTeacher]);

  return (
    <>
      <div className="pane-head">
        <h2>Profil</h2>
        <p>
          Hisobingiz ma'lumotlari, kirish kodi va hisobni almashtirish — hammasi shu
          bo'limda.
        </p>
      </div>

      <div className="profile-grid">
        <section className="panel profile-card">
          <div className="profile-id">
            <span className="profile-avatar">{initial}</span>
            <div>
              <h3>{session.name}</h3>
              <div className="profile-tags">
                <span className={isTeacher ? "chip chip-strong" : "chip is-ok"}>
                  {isTeacher ? "🧑‍🏫 O'qituvchi" : "🎒 O'quvchi"}
                </span>
                {!isTeacher && session.className && (
                  <span className="chip">{session.className}</span>
                )}
              </div>
            </div>
          </div>

          <dl className="profile-facts">
            <div className="profile-fact">
              <span>Rol</span>
              <b>{isTeacher ? "O'qituvchi" : "O'quvchi"}</b>
            </div>
            <div className="profile-fact">
              <span>{isTeacher ? "Rejim" : "Sinf"}</span>
              <b>{isTeacher ? "To'liq boshqaruv" : session.className || "—"}</b>
            </div>
            {!isTeacher && (
              <div className="profile-fact">
                <span>Kirish kodi</span>
                <b className="profile-code">{code || "—"}</b>
              </div>
            )}
            <div className="profile-fact">
              <span>Kirgan vaqt</span>
              <b>{fmtMoment(session.at)}</b>
            </div>
          </dl>

          <p className="hint">
            {isTeacher
              ? "O'qituvchi rejimida jurnal, o'quvchi kodlari va boshqa boshqaruv bo'limlari ochiladi."
              : "Namoyish rejimida kirish uchun istalgan 4 xonali kod yetarli — kod tekshirilmaydi."}
          </p>

          <div className="profile-actions">
            <button className="btn" onClick={onLogout}>
              Chiqish
            </button>
          </div>
        </section>

        <section className="panel profile-login">
          <LoginForm
            onLogin={onLogin}
            title="Boshqa hisob bilan kirish"
            subtitle="Hisobni almashtirish uchun sinf va o'quvchini tanlab, istalgan 4 xonali kodni kiriting — yoki o'qituvchi parolini yozing."
          />
        </section>
      </div>

      {!isTeacher && (
        <section className="panel profile-books">
          <div className="grades-head">
            <div>
              <h3>Mening kitoblarim</h3>
              <p className="hint">
                {myBooks.length
                  ? myBooks.length + " kitob qo'lingizda — qaytarish muddatlari bilan"
                  : "Hozircha qo'lingizda kitob yo'q. «Kutubxona» bo'limidan kitob oling."}
              </p>
            </div>
          </div>

          {myBooks.length > 0 && (
            <div className="my-books">
              {myBooks.map(({ book, loan }) => {
                const left = daysLeft(loan.due);
                return (
                  <article className="my-book" key={loan.id}>
                    <div className="cover" style={{ "--h": hueOf(book.genre) }}>
                      <span className="cover-icon" aria-hidden="true">
                        {genreIcon(book.genre)}
                      </span>
                      <span className="cover-title">{book.title}</span>
                    </div>
                    <div className="my-book-body">
                      <b>{book.title}</b>
                      <span className="author">{book.author}</span>
                      <span className="my-book-meta">
                        {fmtDate(loan.due)} gacha ·{" "}
                        {left < 0 ? Math.abs(left) + " kun kechikdi" : left + " kun qoldi"}
                      </span>
                      {left < 0 && (
                        <span className="fine">jarima {fineOf(loan)} so'm</span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}
    </>
  );
}
