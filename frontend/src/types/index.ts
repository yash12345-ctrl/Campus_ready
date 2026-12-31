export interface User {
  id?: string;
  reg_no: string;
  display_name: string;
  email?: string | null;
  phone?: string | null;
  college?: string | null;
  year?: number | null;
  section?: string | null;
  avatar_url?: string | null;
  role: 'student' | 'faculty';
  must_change_password?: boolean;
  is_admin?: boolean;
  class_id?: number | null;
  created_at?: string;
  last_login_at?: string | null;
  class?: { code: string; name: string } | null;
}

export interface Progress {
  xp: number;
  completed: string[];
  attempts: number;
  streak: number;
  best_streak: number;
  last_active_date?: string;
}

export interface DailyWeekDay {
  date: string;
  label: string;
  completed: boolean;
  isToday: boolean;
}

export interface DailyStatus {
  date: string;
  questionId: string;
  completedToday: boolean;
  bonusXp: number;
  streak: number;
  bestStreak: number;
  weekHistory: DailyWeekDay[];
}

export interface Question {
  id: string;
  title: string;
  type: 'mcq' | 'code';
  topic: string;
  level: number;
  xp: number;
  preview?: string;
  statement?: string;
  q?: string;
  code?: string;
  options?: string[];
  starter?: string;
  samples?: { in: string; out: string }[];
  hint?: string;
  explain?: string;
  interview?: boolean;
  langs?: string[];
  custom?: boolean;
  class_id?: number | null;
  slug?: string;
  db_id?: number;
}

export interface Topic {
  id: string;
  name: string;
  icon: string;
  track?: string;
  notes?: string[];
}

export interface Track {
  id: string;
  name: string;
  icon: string;
  blurb?: string;
}

export interface Exam {
  id: number;
  title: string;
  instructions?: string;
  opens_at: string;
  closes_at: string;
  duration_min: number;
  status?: string;
  score?: number;
  max_score?: number;
  submitted_at?: string;
  config?: any;
}

export interface LeaderboardEntry {
  rank: number;
  reg_no: string;
  name: string;
  xp: number;
  solved: number;
  streak: number;
  online: boolean;
}
