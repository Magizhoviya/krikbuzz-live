import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export function OverRunsChart({ innings = [] }) {
  const current = innings[innings.length - 1];
  const data = (current?.overSummaries || []).map((item) => ({
    over: String(item.over),
    runs: item.runs,
    wickets: item.wickets,
  }));

  return (
    <div className="border-t border-rule pt-4 md:border-t-0 md:pt-0">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="font-score text-sm font-semibold uppercase tracking-wider text-muted">
          Runs per over {current ? `(${current.battingTeam})` : ''}
        </h3>
        <span className="flex items-center gap-2 text-[10px] uppercase tracking-wider text-muted">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-sm bg-accent" /> Normal
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-sm bg-wicket" /> Wicket over
          </span>
        </span>
      </div>

      {data.length === 0 ? (
        <div className="flex h-36 items-center justify-center border border-dashed border-rule text-xs text-muted">
          Over chart appears after the first over starts
        </div>
      ) : (
        <div className="h-44 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 6, right: 6, left: -24, bottom: 0 }}>
              <CartesianGrid stroke="#1E2A3F" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="over"
                tick={{ fill: '#94A3B8', fontSize: 11 }}
                axisLine={{ stroke: '#1E2A3F' }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: '#94A3B8', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: 'rgba(56, 189, 248, 0.08)' }}
                contentStyle={{
                  backgroundColor: '#101827',
                  border: '1px solid #1E2A3F',
                  borderRadius: '4px',
                  fontSize: '12px',
                  color: '#F8FAFC',
                }}
                formatter={(value, _name, item) => [
                  `${value} runs${item.payload.wickets ? `, ${item.payload.wickets} wkt` : ''}`,
                  `Over ${item.payload.over}`,
                ]}
              />
              <Bar dataKey="runs" radius={[3, 3, 0, 0]} maxBarSize={24}>
                {data.map((entry) => (
                  <Cell
                    key={`over-${entry.over}`}
                    fill={entry.wickets > 0 ? '#F43F5E' : '#38BDF8'}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
