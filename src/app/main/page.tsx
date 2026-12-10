import { AuthShell } from '@/components/auth-shell';
import { JoinForm } from '@/components/quiz/join-form';

export const metadata = { title: 'Gabung kuis' };

export default async function JoinPage({ searchParams }: { searchParams: Promise<{ pin?: string; x?: string }> }) {
  const { pin, x } = await searchParams;
  return (
    <AuthShell>
      <JoinForm initialPin={/^\d{6}$/.test(pin ?? '') ? pin! : ''} kicked={x === 'out'} />
    </AuthShell>
  );
}
