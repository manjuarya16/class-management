import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { LuArrowLeft, LuDownload, LuTrendingUp } from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { getEnquiryReports } from '@/store/enquiryStore';
import type { EnquiryReportsData } from '@/interfaces/enquiryInterface';

const formatSource = (src: string) =>
  (src || 'portal').replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

const EnquiryReportsPage = () => {
  const [reports, setReports] = useState<EnquiryReportsData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    getEnquiryReports()
      .then(setReports)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Unable to load reports'))
      .finally(() => setIsLoading(false));
  }, []);

  const exportCsv = () => {
    if (!reports) return;
    const rows = [
      ['Source', 'Total Enquiries', 'Converted', 'Lost', 'Conversion Rate (%)', 'Admissions Confirmed', 'Net Revenue (INR)'],
      ...reports.by_source.map((r) => [
        formatSource(r.source),
        r.total_enquiries,
        r.converted_enquiries,
        r.lost_enquiries,
        r.conversion_rate,
        r.admitted_count,
        r.collected_revenue,
      ]),
    ];
    const csv = rows.map((line) => line.map((c) => `"${String(c)}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `enquiry_source_report_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <PageMeta title="Enquiry & Source Reports" />
      <main className="space-y-5">
        <div className="flex flex-wrap items-center justify-end gap-3">
          <div className="flex gap-2">
            <button type="button" onClick={exportCsv} disabled={!reports} className="btn border border-default-200 bg-white text-default-700">
              <LuDownload className="me-1.5 size-4" />Export Source CSV
            </button>
            <Link to="/students/enquiry" className="btn bg-primary text-white">
              <LuArrowLeft className="me-1.5 size-4" />Back to Enquiries
            </Link>
          </div>
        </div>

        {isLoading ? (
          <div className="card p-10 text-center text-sm text-default-500">Generating conversion &amp; source analytics...</div>
        ) : error || !reports ? (
          <div className="card p-8 text-center text-sm text-rose-600">{error || 'No report data available.'}</div>
        ) : (
          <>
            {/* Summary Funnel Cards */}
            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="card p-4"><p className="text-xs text-default-500">Total Enquiries</p><p className="mt-1 text-2xl font-bold text-default-900">{reports.summary.total_enquiries}</p></div>
              <div className="card p-4"><p className="text-xs text-default-500">Converted to Admission</p><p className="mt-1 text-2xl font-bold text-emerald-600">{reports.summary.converted_count}</p></div>
              <div className="card p-4"><p className="text-xs text-default-500">Conversion Rate</p><p className="mt-1 text-2xl font-bold text-indigo-600">{reports.summary.conversion_rate}%</p></div>
              <div className="card p-4"><p className="text-xs text-default-500">Lost Enquiries</p><p className="mt-1 text-2xl font-bold text-rose-600">{reports.summary.lost_count}</p></div>
              <div className="card p-4"><p className="text-xs text-default-500">Due / Overdue Follow-ups</p><p className="mt-1 text-2xl font-bold text-amber-600">{reports.summary.due_today_count + reports.summary.overdue_count}</p></div>
            </section>

            {/* Funnel Stage Breakdown */}
            <section className="card p-5">
              <h2 className="mb-3 flex items-center gap-2 font-semibold text-default-800">
                <LuTrendingUp className="size-4 text-primary" /> Enquiry Conversion Funnel
              </h2>
              <div className="grid gap-3 sm:grid-cols-5 text-center">
                {[
                  ['New', reports.summary.new_count, 'bg-sky-50 text-sky-800'],
                  ['Contacted', reports.summary.contacted_count, 'bg-amber-50 text-amber-800'],
                  ['Interested', reports.summary.interested_count, 'bg-blue-50 text-blue-800'],
                  ['Converted', reports.summary.converted_count, 'bg-emerald-50 text-emerald-800'],
                  ['Lost', reports.summary.lost_count, 'bg-rose-50 text-rose-800'],
                ].map(([label, count, style]) => (
                  <div key={String(label)} className={`rounded-xl p-4 ${style}`}>
                    <p className="text-xs font-medium uppercase">{label}</p>
                    <p className="mt-1 text-xl font-bold">{count}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Source-wise Admission Report */}
            <section className="card p-5">
              <h2 className="mb-3 font-semibold text-default-800">Source-Wise Enquiry &amp; Admission Report</h2>
              <div className="overflow-x-auto rounded-lg border border-default-200">
                <table className="w-full text-start text-sm">
                  <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                    <tr>
                      <th className="px-3.5 py-2.5">Source</th>
                      <th className="px-3.5 py-2.5">Total Enquiries</th>
                      <th className="px-3.5 py-2.5">Converted</th>
                      <th className="px-3.5 py-2.5">Lost</th>
                      <th className="px-3.5 py-2.5">Conversion %</th>
                      <th className="px-3.5 py-2.5">Confirmed / Paid Admissions</th>
                      <th className="px-3.5 py-2.5">Net Fee Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-default-100 text-sm text-default-800">
                    {reports.by_source.map((row) => (
                      <tr key={row.source}>
                        <td className="px-3.5 py-2.5 font-medium">{formatSource(row.source)}</td>
                        <td className="px-3.5 py-2.5">{row.total_enquiries}</td>
                        <td className="px-3.5 py-2.5 text-emerald-700 font-medium">{row.converted_enquiries}</td>
                        <td className="px-3.5 py-2.5 text-rose-600">{row.lost_enquiries}</td>
                        <td className="px-3.5 py-2.5 font-semibold">{row.conversion_rate}%</td>
                        <td className="px-3.5 py-2.5">{row.admitted_count}</td>
                        <td className="px-3.5 py-2.5 font-semibold text-emerald-700">
                          ₹{Number(row.collected_revenue || 0).toLocaleString('en-IN')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <div className="grid gap-5 lg:grid-cols-2">
              <section className="card p-5">
                <h2 className="mb-3 font-semibold text-default-800">Counsellor Performance</h2>
                <div className="overflow-x-auto rounded-lg border border-default-200">
                  <table className="w-full text-start text-sm">
                    <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                      <tr>
                        <th className="px-3 py-2">Counsellor</th>
                        <th className="px-3 py-2">Assigned</th>
                        <th className="px-3 py-2">Converted</th>
                        <th className="px-3 py-2">Conv %</th>
                        <th className="px-3 py-2">Pending Follow-up</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-default-100 text-sm text-default-800">
                      {reports.by_counsellor.map((c) => (
                        <tr key={c.staff_id}>
                          <td className="px-3 py-2 font-medium">{c.staff_name}</td>
                          <td className="px-3 py-2">{c.total_assigned}</td>
                          <td className="px-3 py-2 text-emerald-700">{c.converted_count}</td>
                          <td className="px-3 py-2 font-semibold">{c.conversion_rate}%</td>
                          <td className="px-3 py-2 text-amber-700">{c.pending_followups}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="card p-5">
                <h2 className="mb-3 font-semibold text-default-800">Lost Reasons Breakdown</h2>
                {reports.lost_reasons.length === 0 ? (
                  <p className="text-sm text-default-500">No lost enquiries recorded yet.</p>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-default-200">
                    <table className="w-full text-start text-sm">
                      <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                        <tr>
                          <th className="px-3 py-2">Reason</th>
                          <th className="px-3 py-2 text-right">Count</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-default-100 text-sm text-default-800">
                        {reports.lost_reasons.map((r) => (
                          <tr key={r.reason}>
                            <td className="px-3 py-2">{r.reason}</td>
                            <td className="px-3 py-2 text-right font-semibold">{r.count}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          </>
        )}
      </main>
    </>
  );
};

export default EnquiryReportsPage;
