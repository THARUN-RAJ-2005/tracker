import type { NextApiRequest, NextApiResponse } from "next";
import { getIronSession } from "iron-session";
import { sessionOptions, SessionData } from "../../lib/session";
import { setupDb } from "../../lib/db";
import { SolveRepository } from "../../lib/services/SolveRepository";
import { MEMBERS } from "@/students_list";
import { getWeekBounds, toDateStr } from "../../lib/services/DateUtils";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getIronSession<SessionData>(req, res, sessionOptions);
  if (!session.user) return res.status(401).json({ error: "Unauthorized" });

  try {
    await setupDb();
    const type   = (req.query.type as string) || "today";
    const page   = Math.max(0, parseInt((req.query.page as string) ?? "0", 10));
    const search = ((req.query.search as string) ?? "").toLowerCase().trim();
    const now    = new Date();
    const todayStr = toDateStr(now);
    const { start: weekStart, end: weekEnd } = getWeekBounds(now);
    const repo   = new SolveRepository();

    if (type === "today") {
      const result = await repo.getTodayBoardPaged(todayStr, page);
      if (page === 0) {
        const existing = new Set(result.rows.map((r) => r.username));
        for (const m of MEMBERS) if (!existing.has(m)) result.rows.push({ username: m, solve_count: 0 });
        result.rows.sort((a, b) => b.solve_count - a.solve_count);
        result.rows = result.rows.slice(0, 20);
      }
      const rows = search ? result.rows.filter((r) => r.username.toLowerCase().includes(search)) : result.rows;
      return res.status(200).json({ ...result, rows, todayStr });
    }

    if (type === "week") {
      const result = await repo.getWeeklyBoardPaged(weekStart, weekEnd, page);
      if (page === 0) {
        const existing = new Set(result.rows.map((r) => r.username));
        for (const m of MEMBERS) if (!existing.has(m)) result.rows.push({ username: m, total_solves: 0 });
        result.rows.sort((a, b) => b.total_solves - a.total_solves);
        result.rows = result.rows.slice(0, 20);
      }
      const rows = search ? result.rows.filter((r) => r.username.toLowerCase().includes(search)) : result.rows;
      return res.status(200).json({ ...result, rows, weekStart, weekEnd });
    }

    return res.status(400).json({ error: "type must be today or week" });
  } catch (err) {
    console.error("[leaderboard]", err);
    return res.status(500).json({ error: err instanceof Error ? err.message : "Internal server error" });
  }
}
