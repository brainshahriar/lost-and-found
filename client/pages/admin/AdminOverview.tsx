import { Link } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ArrowRight, Database, RefreshCw } from "lucide-react";
import { categoryLabel, type AdminOverview as Overview } from "@shared/api";
import { Button } from "@/components/ui/button";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  ChartCard,
  Banner,
  LoadingBlock,
  PageHeader,
  StatTile,
} from "@/components/admin/AdminUI";
import { useAdminQuery } from "@/lib/admin-api";
import { formatDate, formatRelative } from "@/lib/format";

/**
 * Chart colours. Lost/found follow the red/green identity the item cards use;
 * the pair was run through the dataviz palette validator (deutan ΔE 10.2, ≥ 8
 * target). Confirmed/rejected is blue/orange (ΔE 26.6). Undecided matches are
 * a neutral grey so the two decided outcomes stand out. Both sets sit below
 * 3:1 contrast for one hue, so every chart has a legend and a table view.
 */
const COLORS = {
  lost: "#ec4647",
  found: "#00b894",
  confirmed: "#257de0",
  rejected: "#f47230",
  pending: "#bdbdbd",
};

const INK = { tick: "#666666", grid: "#e7e7e7", axis: "#c2c2c2" };

const reportConfig = {
  lost: { label: "Lost", color: COLORS.lost },
  found: { label: "Found", color: COLORS.found },
} satisfies ChartConfig;

const outcomeConfig = {
  confirmed: { label: "Confirmed", color: COLORS.confirmed },
  rejected: { label: "Rejected", color: COLORS.rejected },
  pending: { label: "Pending", color: COLORS.pending },
} satisfies ChartConfig;

const axisProps = {
  tick: { fill: INK.tick, fontSize: 12 },
  tickLine: false,
  axisLine: { stroke: INK.axis },
} as const;

function shortDay(day: string): string {
  return new Date(`${day}T00:00:00`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });
}

function formatDuration(hours: number | null): string {
  if (hours === null) return "—";
  if (hours < 48) return `${hours.toFixed(1)} h`;
  return `${(hours / 24).toFixed(1)} days`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export default function AdminOverview() {
  const { data, error, loading, reload } = useAdminQuery<Overview>(
    "/api/admin/overview",
  );

  return (
    <>
      <PageHeader
        title="Overview"
        description="Live figures from the PostgreSQL database"
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={reload}
            disabled={loading}
          >
            <RefreshCw
              className={loading ? "w-4 h-4 mr-1 animate-spin" : "w-4 h-4 mr-1"}
            />
            Refresh
          </Button>
        }
      />

      {error && <Banner tone="error">{error}</Banner>}
      {!data && loading && <LoadingBlock />}
      {data && <OverviewBody data={data} />}
    </>
  );
}

