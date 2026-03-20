import { useRouter } from "next/router";
import { useState, useEffect, useCallback, useRef } from "react";
import Head from "next/head";
import { MEMBER_DISPLAY } from "@/students_list";

// ── Types ─────────────────────────────────────────────────────────────────────
interface LeaderboardEntry  { username: string; solve_count: number; }
interface WeeklyEntry       { username: string; total_solves: number; }
interface DailyBreakdownRow { username: string; date: string; solve_count: number; }
interface SyncResult { username: string; todayCount: number; backfilledDates: string[]; status:"ok"|"error"; error?:string; }
interface ApiData {
  todayStr:string; weekStart:string; weekEnd:string; members:string[];
  todayLeaderboard:LeaderboardEntry[]; weeklyLeaderboard:WeeklyEntry[]; nextRefreshMs:number;
}
interface BatchEvent {
  batchIndex:number; totalBatches:number;
  batchResults:SyncResult[];
  todayLeaderboard:LeaderboardEntry[]; weeklyLeaderboard:WeeklyEntry[];
  todayStr:string; weekStart:string; weekEnd:string; members:string[];
}
interface HistoryPage { rows:DailyBreakdownRow[]; page:number; hasMore:boolean; total:number; startDate:string; endDate:string; }

// ── Helpers ───────────────────────────────────────────────────────────────────
const DN = MEMBER_DISPLAY as Record<string,string>;
const EMOJIS = ["🥇","🥈","🥉"];
function dn(u:string){ return DN[u]||u; }
function fmt(d:string){ return new Date(d+"T00:00:00Z").toLocaleDateString("en-IN",{weekday:"short",month:"short",day:"numeric",timeZone:"UTC"}); }
function sc(n:number){ return n===0?"#ef4444":n<=2?"#f97316":n<=4?"#eab308":n<=7?"#84cc16":"#22c55e"; }
function sbg(n:number){ return n===0?"rgba(239,68,68,.09)":n<=2?"rgba(249,115,22,.09)":n<=4?"rgba(234,179,8,.09)":n<=7?"rgba(132,204,22,.09)":"rgba(34,197,94,.09)"; }
function sbd(n:number){ return n===0?"rgba(239,68,68,.28)":n<=2?"rgba(249,115,22,.28)":n<=4?"rgba(234,179,8,.28)":n<=7?"rgba(132,204,22,.28)":"rgba(34,197,94,.28)"; }
function hue(v:number,max:number){ return `hsl(${Math.round((v/Math.max(max,1))*120)},80%,50%)`; }
function cs(v:number):React.CSSProperties{
  if(v===0) return {background:"var(--bg)",color:"var(--border)"};
  return {background:sbg(v),color:sc(v),border:`1px solid ${sbd(v)}`,fontWeight:v>=5?700:400};
}

// ── Sub-components ────────────────────────────────────────────────────────────
function Bar({value,max}:{value:number;max:number}){
  return <div className="bar-track"><div className="bar-fill" style={{width:`${max>0?(value/max)*100:0}%`,background:hue(value,max)}}/></div>;
}
function Badge({count}:{count:number}){
  return <span className="solve-badge" style={{color:sc(count),background:sbg(count),border:`1px solid ${sbd(count)}`}}>{count}</span>;
}

// ── Animated Leaderboard Row ──────────────────────────────────────────────────
// Tracks previous rank/count to animate position changes
interface RowProps {
  entry: LeaderboardEntry | WeeklyEntry;
  rank: number;
  prevRank: number | null;
  justUpdated: boolean;
  max: number;
  type: "today" | "week";
}

function AnimatedRow({ entry, rank, prevRank, justUpdated, max, type }: RowProps) {
  const count = type === "today"
    ? (entry as LeaderboardEntry).solve_count
    : (entry as WeeklyEntry).total_solves;

  const rankChange = prevRank !== null ? prevRank - rank : 0; // positive = moved up
  const rankClass = rankChange > 0 ? "rank-up" : rankChange < 0 ? "rank-down" : "";

  return (
    <div
      className={`board-row ${rank===1?"row-gold":rank===2?"row-silver":rank===3?"row-bronze":""} ${justUpdated?"row-flash":""} ${rankClass}`}
    >
      <span className="rank-col">
        <span className="rank-emoji">{rank<=3?EMOJIS[rank-1]:`#${rank}`}</span>
        {rankChange!==0&&(
          <span className={`rank-delta ${rankChange>0?"delta-up":"delta-down"}`}>
            {rankChange>0?`↑${rankChange}`:`↓${Math.abs(rankChange)}`}
          </span>
        )}
      </span>
      <span className="uc">
        <span className="us">{dn(entry.username)}</span>
        <span className="ul">{entry.username}</span>
      </span>
      <span className="cc"><Badge count={count}/><span className="cl">solved</span></span>
      <span className="bc"><Bar value={count} max={max}/></span>
    </div>
  );
}

