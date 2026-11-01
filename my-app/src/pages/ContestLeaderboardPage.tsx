// src/pages/ContestLeaderboardPage.tsx

import { useEffect, useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
import { doc, getDoc } from "firebase/firestore"
import { db } from "../lib/firebase"
import { loadContestStandings, type ContestStandings } from "../lib/contestStandings"

type ContestPrize = {
  place: number
  prize: string
}

type ContestData = {
  id: string
  storeNumber: string
  name: string
  metric: string
  durationWeeks: number
  startDate: string
  endDate: string
  prizes: ContestPrize[]
  status: "upcoming" | "active" | "completed" | "cancelled"
}

type ContestLeaderboardPageProps = {
  activeStore: string
}

function formatDate(value: string) {
  const date = new Date(`${value}T00:00:00`)

  if (Number.isNaN(date.getTime())) {
    return value || "Not set"
  }

  return date.toLocaleDateString("en-US", {
    month: "numeric",
    day: "numeric",
    year: "2-digit",
  })
}

const BUSINESS_TIME_ZONE = "America/Denver"
const BUSINESS_START_HOUR = 7

function getTimeZoneOffset(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date)

  const values = Object.fromEntries(
    parts
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, Number(part.value)])
  )

  const zonedAsUtc = Date.UTC(
    values.year,
    values.month - 1,
    values.day,
    values.hour,
    values.minute,
    values.second
  )

  return zonedAsUtc - date.getTime()
}

function getMountainBusinessDateTime(value: string) {
  const [year, month, day] = value.split("-").map(Number)

  if (!year || !month || !day) {
    return null
  }

  const utcGuess = new Date(
    Date.UTC(year, month - 1, day, BUSINESS_START_HOUR, 0, 0)
  )

  const offset = getTimeZoneOffset(utcGuess, BUSINESS_TIME_ZONE)

  return new Date(utcGuess.getTime() - offset)
}

function addBusinessWeeks(start: Date, weeks: number) {
  const end = new Date(start)
  end.setDate(end.getDate() + weeks * 7)
  return end
}

function formatDuration(ms: number) {
  const totalMinutes = Math.max(0, Math.floor(ms / 60000))
  const days = Math.floor(totalMinutes / 1440)
  const hours = Math.floor((totalMinutes % 1440) / 60)
  const minutes = totalMinutes % 60

  if (days > 0) {
    return `${days}d ${hours}h`
  }

  if (hours > 0) {
    return `${hours}h ${minutes}m`
  }

  return `${minutes}m`
}

function getContestCountdown(contest: ContestData, now: Date) {
  if (contest.status === "cancelled") {
    return "Cancelled"
  }

  const start = getMountainBusinessDateTime(contest.startDate)

  if (!start) {
    return "Schedule not set"
  }

  const end = addBusinessWeeks(start, contest.durationWeeks)

  if (now < start) {
    return `Starts in ${formatDuration(start.getTime() - now.getTime())}`
  }

  if (now < end) {
    return `Ends in ${formatDuration(end.getTime() - now.getTime())}`
  }

  return "Finished"
}

function getMetricBadge(metric: string) {
  if (metric.includes("Review")) {
    return "border-blue-500/30 bg-blue-500/10 text-blue-600"
  }

  if (metric.includes("Rewards")) {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-600"
  }

  if (metric.includes("BADA")) {
    return "border-cyan-500/30 bg-cyan-500/10 text-cyan-600"
  }

  if (metric.includes("Score")) {
    return "border-violet-500/30 bg-violet-500/10 text-violet-600"
  }

  return "border-amber-500/30 bg-amber-500/10 text-amber-600"
}

function getEffectiveStatus(contest: ContestData, now: Date): ContestData["status"] {
  if (contest.status === "cancelled") return "cancelled"
  const start = getMountainBusinessDateTime(contest.startDate)
  if (!start) return contest.status
  const end = addBusinessWeeks(start, contest.durationWeeks)
  if (now < start) return "upcoming"
  if (now < end) return "active"
  return "completed"
}

function formatStatus(status: ContestData["status"]) {
  return status.charAt(0).toUpperCase() + status.slice(1)
}

function getStatusBadge(status: ContestData["status"]) {
  if (status === "active") {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-600"
  }

  if (status === "upcoming") {
    return "border-blue-500/30 bg-blue-500/10 text-blue-600"
  }

  if (status === "completed") {
    return "border-violet-500/30 bg-violet-500/10 text-violet-600"
  }

  return "border-red-500/30 bg-red-500/10 text-red-600"
}

