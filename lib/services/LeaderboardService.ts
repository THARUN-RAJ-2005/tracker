import { SolveRepository, LeaderboardEntry, WeeklyEntry } from "./SolveRepository";
import { MEMBERS } from "@/students_list";

export interface FullLeaderboard { todayBoard: LeaderboardEntry[]; weeklyBoard: WeeklyEntry[]; }

export class LeaderboardService {
  constructor(private readonly repo: SolveRepository) {}

  async getAll(todayStr: string, weekStart: string, weekEnd: string): Promise<FullLeaderboard> {
    const [tr, wr] = await Promise.all([
      this.repo.getTodayBoard(todayStr),
      this.repo.getWeeklyBoard(weekStart, weekEnd),
    ]);
    const tm = new Map(tr.map((r) => [r.username, r.solve_count]));
    const wm = new Map(wr.map((r) => [r.username, r.total_solves]));
    const todayBoard = MEMBERS
      .map((u) => ({ username: u, solve_count: tm.get(u) ?? 0 }))
      .sort((a, b) => b.solve_count - a.solve_count)
      .slice(0, 20);
    const weeklyBoard = MEMBERS
      .map((u) => ({ username: u, total_solves: wm.get(u) ?? 0 }))
      .sort((a, b) => b.total_solves - a.total_solves)
      .slice(0, 20);
    return { todayBoard, weeklyBoard };
  }
}