function OverviewBody({ data }: { data: Overview }) {
  const { users, items, matches } = data;

  const categories = [...data.categories]
    .map((c) => ({
      ...c,
      label: categoryLabel(c.category),
      total: c.lost + c.found,
    }))
    .sort((a, b) => b.total - a.total);

  const reportsInWindow = data.dailyReports.reduce(
    (sum, d) => sum + d.lost + d.found,
    0,
  );

  return (
    <div className="space-y-6">
      {/* Headline + KPI row */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="bg-white rounded-xl border border-gray-200 p-5 col-span-2 lg:col-span-1 lg:row-span-2 flex flex-col justify-center">
          <p className="text-sm text-gray-500">Recovery rate</p>
          <p className="text-5xl font-semibold text-gray-900 mt-2">
            {items.recoveryRate}%
          </p>
          <p className="text-sm text-gray-500 mt-2">
            {items.resolved.toLocaleString()} of {items.total.toLocaleString()}{" "}
            reports recovered
          </p>
        </div>
        <StatTile
          label="Open lost reports"
          value={items.lost.toLocaleString()}
        />
        <StatTile
          label="Open found reports"
          value={items.found.toLocaleString()}
        />
        <StatTile
          label="Matches awaiting a decision"
          value={matches.pending.toLocaleString()}
          hint={`${matches.total.toLocaleString()} suggested in total`}
        />
        <StatTile
          label="Registered users"
          value={users.total.toLocaleString()}
          hint={`${users.admins} admin${users.admins === 1 ? "" : "s"} · ${users.suspended} suspended · ${users.googleLinked} with Google`}
        />
        <StatTile
          label="New reports, last 7 days"
          value={items.newLast7Days.toLocaleString()}
          hint={`${users.newLast7Days} new user${users.newLast7Days === 1 ? "" : "s"}`}
        />
        <StatTile
          label="Average time to recovery"
          value={formatDuration(matches.avgHoursToRecovery)}
          hint="From the lost report to its confirmed match"
        />
      </div>

      {/* Reports per day */}
      <ChartCard
        title="Reports filed per day, last 30 days"
        subtitle={`${reportsInWindow.toLocaleString()} reports in this period`}
        table={{
          columns: ["Day", "Lost", "Found"],
          rows: data.dailyReports.map((d) => [
            formatDate(d.day),
            d.lost,
            d.found,
          ]),
        }}
      >
        <ChartContainer
          config={reportConfig}
          className="aspect-auto h-64 w-full"
        >
          <BarChart
            data={data.dailyReports}
            margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
          >
            <CartesianGrid vertical={false} stroke={INK.grid} />
            <XAxis
              dataKey="day"
              {...axisProps}
              tickFormatter={shortDay}
              minTickGap={24}
              interval="preserveStartEnd"
            />
            <YAxis
              {...axisProps}
              axisLine={false}
              allowDecimals={false}
              width={40}
            />
            <ChartTooltip
              cursor={{ fill: "rgba(0,0,0,0.04)" }}
              content={
                <ChartTooltipContent
                  labelFormatter={(value) => formatDate(String(value))}
                />
              }
            />
            <ChartLegend content={<ChartLegendContent />} />
            <Bar
              isAnimationActive={false}
              dataKey="lost"
              stackId="reports"
              fill="var(--color-lost)"
              maxBarSize={18}
              stroke="#ffffff"
              strokeWidth={1}
            />
            <Bar
              isAnimationActive={false}
              dataKey="found"
              stackId="reports"
              fill="var(--color-found)"
              maxBarSize={18}
              stroke="#ffffff"
              strokeWidth={1}
              radius={[4, 4, 0, 0]}
            />
          </BarChart>
        </ChartContainer>
      </ChartCard>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Category breakdown */}
        <ChartCard
          title="Reports by category"
          subtitle="All time, largest first"
          table={{
            columns: ["Category", "Lost", "Found", "Recovered"],
            rows: categories.map((c) => [c.label, c.lost, c.found, c.resolved]),
          }}
        >
          <ChartContainer
            config={reportConfig}
            className="aspect-auto h-72 w-full"
          >
            <BarChart
              data={categories}
              layout="vertical"
              margin={{ top: 0, right: 12, left: 8, bottom: 0 }}
            >
              <CartesianGrid horizontal={false} stroke={INK.grid} />
              <XAxis type="number" {...axisProps} allowDecimals={false} />
              <YAxis
                type="category"
                dataKey="label"
                {...axisProps}
                width={92}
              />
              <ChartTooltip
                cursor={{ fill: "rgba(0,0,0,0.04)" }}
                content={<ChartTooltipContent />}
              />
              <ChartLegend content={<ChartLegendContent />} />
              <Bar
                isAnimationActive={false}
                dataKey="lost"
                stackId="cat"
                fill="var(--color-lost)"
                maxBarSize={18}
                stroke="#ffffff"
                strokeWidth={1}
              />
              <Bar
                isAnimationActive={false}
                dataKey="found"
                stackId="cat"
                fill="var(--color-found)"
                maxBarSize={18}
                stroke="#ffffff"
                strokeWidth={1}
                radius={[0, 4, 4, 0]}
              />
            </BarChart>
          </ChartContainer>
        </ChartCard>

        {/* Matcher evaluation */}
        <ChartCard
          title="Match scores by outcome"
          subtitle={
            `Threshold ${data.matchThreshold} · confirmed average ` +
            `${matches.avgConfirmedScore ?? "—"} · rejected average ${matches.avgRejectedScore ?? "—"}`
          }
          table={{
            columns: ["Score band", "Confirmed", "Rejected", "Pending"],
            rows: data.scoreBands.map((b) => [
              b.band,
              b.confirmed,
              b.rejected,
              b.pending,
            ]),
          }}
        >
          <ChartContainer
            config={outcomeConfig}
            className="aspect-auto h-72 w-full"
          >
            <BarChart
              data={data.scoreBands}
              margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
            >
              <CartesianGrid vertical={false} stroke={INK.grid} />
              <XAxis dataKey="band" {...axisProps} />
              <YAxis
                {...axisProps}
                axisLine={false}
                allowDecimals={false}
                width={40}
              />
              <ChartTooltip
                cursor={{ fill: "rgba(0,0,0,0.04)" }}
                content={
                  <ChartTooltipContent
                    labelFormatter={(value) => `Score ${value}`}
                  />
                }
              />
              <ChartLegend content={<ChartLegendContent />} />
              <Bar
                isAnimationActive={false}
                dataKey="confirmed"
                stackId="o"
                fill="var(--color-confirmed)"
                maxBarSize={24}
                stroke="#ffffff"
                strokeWidth={1}
              />
              <Bar
                isAnimationActive={false}
                dataKey="rejected"
                stackId="o"
                fill="var(--color-rejected)"
                maxBarSize={24}
                stroke="#ffffff"
                strokeWidth={1}
              />
              <Bar
                isAnimationActive={false}
                dataKey="pending"
                stackId="o"
                fill="var(--color-pending)"
                maxBarSize={24}
                stroke="#ffffff"
                strokeWidth={1}
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ChartContainer>
        </ChartCard>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="bg-white rounded-xl border border-gray-200 p-5 lg:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-semibold text-gray-900">
              Recent admin activity
            </h2>
            <Link
              to="/admin/activity"
              className="text-sm text-orange-700 hover:underline inline-flex items-center gap-1"
            >
              Full log <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {data.recentActions.length === 0 ? (
            <p className="text-sm text-gray-500 py-6 text-center">
              No admin actions yet. Changes made from this dashboard are
              recorded here.
            </p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {data.recentActions.map((action) => (
                <li
                  key={action.id}
                  className="py-2.5 flex items-start justify-between gap-4"
                >
                  <div className="min-w-0">
                    <p className="text-sm text-gray-900 truncate">
                      {action.summary}
                    </p>
                    <p className="text-xs text-gray-500">{action.adminEmail}</p>
                  </div>
                  <span className="text-xs text-gray-500 whitespace-nowrap">
                    {formatRelative(action.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-white rounded-xl border border-gray-200 p-5">
          <h2 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
            <Database className="w-4 h-4 text-gray-500" />
            Database
          </h2>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-gray-500">Engine</dt>
              <dd className="text-gray-900">{data.database.engine}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-gray-500">Size on disk</dt>
              <dd className="text-gray-900 tabular-nums">
                {formatBytes(data.database.sizeBytes)}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-gray-500">Reports</dt>
              <dd className="text-gray-900 tabular-nums">
                {items.total.toLocaleString()}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-gray-500">Matches</dt>
              <dd className="text-gray-900 tabular-nums">
                {matches.total.toLocaleString()}
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </div>
  );
}