export default function ContestLeaderboardPage({
  activeStore,
}: ContestLeaderboardPageProps) {
  const navigate = useNavigate()
  const { contestId } = useParams()

  const [contest, setContest] = useState<ContestData | null>(null)
  const [loading, setLoading] = useState(true)
  const [now, setNow] = useState(() => new Date())
  const [standings, setStandings] = useState<ContestStandings | null>(null)
  const [standingsLoading, setStandingsLoading] = useState(false)
  const [standingsError, setStandingsError] = useState("")

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date())
    }, 60000)

    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    let alive = true

    async function loadContest() {
      if (!contestId) {
        setLoading(false)
        return
      }

      setLoading(true)

      try {
        const contestRef = doc(db, "stores", activeStore, "contests", contestId)
        const snap = await getDoc(contestRef)

        if (!alive) return

        if (!snap.exists()) {
          setContest(null)
          return
        }

        const data = snap.data() as {
          storeNumber?: string
          name?: string
          metric?: string
          durationWeeks?: number
          startDate?: string
          endDate?: string
          prizes?: ContestPrize[]
          status?: ContestData["status"]
        }

        setContest({
          id: snap.id,
          storeNumber: data.storeNumber ?? activeStore,
          name: data.name ?? "Untitled Contest",
          metric: data.metric ?? "Contest",
          durationWeeks: data.durationWeeks ?? 1,
          startDate: data.startDate ?? "",
          endDate: data.endDate ?? "",
          prizes: Array.isArray(data.prizes) ? data.prizes : [],
          status: data.status ?? "upcoming",
        })
      } catch (error) {
        console.error("Failed to load contest:", error)

        if (!alive) return
        setContest(null)
      } finally {
        if (alive) setLoading(false)
      }
    }

    loadContest()

    return () => {
      alive = false
    }
  }, [activeStore, contestId])

  const status = contest ? getEffectiveStatus(contest, now) : "upcoming"

  useEffect(() => {
    if (!contest) return
    let alive = true
    setStandingsLoading(true)
    setStandingsError("")

    loadContestStandings(contest)
      .then((result) => {
        if (alive) setStandings(result)
      })
      .catch((error) => {
        console.error("Failed to load contest standings:", error)
        if (alive) setStandingsError("Couldn't load standings.")
      })
      .finally(() => {
        if (alive) setStandingsLoading(false)
      })

    return () => {
      alive = false
    }
  }, [contest])

  const publishedWeeks = standings?.weeks.filter((w) => w.published).length ?? 0
  const totalWeeks = standings?.weeks.length ?? 0
  const missingDetail =
    standings?.metricKey !== "bada" &&
    standings?.metricKey !== "score" &&
    standings?.usesScorecard &&
    standings.weeks.some((w) => w.published && !w.hasDetail)

  return (
    <main className="container">
      <div className="card">
        <div className="cardHeader leaderboardHeader">
          <div className="leaderboardHeaderActions leaderboardHeaderActionsLeft">
            <button
              type="button"
              onClick={() => navigate("/contest")}
              className="leaderboardHeaderAction"
            >
              ← Back
            </button>
          </div>

          <div className="leaderboardStoreSearchWrap">
            <div className="leaderboardStoreSearchInput flex items-center justify-center">
              Contest Leaderboard
            </div>
          </div>

          <div className="leaderboardHeaderActions leaderboardHeaderActionsRight">
            <button type="button" className="leaderboardHeaderAction">
              Store {activeStore}
            </button>
          </div>
        </div>

        {loading ? (
          <div style={{ textAlign: "center", padding: 56 }}>
            <div style={{ fontWeight: 900, fontSize: 20 }}>
              Loading contest leaderboard...
            </div>

            <div className="meta" style={{ marginTop: 8 }}>
              Checking Store {activeStore}.
            </div>
          </div>
        ) : contest ? (
          <>
            <div className="border-b border-[var(--stroke)] px-3 py-3">
  <div className="rounded-[1.3rem] border border-[var(--stroke)] bg-[color-mix(in_srgb,var(--card2)_42%,transparent)] p-2 shadow-sm">
    <div className="grid gap-2 lg:grid-cols-[1fr_420px] lg:items-center">
      <div className="flex min-h-[120px] flex-col justify-between rounded-[1.25rem] border border-[var(--stroke)] bg-[color-mix(in_srgb,var(--card)_72%,transparent)] p-4">
        <div>
                                  <h1 className="mb-5 text-4xl font-black tracking-tight text-[var(--text)] md:text-5xl">
            {contest.name}{" "}
            <span className="align-middle text-base font-black tracking-normal text-[var(--muted)] md:text-lg">
              {`(${contest.durationWeeks} week${contest.durationWeeks === 1 ? "" : "s"})`}
            </span>
          </h1>
          <div className="flex flex-wrap items-center gap-2">

            <span
              className={`inline-flex rounded-full border px-3 py-1 text-xs font-black uppercase tracking-[0.14em] ${getMetricBadge(
                contest.metric
              )}`}
            >
              {contest.metric}
            </span>

            <span
              className={`inline-flex rounded-full border px-3 py-1 text-xs font-black uppercase tracking-[0.14em] ${getStatusBadge(
                status
              )}`}
            >
              {formatStatus(status)}
            </span>
          </div>

         
        </div>
      </div>

      <div className="flex min-h-[130px] flex-col justify-center rounded-[1.25rem] border border-cyan-400/30 bg-cyan-500/10 p-4 text-left">
        <div className="text-sm font-black uppercase tracking-[0.18em] text-cyan-700">
          Contest Clock
        </div>

        <div className="mt-3 text-3xl font-black leading-none tracking-tight text-cyan-600 md:text-4xl">
          {getContestCountdown(contest, now)}
        </div>

        <div className="mt-2 text-sm font-bold text-[var(--muted)]">
          {formatDate(contest.startDate)} to {formatDate(contest.endDate)}
        </div>
      </div>
    </div>

    {contest.prizes.length > 0 ? (
      <div className="mt-3">
        <div className="mb-2 flex items-center justify-center gap-3">
          <div className="h-px flex-1 bg-[var(--stroke)]" />
          <div className="text-xs font-black uppercase tracking-[0.2em] text-[var(--muted)]">
            Prizes
          </div>
          <div className="h-px flex-1 bg-[var(--stroke)]" />
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[...contest.prizes]
            .sort((a, b) => a.place - b.place)
            .map((prize) => (
              <div
                key={prize.place}
                className="rounded-xl border border-[var(--stroke)] bg-[color-mix(in_srgb,var(--card)_78%,transparent)] px-2 py-2 text-center shadow-sm"
              >
                <div className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--muted)]">
                  Place #{prize.place}
                </div>

                <div className="mt-1 text-base font-black text-[var(--text)]">
                  {prize.prize}
                </div>
              </div>
            ))}
        </div>
      </div>
    ) : null}
  </div>