// ── BoardSection with live animation ─────────────────────────────────────────
function BoardSection({type,rows,prevRows,updatedUsernames,loadMore,hasMore,loadingMore,search,setSearch}:
  {type:"today"|"week";rows:(LeaderboardEntry|WeeklyEntry)[];prevRows:(LeaderboardEntry|WeeklyEntry)[];
   updatedUsernames:Set<string>;loadMore:()=>void;hasMore:boolean;loadingMore:boolean;
   search:string;setSearch:(s:string)=>void;}){
  const max = Math.max(1, ...rows.map((r) => type==="today"?(r as LeaderboardEntry).solve_count:(r as WeeklyEntry).total_solves));
  const prevRankMap = new Map(prevRows.map((r,i)=>[r.username, i+1]));

  const displayed = search
    ? rows.filter((r)=>r.username.toLowerCase().includes(search.toLowerCase())||dn(r.username).toLowerCase().includes(search.toLowerCase()))
    : rows;

  return(
    <div>
      <div className="board-search-wrap">
        <div className="board-search">
          <span className="si-icon">⌕</span>
          <input className="si-input" placeholder="Search by name or username…" value={search} onChange={(e)=>setSearch(e.target.value)}/>
          {search&&<button className="si-clear" onClick={()=>setSearch("")}>✕</button>}
        </div>
        <span className="board-count">{displayed.length} of {rows.length}</span>
      </div>

      <section className="board">
        <div className="board-hdr">
          <span>RANK</span><span>CODER</span><span>{type==="today"?"TODAY":"WEEKLY"}</span><span>PROGRESS</span>
        </div>
        {displayed.map((u,i)=>(
          <AnimatedRow
            key={u.username}
            entry={u}
            rank={i+1}
            prevRank={prevRankMap.get(u.username)??null}
            justUpdated={updatedUsernames.has(u.username)}
            max={max}
            type={type}
          />
        ))}
        {displayed.length===0&&<p className="no-data">No results for "{search}"</p>}
      </section>

      {(hasMore||loadingMore)&&!search&&(
        <div className="lmr">
          {loadingMore
            ?<span className="load-status"><span className="mini-spin"/>Loading…</span>
            :<button className="lm-btn" onClick={loadMore}>↓ LOAD MORE 20</button>}
        </div>
      )}
    </div>
  );
}

