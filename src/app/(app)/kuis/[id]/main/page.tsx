import { notFound, redirect } from 'next/navigation';
import { withTenant } from '@/lib/db';
import { guardPage } from '@/lib/rbac/guard';
import { isUuid } from '@/lib/action-runner';
import { ClassPlay, type PlayQuestion } from '@/components/quiz/class-play';

export default async function MainBarengPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await guardPage('quiz:manage');
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const d = await withTenant(ctx.schoolId, async (q) => {
    const quiz = (await q.query<{ title: string }>('SELECT title FROM quizzes WHERE id = $1 AND owner_id = $2', [id, ctx.userId])).rows[0];
    if (!quiz) return null;
    const questions = (await q.query<PlayQuestion>(
      `SELECT body, options, correct_index AS "correctIndex", time_limit AS "timeLimit"
         FROM quiz_questions WHERE quiz_id = $1 ORDER BY position`, [id])).rows;
    return { title: quiz.title, questions };
  });
  if (!d) notFound();
  if (d.questions.length === 0) redirect(`/kuis/${id}?err=${encodeURIComponent('Tambahkan minimal satu soal dulu')}`);

  return <ClassPlay quizId={id} title={d.title} questions={d.questions} />;
}
