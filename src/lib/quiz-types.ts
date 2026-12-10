// Tipe bersama server dan klien untuk kuis langsung (tanpa 'server-only').
export type QuizStatus = 'lobby' | 'question' | 'reveal' | 'ended';

export interface HostState {
  status: QuizStatus;
  pin: string;
  title: string;
  total: number;
  questionNo: number;
  question: null | {
    body: string;
    options: string[];
    timeLimit: number;
    remainingMs: number;
    /** Hanya diisi saat tahap jawaban/selesai agar tidak terlihat di layar proyektor lebih awal. */
    correctIndex: number | null;
  };
  players: { id: string; nickname: string; score: number; answered: boolean; rank: number }[];
  answeredCount: number;
  /** Jumlah pemilih per opsi; hanya saat tahap jawaban/selesai. */
  distribution: number[] | null;
}

export interface PlayerState {
  status: QuizStatus;
  title: string;
  nickname: string;
  score: number;
  rank: number;
  playerCount: number;
  total: number;
  questionNo: number;
  question: null | { body: string; options: string[]; timeLimit: number; remainingMs: number };
  myChoice: number | null;
  result: null | { correctIndex: number; correct: boolean; points: number };
  top: { nickname: string; score: number }[];
}

export type HostAction = 'start' | 'reveal' | 'next' | 'end' | 'kick';