// ── History Tab ───────────────────────────────────────────────────────────────
function HistoryTab({members,weekStart,weekEnd}:{members:string[];weekStart:string;weekEnd:string;}){
  const [allRows,setAllRows]     = useState<DailyBreakdownRow[]>([]);
  const [page,setPage]           = useState(0);
  const [hasMore,setHasMore]     = useState(false);
  const [total,setTotal]         = useState(0);
  const [loading,setLoading]     = useState(false);
  const [error,setError]         = useState<string|null>(null);
  const [search,setSearch]       = useState("");
  const [exporting,setExporting] = useState<"csv"|"pdf"|null>(null);
  const loadedRef                = useRef(false);

  const loadPage=useCallback(async(pageNum:number,reset=false)=>{
    setLoading(true);setError(null);
    try{
      const res=await fetch(`/api/history?page=${pageNum}&start=${weekStart}&end=${weekEnd}`);
      if(!res.ok) throw new Error(`Error ${res.status}`);
      const data:HistoryPage=await res.json();
      setAllRows(prev=>reset?data.rows:[...prev,...data.rows]);
      setPage(data.page);setHasMore(data.hasMore);setTotal(data.total);
    }catch(e){setError(e instanceof Error?e.message:"Failed");}
    finally{setLoading(false);}
  },[weekStart,weekEnd]);

  useEffect(()=>{
    if(!loadedRef.current){loadedRef.current=true;loadPage(0,true);}
  },[loadPage]);

  const filtered=search?allRows.filter((r)=>r.username.toLowerCase().includes(search.toLowerCase())||dn(r.username).toLowerCase().includes(search.toLowerCase())):allRows;
  const dateSet=new Set<string>();
  for(const r of filtered) dateSet.add(r.date);
  const days=[...dateSet].sort((a,b)=>a.localeCompare(b));
  const matMap:Record<string,number>={};
  for(const r of filtered) matMap[`${r.username}__${r.date}`]=r.solve_count;
  const memberRows=(search?[...new Set(filtered.map((r)=>r.username))]:members)
    .map((m)=>({m,total:days.reduce((s,d)=>s+(matMap[`${m}__${d}`]||0),0)}))
    .sort((a,b)=>b.total-a.total);

  async function exportCsv(){
    setExporting("csv");
    try{
      const res=await fetch(`/api/history?export=csv&start=${weekStart}&end=${weekEnd}${search?`&search=${encodeURIComponent(search)}`:""}`);
      const blob=await res.blob();
      const a=document.createElement("a");
      a.href=URL.createObjectURL(blob);a.download=`lc-history-${weekStart}-${weekEnd}.csv`;a.click();
      URL.revokeObjectURL(a.href);
    }finally{setExporting(null);}
  }

  async function exportPdf(){
    setExporting("pdf");
    try{
      const res=await fetch(`/api/history?export=pdf&start=${weekStart}&end=${weekEnd}${search?`&search=${encodeURIComponent(search)}`:""}`);
      const data=await res.json();
      const rows:DailyBreakdownRow[]=data.rows;
      const dE=[...new Set(rows.map((r)=>r.date))].sort();
      const mE=[...new Set(rows.map((r)=>r.username))];
      const mMap:Record<string,number>={};
      for(const r of rows) mMap[`${r.username}__${r.date}`]=r.solve_count;
      const sorted=mE.map((m)=>({m,tot:dE.reduce((s,d)=>s+(mMap[`${m}__${d}`]||0),0)})).sort((a,b)=>b.tot-a.tot);
      const win=window.open("","_blank");
      if(!win) return;
      win.document.write(`<html><head><title>LC History</title>
        <style>body{font-family:monospace;font-size:11px;padding:16px;}table{border-collapse:collapse;width:100%;}
        th,td{border:1px solid #ccc;padding:4px 6px;text-align:center;}th{background:#f0f0f0;}.nm{text-align:left;white-space:nowrap;}.z{color:#ccc;}</style>
        </head><body><h2>LeetCode History: ${weekStart} → ${weekEnd}</h2>
        <table><thead><tr><th class="nm">Name</th>${dE.map((d)=>`<th>${d}</th>`).join("")}<th>Total</th></tr></thead>
        <tbody>${sorted.map(({m,tot})=>`<tr><td class="nm">${dn(m)}</td>${dE.map((d)=>{const v=mMap[`${m}__${d}`]||0;return`<td class="${v===0?"z":""}">${v||"·"}</td>`;}).join("")}<td><b>${tot}</b></td></tr>`).join("")}
        </tbody></table></body></html>`);
      win.document.close();win.print();
    }finally{setExporting(null);}
  }

  return(
    <section className="hist-section">
      <div className="hist-toolbar">
        <div className="hist-search">
          <span className="si-icon">⌕</span>
          <input className="si-input" placeholder="Search…" value={search} onChange={(e)=>setSearch(e.target.value)}/>
          {search&&<button className="si-clear" onClick={()=>setSearch("")}>✕</button>}
        </div>
        <div className="hist-right">
          <span className="hist-count"><strong>{filtered.length}</strong>/{total} · <strong>{days.length}</strong> dates</span>
          <div className="legend-row">
            {[{l:"0",n:0},{l:"1–2",n:1},{l:"3–4",n:3},{l:"5–7",n:5},{l:"8+",n:8}].map(({l,n})=>(
              <span key={l} className="h-pill" style={{color:sc(n),background:sbg(n),border:`1px solid ${sbd(n)}`}}>{l}</span>
            ))}
          </div>
          <div className="export-btns">
            <button className="exp-btn csv-btn" onClick={exportCsv} disabled={!!exporting}>{exporting==="csv"?"…":"⬇ CSV"}</button>
            <button className="exp-btn pdf-btn" onClick={exportPdf} disabled={!!exporting}>{exporting==="pdf"?"…":"⬇ PDF"}</button>
          </div>
        </div>
      </div>
      {error&&<p className="h-err">⚠ {error}</p>}
      {days.length===0&&!loading?<p className="no-data">{search?"No results.":"No history yet."}</p>:(
        <>
          <div className="mat-outer">
            <table className="mat">
              <thead>
                <tr>
                  <th className="th-sticky th-name">CODER</th>
                  {days.map((d)=><th key={d} className="th-date">{fmt(d)}</th>)}
                  <th className="th-sticky-right th-total">TOTAL</th>
                </tr>
              </thead>
              <tbody>
                {memberRows.map(({m,total})=>(
                  <tr key={m}>
                    <td className="td-sticky mat-name">{dn(m)}</td>
                    {days.map((d)=>{const v=matMap[`${m}__${d}`]||0;return<td key={d} className="mat-cell" style={cs(v)}>{v>0?v:"·"}</td>;})}
                    <td className="td-sticky-right mat-total" style={{color:sc(Math.min(total,8)),fontWeight:700}}>{total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="lmr">
            {loading?<span className="load-status"><span className="mini-spin"/>Loading…</span>
              :hasMore&&!search?<button className="lm-btn" onClick={()=>loadPage(page+1)}>↓ LOAD MORE <span className="lm-hint">({total-allRows.length} left)</span></button>
              :<span className="load-done">✓ {total} records loaded</span>}
          </div>
        </>
      )}
      {loading&&allRows.length===0&&<div className="h-loading"><span className="mini-spin"/>Fetching records…</div>}
    </section>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function Home(){
  const router = useRouter();
  const [data, setData]                           = useState<ApiData|null>(null);
  const [todayRows, setTodayRows]                 = useState<LeaderboardEntry[]>([]);
  const [weekRows, setWeekRows]                   = useState<WeeklyEntry[]>([]);
  const [prevTodayRows, setPrevTodayRows]         = useState<LeaderboardEntry[]>([]);
  const [prevWeekRows, setPrevWeekRows]           = useState<WeeklyEntry[]>([]);
  const [updatedToday, setUpdatedToday]           = useState<Set<string>>(new Set());
  const [updatedWeek, setUpdatedWeek]             = useState<Set<string>>(new Set());
  const [loading, setLoading]                     = useState(true);
  const [streamProgress, setStreamProgress]       = useState<{done:number;total:number}|null>(null);
  const [streamDone, setStreamDone]               = useState(false);
  const [error, setError]                         = useState<string|null>(null);
  const [lastRefresh, setLastRefresh]             = useState<string|null>(null);
  const [tab, setTab]                             = useState<"today"|"week"|"history">("today");
  const [authChecked, setAuthChecked]             = useState(false);
  const [isAdmin, setIsAdmin]                     = useState(false);
  const [nextMs, setNextMs]                       = useState<number|null>(null);
  const [todayHasMore, setTodayHasMore]           = useState(false);
  const [weekHasMore, setWeekHasMore]             = useState(false);
  const [loadingMoreToday, setLoadingMoreToday]   = useState(false);
  const [loadingMoreWeek, setLoadingMoreWeek]     = useState(false);
  const [todayPage, setTodayPage]                 = useState(0);
  const [weekPage, setWeekPage]                   = useState(0);
  const [searchToday, setSearchToday]             = useState("");
  const [searchWeek, setSearchWeek]               = useState("");
  const timerRef  = useRef<ReturnType<typeof setTimeout>|null>(null);
  const cdRef     = useRef<ReturnType<typeof setInterval>|null>(null);
  const esRef     = useRef<EventSource|null>(null);

  // ── Flash animation — clear after 2s
  function flashUpdated(usernames: string[], setter: (s:Set<string>)=>void) {
    setter(new Set(usernames));
    setTimeout(() => setter(new Set()), 2000);
  }

  // ── Step 1: Load from DB immediately ─────────────────────────────────────
  const loadFromDb = useCallback(async () => {
    try {
      const res = await fetch("/api/sync");
      if (res.status === 401) { router.replace("/login"); return; }
      if (!res.ok) throw new Error(`Error ${res.status}`);
      const json: ApiData = await res.json();
      setData(json);
      setTodayRows(json.todayLeaderboard);
      setWeekRows(json.weeklyLeaderboard);
      setPrevTodayRows(json.todayLeaderboard);
      setPrevWeekRows(json.weeklyLeaderboard);
      setTodayHasMore(json.todayLeaderboard.length >= 20);
      setWeekHasMore(json.weeklyLeaderboard.length >= 20);
      setLastRefresh(new Date().toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit"}));
      const ms = json.nextRefreshMs ?? 20*60*1000;
      setNextMs(ms);
      if (cdRef.current) clearInterval(cdRef.current);
      let rem = ms;
      cdRef.current = setInterval(()=>{rem-=1000;if(rem<=0){clearInterval(cdRef.current!);setNextMs(null);}else setNextMs(rem);},1000);
    } catch(e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, [router]);

  // ── Step 2: Open SSE stream — batched parallel syncing ───────────────────
  const openStream = useCallback(() => {
    if (esRef.current) esRef.current.close();
    setStreamDone(false);
    setStreamProgress(null);

    const es = new EventSource("/api/sync/stream");
    esRef.current = es;

    es.addEventListener("batch", (e) => {
      const payload: BatchEvent = JSON.parse(e.data);
      setStreamProgress({ done: payload.batchIndex + 1, total: payload.totalBatches });

      // Animate: save old ranks, set new data
      setPrevTodayRows((prev) => prev.length ? prev : payload.todayLeaderboard);
      setPrevWeekRows((prev) => prev.length ? prev : payload.weeklyLeaderboard);

      const updatedNames = payload.batchResults
        .filter((r) => r.status === "ok")
        .map((r) => r.username);

      setTodayRows(payload.todayLeaderboard);
      setWeekRows(payload.weeklyLeaderboard);
      setTodayHasMore(payload.todayLeaderboard.length >= 20);
      setWeekHasMore(payload.weeklyLeaderboard.length >= 20);

      flashUpdated(updatedNames, setUpdatedToday);
      flashUpdated(updatedNames, setUpdatedWeek);

      setLastRefresh(new Date().toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit"}));

      // Update prevRanks after animation window
      setTimeout(()=>{
        setPrevTodayRows(payload.todayLeaderboard);
        setPrevWeekRows(payload.weeklyLeaderboard);
      }, 2200);
    });

    es.addEventListener("complete", () => {
      setStreamDone(true);
      setStreamProgress(null);
      es.close();
      esRef.current = null;

      // Schedule next auto-refresh
      const ms = 20 * 60 * 1000;
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => { loadFromDb(); openStream(); }, ms);
    });

    es.addEventListener("error", () => {
      es.close();
      esRef.current = null;
      setStreamDone(true);
    });
  }, [loadFromDb]);

  // ── Auth + boot ───────────────────────────────────────────────────────────
  useEffect(() => {
    fetch("/api/auth/me").then((r)=>r.json()).then((d)=>{
      if (!d.loggedIn) { router.replace("/login"); return; }
      setAuthChecked(true);
      setIsAdmin(d.user?.isAdmin || false);
      loadFromDb().then(() => openStream());
    }).catch(() => router.replace("/login"));

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (cdRef.current) clearInterval(cdRef.current);
      if (esRef.current) esRef.current.close();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Manual refresh ────────────────────────────────────────────────────────
  function manualRefresh() {
    if (esRef.current) { esRef.current.close(); esRef.current = null; }
    setLoading(true);
    setStreamDone(false);
    loadFromDb().then(() => openStream());
  }

  // ── Load more (boards) ────────────────────────────────────────────────────
  async function loadMoreToday() {
    setLoadingMoreToday(true);
    try {
      const next = todayPage + 1;
      const res  = await fetch(`/api/leaderboard?type=today&page=${next}`);
      if (!res.ok) return;
      const d = await res.json();
      setTodayRows(prev => [...prev, ...d.rows]);
      setTodayPage(next);
      setTodayHasMore(d.hasMore);
    } finally { setLoadingMoreToday(false); }
  }

  async function loadMoreWeek() {
    setLoadingMoreWeek(true);
    try {
      const next = weekPage + 1;
      const res  = await fetch(`/api/leaderboard?type=week&page=${next}`);
      if (!res.ok) return;
      const d = await res.json();
      setWeekRows(prev => [...prev, ...d.rows]);
      setWeekPage(next);
      setWeekHasMore(d.hasMore);
    } finally { setLoadingMoreWeek(false); }
  }

  function fmtCd(ms:number){const m=Math.floor(ms/60000),s=Math.floor((ms%60000)/1000);return`${m}:${String(s).padStart(2,"0")}`;}

  if (!authChecked) return (
    <div style={{display:"flex",alignItems:"center",justifyContent:"center",minHeight:"100vh",background:"#0a0c0f"}}>
      <div style={{width:32,height:32,border:"2px solid #2a2d35",borderTopColor:"#00e5a0",borderRadius:"50%",animation:"spin .8s linear infinite"}}/>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );

  const streamPct = streamProgress ? Math.round((streamProgress.done / streamProgress.total) * 100) : 0;

  return (
    <>
      <Head>
        <title>LeetCode Progress Tracker</title>
        <meta name="viewport" content="width=device-width, initial-scale=1"/>
        <link href="https://fonts.googleapis.com/css2?family=Space+Mono:wght@400;700&family=Syne:wght@400;600;800&display=swap" rel="stylesheet"/>
      </Head>
      <div className="root">
        <div className="scanlines"/>

        {/* ── Header ── */}
        <header className="header">
          <div className="hl">
            <span className="lb">[</span><span className="lt">LC</span><span className="lb">]</span>
            <span className="title">Progress Tracker</span>
          </div>
          <div className="hr">
            {nextMs && <span className="cd-badge">↻ {fmtCd(nextMs)}</span>}
            {lastRefresh && <span className="last-ref">UPDATED {lastRefresh}</span>}
            <button className={`refresh-btn${loading?" loading":""}`} onClick={manualRefresh} disabled={loading}>
              {loading ? "LOADING…" : "↻ REFRESH"}
            </button>
            {isAdmin && <button className="admin-btn" onClick={()=>router.push("/admin")}>⚙ ADMIN</button>}
            <button className="logout-btn" onClick={async()=>{await fetch("/api/auth/logout",{method:"POST"});router.replace("/login");}}>LOGOUT</button>
          </div>
        </header>

        {/* ── Sync progress bar ── */}
        {streamProgress && (
          <div className="sync-progress-wrap">
            <div className="sync-progress-inner">
              <div className="sync-progress-bar" style={{width:`${streamPct}%`}}/>
            </div>
            <span className="sync-progress-label">
              Syncing batch {streamProgress.done}/{streamProgress.total} ({streamPct}%)…
            </span>
          </div>
        )}
        {streamDone && !streamProgress && (
          <div className="sync-done-bar">✓ All profiles synced</div>
        )}

        {error && <div className="error-bar">⚠ {error}</div>}

        {/* ── Initial loading spinner ── */}
        {loading && (
          <div className="loading-screen">
            <div className="li">
              <div className="spinner"/>
              <p>Loading leaderboard…</p>
              <p className="ls">Reading from database · instant</p>
            </div>
          </div>
        )}

        {/* ── Main content ── */}
        {!loading && data && (
          <main className="main">
            <div className="date-badge">
              <span className="dl">TODAY</span><span className="dv">{fmt(data.todayStr)}</span>
              <span className="ds">·</span>
              <span className="dl">WEEK</span><span className="dv">{fmt(data.weekStart)} → {fmt(data.weekEnd)}</span>
            </div>

            <div className="legend">
              <span className="ll">SCALE</span>
              {[{l:"0",n:0},{l:"1–2",n:1},{l:"3–4",n:3},{l:"5–7",n:5},{l:"8+",n:8}].map(({l,n})=>(
                <span key={l} className="lp" style={{color:sc(n),background:sbg(n),border:`1px solid ${sbd(n)}`}}>{l}</span>
              ))}
              <span className="legend-anim-note">↑↓ live rank changes</span>
            </div>

            <div className="tabs">
              {(["today","week","history"] as const).map((t)=>(
                <button key={t} className={`tab${tab===t?" tab-active":""}`} onClick={()=>setTab(t)}>
                  {t==="today"?"TODAY'S BOARD":t==="week"?"WEEKLY BOARD":"FULL HISTORY"}
                </button>
              ))}
            </div>

            {tab==="today" && (
              <BoardSection type="today" rows={todayRows} prevRows={prevTodayRows}
                updatedUsernames={updatedToday} loadMore={loadMoreToday}
                hasMore={todayHasMore} loadingMore={loadingMoreToday}
                search={searchToday} setSearch={setSearchToday}/>
            )}
            {tab==="week" && (
              <BoardSection type="week" rows={weekRows} prevRows={prevWeekRows}
                updatedUsernames={updatedWeek} loadMore={loadMoreWeek}
                hasMore={weekHasMore} loadingMore={loadingMoreWeek}
                search={searchWeek} setSearch={setSearchWeek}/>
            )}
            {tab==="history" && data && (
              <HistoryTab members={data.members} weekStart={data.weekStart} weekEnd={data.weekEnd}/>
            )}
          </main>
        )}
      </div>

      <style jsx global>{`
        *,*::before,*::after{box-sizing:border-box;margin:0;padding:0;}
        :root{--bg:#0a0c0f;--surface:#111318;--surface2:#191c22;--border:#2a2d35;--text:#e2e8f0;--dim:#6b7280;--accent:#00e5a0;--accent2:#00b8d4;--gold:#f59e0b;--silver:#94a3b8;--bronze:#c2845f;--danger:#ef4444;--mono:'Space Mono',monospace;--sans:'Syne',sans-serif;}
        body{background:var(--bg);color:var(--text);font-family:var(--mono);min-height:100vh;overflow-x:hidden;}
        .root{position:relative;min-height:100vh;}
        .scanlines{pointer-events:none;position:fixed;inset:0;z-index:100;background:repeating-linear-gradient(0deg,transparent,transparent 2px,rgba(0,0,0,.03) 2px,rgba(0,0,0,.03) 4px);}
        @keyframes spin{to{transform:rotate(360deg);}}
        @keyframes flash-row{0%,100%{background:inherit;}20%{background:rgba(0,229,160,.15);}60%{background:rgba(0,229,160,.07);}}
        @keyframes slide-up{from{transform:translateY(4px);opacity:.7;}to{transform:none;opacity:1;}}
        @keyframes slide-down{from{transform:translateY(-4px);opacity:.7;}to{transform:none;opacity:1;}}
        @keyframes pulse-badge{0%,100%{transform:scale(1);}50%{transform:scale(1.18);}}

        /* Sync progress bar */
        .sync-progress-wrap{background:var(--surface);border-bottom:1px solid var(--border);padding:.4rem 2rem;display:flex;align-items:center;gap:1rem;}
        .sync-progress-inner{flex:1;max-width:260px;height:4px;background:var(--border);border-radius:2px;overflow:hidden;}
        .sync-progress-bar{height:100%;background:linear-gradient(90deg,var(--accent2),var(--accent));border-radius:2px;transition:width .4s ease;}
        .sync-progress-label{font-size:.6rem;color:var(--dim);letter-spacing:.06em;}
        .sync-done-bar{background:rgba(0,229,160,.06);border-bottom:1px solid rgba(0,229,160,.15);color:var(--accent);padding:.35rem 2rem;font-size:.65rem;letter-spacing:.06em;}

        /* Header */
        .header{display:flex;align-items:center;justify-content:space-between;padding:1rem 2rem;border-bottom:1px solid var(--border);background:var(--surface);position:sticky;top:0;z-index:50;flex-wrap:wrap;gap:.5rem;}
        .hl{display:flex;align-items:center;gap:.5rem;}
        .lb{color:var(--accent);font-size:1.4rem;font-weight:700;}
        .lt{color:var(--accent);font-size:1.1rem;font-weight:700;}
        .title{font-family:var(--sans);font-size:1.1rem;font-weight:800;letter-spacing:.05em;margin-left:.4rem;}
        .hr{display:flex;align-items:center;gap:.8rem;flex-wrap:wrap;}
        .last-ref{font-size:.65rem;color:var(--dim);letter-spacing:.08em;}
        .cd-badge{font-size:.62rem;color:var(--accent2);background:rgba(0,184,212,.08);border:1px solid rgba(0,184,212,.2);padding:.15rem .5rem;letter-spacing:.06em;}
        .refresh-btn{background:transparent;border:1px solid var(--accent);color:var(--accent);font-family:var(--mono);font-size:.7rem;padding:.4rem 1rem;cursor:pointer;letter-spacing:.1em;transition:all .2s;}
        .refresh-btn:hover:not(:disabled){background:var(--accent);color:var(--bg);}
        .refresh-btn.loading{opacity:.6;cursor:not-allowed;border-color:var(--dim);color:var(--dim);}
        .admin-btn{background:transparent;border:1px solid var(--accent2);color:var(--accent2);font-family:var(--mono);font-size:.7rem;padding:.4rem 1rem;cursor:pointer;letter-spacing:.1em;transition:all .2s;}
        .admin-btn:hover{background:var(--accent2);color:var(--bg);}
        .logout-btn{background:transparent;border:1px solid var(--border);color:var(--dim);font-family:var(--mono);font-size:.7rem;padding:.4rem 1rem;cursor:pointer;letter-spacing:.1em;transition:all .2s;}
        .logout-btn:hover{border-color:var(--danger);color:var(--danger);}

        .error-bar{background:rgba(239,68,68,.1);border-bottom:1px solid rgba(239,68,68,.3);color:var(--danger);padding:.6rem 2rem;font-size:.8rem;}
        .loading-screen{display:flex;align-items:center;justify-content:center;min-height:60vh;}
        .li{text-align:center;}
        .spinner{width:40px;height:40px;border:2px solid var(--border);border-top-color:var(--accent);border-radius:50%;animation:spin .8s linear infinite;margin:0 auto 1.2rem;}
        .li p{color:var(--accent);font-size:.85rem;}
        .ls{color:var(--dim);font-size:.7rem;margin-top:.3rem;}

        .main{max-width:980px;margin:0 auto;padding:2rem 1.5rem;}
        .date-badge{display:flex;align-items:center;gap:.6rem;margin-bottom:1rem;font-size:.72rem;flex-wrap:wrap;}
        .dl{color:var(--accent2);letter-spacing:.12em;}
        .dv{color:var(--text);}
        .ds{color:var(--border);}
        .legend{display:flex;align-items:center;gap:.4rem;margin-bottom:1.5rem;flex-wrap:wrap;}
        .ll{font-size:.58rem;color:var(--dim);letter-spacing:.1em;margin-right:.2rem;}
        .lp{font-size:.65rem;font-weight:700;padding:.2rem .55rem;border-radius:2px;}
        .legend-anim-note{font-size:.58rem;color:var(--dim);margin-left:.5rem;letter-spacing:.04em;}

        .tabs{display:flex;border-bottom:1px solid var(--border);margin-bottom:1.5rem;}
        .tab{background:transparent;border:none;border-bottom:2px solid transparent;color:var(--dim);font-family:var(--mono);font-size:.7rem;letter-spacing:.1em;padding:.6rem 1.2rem;cursor:pointer;transition:all .15s;}
        .tab:hover{color:var(--text);}
        .tab-active{color:var(--accent);border-bottom-color:var(--accent);}

        /* Board */
        .board-search-wrap{display:flex;align-items:center;justify-content:space-between;gap:.8rem;padding:.6rem 0 .8rem;flex-wrap:wrap;}
        .board-search{display:flex;align-items:center;gap:.6rem;background:var(--surface2);border:1px solid var(--border);padding:.5rem .9rem;flex:1;max-width:400px;transition:border-color .2s;}
        .board-search:focus-within{border-color:var(--accent);}
        .si-icon{color:var(--dim);font-size:1.1rem;line-height:1;}
        .si-input{flex:1;background:transparent;border:none;outline:none;color:var(--text);font-family:var(--mono);font-size:.82rem;}
        .si-input::placeholder{color:var(--border);}
        .si-clear{background:transparent;border:none;color:var(--dim);cursor:pointer;font-size:.8rem;padding:0 .2rem;}
        .si-clear:hover{color:var(--danger);}
        .board-count{font-size:.62rem;color:var(--dim);}

        .board{display:flex;flex-direction:column;border:1px solid var(--border);}
        .board-hdr{display:grid;grid-template-columns:5.5rem 1fr 8rem 1fr;gap:1rem;padding:.6rem 1.2rem;background:var(--surface2);font-size:.62rem;letter-spacing:.12em;color:var(--dim);border-bottom:1px solid var(--border);}
        .board-row{display:grid;grid-template-columns:5.5rem 1fr 8rem 1fr;gap:1rem;align-items:center;padding:.85rem 1.2rem;border-bottom:1px solid var(--border);transition:background .3s;}
        .board-row:last-child{border-bottom:none;}
        .board-row:hover{background:var(--surface2);}
        .row-gold{background:rgba(245,158,11,.04);}
        .row-silver{background:rgba(148,163,184,.03);}
        .row-bronze{background:rgba(194,132,95,.03);}

        /* Flash animation when a row is updated */
        .row-flash{animation:flash-row 2s ease;}
        /* Slide animations for rank changes */
        .rank-up{animation:slide-up .5s ease;}
        .rank-down{animation:slide-down .5s ease;}

        .rank-col{display:flex;align-items:center;gap:.35rem;flex-wrap:wrap;}
        .rank-emoji{font-size:1.1rem;}
        .rank-delta{font-size:.58rem;font-weight:700;padding:.1rem .3rem;border-radius:2px;}
        .delta-up{color:#22c55e;background:rgba(34,197,94,.12);}
        .delta-down{color:#ef4444;background:rgba(239,68,68,.12);}

        .uc{display:flex;flex-direction:column;}
        .us{font-family:var(--sans);font-weight:600;font-size:.95rem;}
        .ul{font-size:.6rem;color:var(--dim);margin-top:1px;}
        .cc{display:flex;align-items:center;gap:.5rem;}
        .solve-badge{font-size:1rem;font-weight:700;padding:.15rem .5rem;border-radius:3px;min-width:2.2rem;text-align:center;transition:all .4s ease;}
        .row-flash .solve-badge{animation:pulse-badge .4s ease;}
        .cl{font-size:.6rem;color:var(--dim);}
        .bc{display:flex;align-items:center;}
        .bar-track{width:100%;height:7px;background:var(--surface2);border-radius:4px;overflow:hidden;}
        .bar-fill{height:100%;border-radius:4px;transition:width .8s ease,background .8s ease;}

        /* History */
        .hist-section{display:flex;flex-direction:column;gap:1rem;}
        .hist-toolbar{display:flex;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;gap:.8rem;padding:.8rem 1rem;background:var(--surface2);border:1px solid var(--border);}
        .hist-search{display:flex;align-items:center;gap:.6rem;background:var(--surface);border:1px solid var(--border);padding:.5rem .9rem;flex:1;min-width:180px;transition:border-color .2s;}
        .hist-search:focus-within{border-color:var(--accent);}
        .hist-right{display:flex;align-items:center;gap:.8rem;flex-wrap:wrap;}
        .hist-count{font-size:.65rem;color:var(--dim);}
        .hist-count strong{color:var(--text);}
        .legend-row{display:flex;gap:.3rem;}
        .h-pill{font-size:.62rem;font-weight:700;padding:.18rem .45rem;border-radius:2px;}
        .export-btns{display:flex;gap:.4rem;}
        .exp-btn{background:transparent;font-family:var(--mono);font-size:.65rem;font-weight:700;letter-spacing:.08em;padding:.35rem .8rem;cursor:pointer;transition:all .2s;border-radius:2px;}
        .exp-btn:disabled{opacity:.5;cursor:not-allowed;}
        .csv-btn{border:1px solid rgba(0,229,160,.4);color:var(--accent);}
        .csv-btn:hover:not(:disabled){background:rgba(0,229,160,.1);}
        .pdf-btn{border:1px solid rgba(0,184,212,.4);color:var(--accent2);}
        .pdf-btn:hover:not(:disabled){background:rgba(0,184,212,.1);}
        .h-err{color:var(--danger);font-size:.75rem;padding:.5rem;background:rgba(239,68,68,.08);border:1px solid rgba(239,68,68,.2);}
        .h-loading{display:flex;align-items:center;gap:.6rem;padding:1.5rem;color:var(--dim);font-size:.75rem;}
        .mat-outer{overflow-x:auto;border:1px solid var(--border);}
        .mat{border-collapse:collapse;font-size:.72rem;width:max-content;min-width:100%;}
        .mat th,.mat td{padding:.5rem .65rem;text-align:center;border:1px solid var(--border);white-space:nowrap;}
        .th-sticky,.td-sticky{position:sticky;left:0;z-index:2;background:var(--surface2);}
        .th-sticky-right,.td-sticky-right{position:sticky;right:0;z-index:2;background:var(--surface2);}
        .th-name{text-align:left;color:var(--dim);font-size:.6rem;letter-spacing:.08em;min-width:160px;}
        .th-date{background:var(--surface2);color:var(--dim);font-size:.58rem;min-width:82px;}
        .th-total{color:var(--dim);font-size:.6rem;min-width:58px;}
        .mat-name{text-align:left;font-family:var(--sans);font-weight:600;color:var(--text);min-width:160px;background:var(--surface);}
        .mat-cell{transition:background .2s;min-width:82px;}
        .mat-total{font-weight:700;min-width:58px;background:var(--surface);}
        .no-data{color:var(--dim);font-size:.8rem;padding:2rem;text-align:center;}

        .lmr{display:flex;align-items:center;justify-content:center;padding:1rem;border-top:1px solid var(--border);}
        .lm-btn{background:transparent;border:1px solid var(--border);color:var(--text);font-family:var(--mono);font-size:.7rem;letter-spacing:.1em;padding:.55rem 1.5rem;cursor:pointer;transition:all .2s;}
        .lm-btn:hover{border-color:var(--accent);color:var(--accent);}
        .lm-hint{color:var(--dim);font-size:.62rem;margin-left:.4rem;}
        .load-status{display:flex;align-items:center;gap:.5rem;font-size:.7rem;color:var(--dim);}
        .load-done{font-size:.68rem;color:var(--accent);letter-spacing:.06em;}
        .mini-spin{display:inline-block;width:14px;height:14px;border:1.5px solid var(--border);border-top-color:var(--accent);border-radius:50%;animation:spin .7s linear infinite;flex-shrink:0;}

        @media(max-width:600px){
          .header{padding:.8rem 1rem;}
          .title{font-size:.85rem;}
          .main{padding:1rem;}
          .board-hdr,.board-row{grid-template-columns:4rem 1fr 5rem;}
          .board-hdr span:last-child,.board-row .bc{display:none;}
        }
      `}</style>
    </>
  );
}