</div>

            {standings?.usesScorecard && totalWeeks > 0 ? (
              <div className="contestNote">
                Scorecards published: {publishedWeeks} of {totalWeeks} week
                {totalWeeks === 1 ? "" : "s"}. {contest.metric} standings update as each week&apos;s
                server scorecard (.tsv) is published.
                {missingDetail
                  ? " Some weeks were published without incidence detail; republish them from the .tsv upload."
                  : ""}
              </div>
            ) : null}

            <div className="tableWrap" aria-label="Contest leaderboard table">
              <table className="table">
                <thead>
                  <tr>
                    <th>Rank</th>
                    <th>Server</th>
                    <th style={{ textAlign: "right" }}>{contest.metric}</th>
                  </tr>
                </thead>

                <tbody>
                  {status === "upcoming" ? (
                    <tr>
                      <td colSpan={3} style={{ textAlign: "center", padding: 48 }}>
                        <div style={{ fontWeight: 900, fontSize: 18 }}>Standings start {formatDate(contest.startDate)}.</div>
                      </td>
                    </tr>
                  ) : standingsLoading && !standings ? (
                    <tr>
                      <td colSpan={3} style={{ textAlign: "center", padding: 48 }}>
                        <div className="meta">Loading standings...</div>
                      </td>
                    </tr>
                  ) : standingsError ? (
                    <tr>
                      <td colSpan={3} style={{ textAlign: "center", padding: 48 }}>
                        <div className="meta">{standingsError}</div>
                      </td>
                    </tr>
                  ) : !standings?.metricKey ? (
                    <tr>
                      <td colSpan={3} style={{ textAlign: "center", padding: 48 }}>
                        <div className="meta">This contest metric isn&apos;t supported yet.</div>
                      </td>
                    </tr>
                  ) : standings.rows.length === 0 ? (
                    <tr>
                      <td colSpan={3} style={{ textAlign: "center", padding: 48 }}>
                        <div className="meta">No servers on this team yet.</div>
                      </td>
                    </tr>
                  ) : (
                    standings.rows.map((row) => (
                      <tr
                        key={row.code}
                        className={
                          row.rank === 1 ? "rowTop" : row.rank === 2 ? "rowSecond" : row.rank === 3 ? "rowThird" : ""
                        }
                      >
                        <td>
                          <div className="rankPill">{row.rank ?? "–"}</div>
                        </td>
                        <td>
                          <div className="nameCell">
                            <div style={{ fontWeight: 900 }}>{row.name}</div>
                            {row.prize ? (
                              <div className="meta" style={{ whiteSpace: "normal" }}>
                                {status === "completed" ? "Wins" : "In line for"}: {row.prize}
                              </div>
                            ) : null}
                          </div>
                        </td>
                        <td style={{ textAlign: "right", fontWeight: 950 }}>{row.display}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div style={{ textAlign: "center", padding: 56 }}>
            <div style={{ fontWeight: 900, fontSize: 20 }}>
              Contest not found.
            </div>

            <div className="meta" style={{ marginTop: 8 }}>
              This contest may have been removed or belongs to another store.
            </div>

            <button
              type="button"
              onClick={() => navigate("/contest")}
              className="leaderboardHeaderAction"
              style={{ marginTop: 18 }}
            >
              Back to Contests
            </button>
          </div>
        )}
      </div>
    </main>
  )
}