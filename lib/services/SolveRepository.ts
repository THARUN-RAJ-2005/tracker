import { dbQuery } from "../db";

export interface LeaderboardEntry  { username: string; solve_count: number; }
export interface WeeklyEntry       { username: string; total_solves: number; }
export interface DailyBreakdownRow { username: string; date: string; solve_count: number; }

const BOARD_PAGE = 20;
const HIST_PAGE  = 50;

export class SolveRepository {
  async upsert(username: string, date: string, count: number, backfilled = false): Promise<void> {
    await dbQuery(
      `INSERT INTO daily_solves (username, date, solve_count, backfilled, updated_at)
       VALUES ($1,$2,$3,$4,NOW())
       ON CONFLICT (username,date)
       DO UPDATE SET solve_count=EXCLUDED.solve_count, backfilled=EXCLUDED.backfilled, updated_at=NOW();`,
      [username, date, count, backfilled]
    );
  }

  async getExistingDates(username: string, dates: string[]): Promise<Set<string>> {
    if (!dates.length) return new Set();
    const res = await dbQuery(
      `SELECT date::text FROM daily_solves WHERE username=$1 AND date=ANY($2::date[]);`,
      [username, dates]
    );
    return new Set(res.rows.map((r) => r.date));
  }

  // ── Leaderboard — first 20 for sync response ────────────────────────────
  async getTodayBoard(date: string): Promise<LeaderboardEntry[]> {
    const res = await dbQuery(
      `SELECT username, solve_count FROM daily_solves WHERE date=$1 ORDER BY solve_count DESC LIMIT 20;`,
      [date]
    );
    return res.rows;
  }

  async getWeeklyBoard(start: string, end: string): Promise<WeeklyEntry[]> {
    const res = await dbQuery(
      `SELECT username, COALESCE(SUM(solve_count),0)::int AS total_solves
       FROM daily_solves WHERE date>=$1 AND date<=$2
       GROUP BY username ORDER BY total_solves DESC LIMIT 20;`,
      [start, end]
    );
    return res.rows;
  }

  // ── Paginated leaderboards (20/page) ────────────────────────────────────
  async getTodayBoardPaged(date: string, page: number) {
    const offset = page * BOARD_PAGE;
    const [data, cnt] = await Promise.all([
      dbQuery(
        `SELECT username, solve_count FROM daily_solves WHERE date=$1 ORDER BY solve_count DESC LIMIT $2 OFFSET $3;`,
        [date, BOARD_PAGE, offset]
      ),
      dbQuery(`SELECT COUNT(*)::int AS total FROM daily_solves WHERE date=$1;`, [date]),
    ]);
    const total = cnt.rows[0]?.total ?? 0;
    return { rows: data.rows as LeaderboardEntry[], page, hasMore: offset + BOARD_PAGE < total, total };
  }

  async getWeeklyBoardPaged(start: string, end: string, page: number) {
    const offset = page * BOARD_PAGE;
    const [data, cnt] = await Promise.all([
      dbQuery(
        `SELECT username, COALESCE(SUM(solve_count),0)::int AS total_solves
         FROM daily_solves WHERE date>=$1 AND date<=$2
         GROUP BY username ORDER BY total_solves DESC LIMIT $3 OFFSET $4;`,
        [start, end, BOARD_PAGE, offset]
      ),
      dbQuery(
        `SELECT COUNT(DISTINCT username)::int AS total FROM daily_solves WHERE date>=$1 AND date<=$2;`,
        [start, end]
      ),
    ]);
    const total = cnt.rows[0]?.total ?? 0;
    return { rows: data.rows as WeeklyEntry[], page, hasMore: offset + BOARD_PAGE < total, total };
  }

  // ── Paginated history — 50/page, sorted by solve_count DESC ─────────────
  async getDailyBreakdownPaged(start: string, end: string, page: number) {
    const offset = page * HIST_PAGE;
    const [data, cnt] = await Promise.all([
      dbQuery(
        `SELECT username, date::text, solve_count FROM daily_solves
         WHERE date>=$1 AND date<=$2 ORDER BY solve_count DESC, date DESC LIMIT $3 OFFSET $4;`,
        [start, end, HIST_PAGE, offset]
      ),
      dbQuery(`SELECT COUNT(*)::int AS total FROM daily_solves WHERE date>=$1 AND date<=$2;`, [start, end]),
    ]);
    const total = cnt.rows[0]?.total ?? 0;
    return { rows: data.rows as DailyBreakdownRow[], hasMore: offset + HIST_PAGE < total, total };
  }

  // ── Full export ──────────────────────────────────────────────────────────
  async getAllForExport(start: string, end: string): Promise<DailyBreakdownRow[]> {
    const res = await dbQuery(
      `SELECT username, date::text, solve_count FROM daily_solves
       WHERE date>=$1 AND date<=$2 ORDER BY solve_count DESC, date DESC;`,
      [start, end]
    );
    return res.rows;
  }
}
