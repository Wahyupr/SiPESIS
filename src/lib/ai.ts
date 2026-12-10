import 'server-only';
import type { QuestionType } from './questions';

// Endpoint berformat Anthropic Messages API: Claude API langsung, atau gateway yang kompatibel (AI_BASE_URL).
const BASE_URL = (process.env.AI_BASE_URL || 'https://api.anthropic.com/v1').replace(/\/+$/, '');
const MODEL = process.env.AI_MODEL || 'claude-opus-5-5';

/** AI aktif hanya bila AI_API_KEY diisi. */
export const aiEnabled = () => !!process.env.AI_API_KEY;

/**
 * Minta AI menyusun soal. Bentuk keluaran dipaksa lewat tool (JSON), tetapi tetap harus divalidasi
 * pemanggil (cleanGenerated). Yang dikirim hanya mapel, tingkat, jenis, jumlah, dan topik: tanpa data siswa.
 */
export async function generateQuestionsAI(p: {
  subject: string; grade: number; level: string; type: QuestionType; count: number; topic: string; optionCount: number;
}): Promise<unknown> {
  const mc = p.type === 'pilihan_ganda';
  const item = mc
    ? {
        type: 'object',
        properties: {
          pertanyaan: { type: 'string' },
          pilihan: { type: 'array', items: { type: 'string' }, description: `Tepat ${p.optionCount} pilihan, tanpa huruf A/B/C di depannya` },
          jawaban_benar: { type: 'integer', description: 'Indeks pilihan yang benar, mulai 0' },
          pembahasan: { type: 'string', description: 'Pembahasan singkat mengapa jawaban itu benar' },
        },
        required: ['pertanyaan', 'pilihan', 'jawaban_benar', 'pembahasan'],
      }
    : {
        type: 'object',
        properties: {
          pertanyaan: { type: 'string' },
          kunci_jawaban: { type: 'string', description: 'Kunci jawaban atau pedoman penskoran singkat' },
        },
        required: ['pertanyaan', 'kunci_jawaban'],
      };

  const key = process.env.AI_API_KEY ?? '';
  const res = await fetch(`${BASE_URL}/messages`, {
    method: 'POST',
    // x-api-key untuk Claude API; Authorization untuk gateway yang memakai bearer token.
    headers: { 'x-api-key': key, authorization: `Bearer ${key}`, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 16000,
      system:
        'Anda penyusun soal untuk guru di Indonesia. Tulis soal sesuai Kurikulum Merdeka untuk jenjang dan kelas yang diminta, ' +
        'dalam Bahasa Indonesia yang baku (soal mapel bahasa asing boleh memakai bahasa itu). Soal harus akurat, jelas, ' +
        'tidak ambigu, dan tidak saling mengulang. Soal pilihan ganda hanya punya satu jawaban benar dan posisi jawaban benar diacak.',
      tools: [{
        name: 'simpan_soal',
        description: 'Simpan soal yang sudah disusun ke bank soal.',
        input_schema: { type: 'object', properties: { soal: { type: 'array', items: item } }, required: ['soal'] },
      }],
      tool_choice: { type: 'tool', name: 'simpan_soal' },
      messages: [{
        role: 'user',
        content:
          `Buat ${p.count} soal ${mc ? `pilihan ganda (${p.optionCount} pilihan)` : 'esai'} untuk mata pelajaran ${p.subject}, ` +
          `kelas ${p.grade} ${p.level === 'MTS' ? 'MTs' : p.level}.${p.topic ? ` Topik/materi: ${p.topic}.` : ''}`,
      }],
    }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) throw new Error(`AI ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = (await res.json()) as {
    content?: { type: string; input?: { soal?: unknown } }[];
    choices?: { message?: { tool_calls?: { function?: { arguments?: string } }[] } }[];
  };
  const anthropic = data.content?.find((b) => b.type === 'tool_use')?.input?.soal;
  if (anthropic !== undefined) return anthropic;
  // Sebagian gateway membalas dalam bentuk OpenAI (tool_calls berisi JSON string).
  const args = data.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments;
  return args ? (JSON.parse(args) as { soal?: unknown }).soal : undefined;
}
