import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import axios from 'axios';
import { ArrowLeft, CircleAlert, Pencil, RefreshCw } from 'lucide-react';
import PageMeta from '@/components/PageMeta';
import type { InstitutionDetail } from '@/interfaces/institutionDetail';
import type { InstitutionDetailResponse } from '@/interfaces/institutionDetailResponse';
import SuperAdminLayout from '@/layouts/SuperAdminLayout';
import superAdminApi from '@/services/superAdminApi';

const formatDate = (date: string | null | undefined): string => {
  if (!date) return '—';
  const parsedDate = new Date(date);
  return Number.isNaN(parsedDate.getTime())
    ? '—'
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(parsedDate);
};

const formatCurrency = (amount: string, currency: string): string => {
  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount)) return '—';
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(numericAmount);
  } catch {
    return `${currency} ${numericAmount.toFixed(2)}`;
  }
};

const Detail = ({ label, value }: { label: string; value: string | number | null | undefined }) => (
  <div>
    <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
    <dd className="mt-1 break-words text-sm text-slate-900">
      {value === null || value === undefined || value === '' ? '—' : value}
    </dd>
  </div>
);

const InstitutionView = () => {
  const { id } = useParams();
  const [institution, setInstitution] = useState<InstitutionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadInstitution = useCallback(async () => {
    if (!id) {
      setError('Institution ID is missing.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const { data } = await superAdminApi.get<InstitutionDetailResponse>(
        `/admin/institutions/${id}`
      );
      if (!data.success || !data.data) {
        throw new Error(data.message || 'The server returned invalid institution details.');
      }
      setInstitution(data.data);
    } catch (loadError: unknown) {
      setError(
        axios.isAxiosError<InstitutionDetailResponse>(loadError)
          ? loadError.response?.data?.message || 'Unable to load the institution.'
          : loadError instanceof Error
            ? loadError.message
            : 'Unable to load the institution.'
      );
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadInstitution();
  }, [loadInstitution]);

  const statusClass =
    institution?.status.toLowerCase() === 'active'
      ? 'bg-emerald-50 text-emerald-700'
      : 'bg-amber-50 text-amber-700';

  return (
    <>
      <PageMeta title={institution?.name || 'View Institution'} />
      <SuperAdminLayout activeSection="institutions">
        <div className="mx-auto max-w-5xl">
          <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <Link
                className="mb-4 inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-primary"
                to="/super-admin"
              >
                <ArrowLeft aria-hidden="true" className="size-4" />
                Back to institutions
              </Link>
              <p className="text-sm font-medium text-primary">Institution management</p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">
                Institution details
              </h1>
            </div>
            {institution && (
              <Link
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-600"
                to={`/super-admin/institutions/${institution.id}/edit`}
              >
                <Pencil aria-hidden="true" className="size-4" />
                Edit institution
              </Link>
            )}
          </div>

          {error && (
            <div
              className="mb-6 flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 sm:flex-row sm:items-center sm:justify-between"
              role="alert"
            >
              <span className="flex items-start gap-2">
                <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                {error}
              </span>
              <button
                className="inline-flex shrink-0 items-center gap-2 font-semibold underline underline-offset-2"
                onClick={() => void loadInstitution()}
                type="button"
              >
                <RefreshCw aria-hidden="true" className="size-4" />
                Try again
              </button>
            </div>
          )}

          {loading ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-600">
              Loading institution details…
            </div>
          ) : institution ? (
            <div className="space-y-5">
              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
                  {institution.logo_url && (
                    <img
                      alt={`${institution.name} logo`}
                      className="size-20 rounded-xl border border-slate-100 object-contain p-2"
                      src={institution.logo_url}
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-3">
                      <h2 className="text-xl font-semibold text-slate-950">{institution.name}</h2>
                      <span className={`rounded-full px-3 py-1 text-xs font-medium ${statusClass}`}>
                        {institution.status}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-slate-500">
                      {institution.institute_type} · {institution.slug}
                    </p>
                    {institution.tagline && (
                      <p className="mt-3 text-sm text-slate-700">{institution.tagline}</p>
                    )}
                  </div>
                </div>
                <dl className="mt-6 grid gap-5 border-t border-slate-100 pt-5 sm:grid-cols-2 lg:grid-cols-3">
                  <Detail label="Email" value={institution.email} />
                  <Detail label="Phone" value={institution.phone} />
                  <Detail label="Website" value={institution.website} />
                  <Detail label="Established" value={institution.established_year} />
                  <Detail label="Registration number" value={institution.registration_no} />
                  <Detail label="Created" value={formatDate(institution.created_at)} />
                  <Detail label="Last updated" value={formatDate(institution.updated_at)} />
                </dl>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="font-semibold text-slate-900">Institution profile</h2>
                <dl className="mt-5 grid gap-5 sm:grid-cols-2">
                  <Detail label="Institution head" value={institution.head_name} />
                  <Detail label="About" value={institution.about} />
                  <Detail label="Vision and mission" value={institution.vision_mission} />
                  <Detail label="Head's message" value={institution.head_message} />
                  <Detail label="Banner URL" value={institution.banner_url} />
                </dl>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="font-semibold text-slate-900">Subscription and billing</h2>
                <div className="mt-5 grid gap-5 lg:grid-cols-2">
                  <section className="rounded-xl border border-slate-200 p-4">
                    <h3 className="text-sm font-semibold text-slate-800">Current platform package</h3>
                    {institution.billing?.subscription ? (
                      <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                        <Detail label="Package" value={institution.billing.subscription.package_name} />
                        <Detail label="Package code" value={institution.billing.subscription.package_code} />
                        <Detail label="Status" value={institution.billing.subscription.status} />
                        <Detail
                          label="Price"
                          value={formatCurrency(institution.billing.subscription.amount, institution.billing.subscription.currency)}
                        />
                        <Detail label="Billing interval" value={institution.billing.subscription.billing_interval} />
                        <Detail label="Starts" value={formatDate(institution.billing.subscription.starts_at)} />
                        <Detail label="Expires" value={formatDate(institution.billing.subscription.ends_at)} />
                        <Detail label="Trial expires" value={formatDate(institution.billing.subscription.trial_ends_at)} />
                      </dl>
                    ) : (
                      <p className="mt-3 text-sm text-slate-500">No platform subscription is assigned.</p>
                    )}
                  </section>

                  <section className="rounded-xl border border-slate-200 p-4">
                    <h3 className="text-sm font-semibold text-slate-800">Latest payment</h3>
                    {institution.billing?.latest_payment ? (
                      <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                        <Detail label="Invoice number" value={institution.billing.latest_payment.invoice_number} />
                        <Detail
                          label="Amount"
                          value={formatCurrency(institution.billing.latest_payment.amount, institution.billing.latest_payment.currency)}
                        />
                        <Detail label="Status" value={institution.billing.latest_payment.status} />
                        <Detail label="Payment method" value={institution.billing.latest_payment.payment_method} />
                        <Detail label="Reference" value={institution.billing.latest_payment.reference_number} />
                        <Detail label="Invoice date" value={formatDate(institution.billing.latest_payment.created_at)} />
                        <Detail label="Due date" value={formatDate(institution.billing.latest_payment.due_date)} />
                        <Detail label="Paid date" value={formatDate(institution.billing.latest_payment.paid_at)} />
                      </dl>
                    ) : (
                      <p className="mt-3 text-sm text-slate-500">No payment records found.</p>
                    )}
                  </section>
                </div>

                <section className="mt-5 rounded-xl border border-slate-200 p-4">
                  <h3 className="text-sm font-semibold text-slate-800">Latest package payment plan</h3>
                  {institution.billing?.package_plan ? (
                    <>
                      <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <Detail label="Package" value={institution.billing.package_plan.package_name} />
                        <Detail label="Status" value={institution.billing.package_plan.status} />
                        <Detail
                          label="Total"
                          value={formatCurrency(institution.billing.package_plan.total_amount, institution.billing.package_plan.currency)}
                        />
                        <Detail
                          label="Installments paid"
                          value={`${institution.billing.package_plan.paid_installments} / ${institution.billing.package_plan.installment_count}`}
                        />
                        <Detail label="Created" value={formatDate(institution.billing.package_plan.created_at)} />
                        <Detail label="Activated" value={formatDate(institution.billing.package_plan.activated_at)} />
                      </dl>
                      {institution.billing.package_plan.installments.length > 0 && (
                        <div className="mt-5 overflow-x-auto rounded-lg border border-slate-200">
                          <table className="w-full min-w-[700px] text-left text-sm">
                            <thead className="bg-default-100 text-default-700">
                              <tr>
                                <th className="px-3 py-2.5 font-semibold">Invoice</th>
                                <th className="px-3 py-2.5 font-semibold">Installment</th>
                                <th className="px-3 py-2.5 font-semibold">Amount</th>
                                <th className="px-3 py-2.5 font-semibold">Status</th>
                                <th className="px-3 py-2.5 font-semibold">Due date</th>
                                <th className="px-3 py-2.5 font-semibold">Paid date</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-default-200">
                              {institution.billing.package_plan.installments.map((installment) => (
                                <tr key={installment.id}>
                                  <td className="px-3 py-2.5 text-slate-900">{installment.invoice_number}</td>
                                  <td className="px-3 py-2.5 text-slate-600">
                                    {installment.installment_number} of {institution.billing?.package_plan?.installment_count}
                                  </td>
                                  <td className="px-3 py-2.5 text-slate-600">
                                    {formatCurrency(installment.amount, installment.currency)}
                                  </td>
                                  <td className="px-3 py-2.5 capitalize text-slate-600">{installment.status}</td>
                                  <td className="px-3 py-2.5 text-slate-600">{formatDate(installment.due_date)}</td>
                                  <td className="px-3 py-2.5 text-slate-600">{formatDate(installment.paid_at)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="mt-3 text-sm text-slate-500">No package payment plan found.</p>
                  )}
                </section>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="font-semibold text-slate-900">Social links and facilities</h2>
                <div className="mt-5 grid gap-6 sm:grid-cols-2">
                  <div>
                    <h3 className="text-sm font-medium text-slate-700">Social links</h3>
                    {Object.entries(institution.social_links || {}).length ? (
                      <ul className="mt-2 space-y-2 text-sm">
                        {Object.entries(institution.social_links || {}).map(([platform, url]) => (
                          <li className="break-all" key={platform}>
                            <span className="font-medium text-slate-700">{platform}: </span>
                            <span className="text-primary">{url}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-sm text-slate-500">No social links added.</p>
                    )}
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-slate-700">Facilities</h3>
                    {institution.facilities.length ? (
                      <ul className="mt-2 space-y-2 text-sm text-slate-600">
                        {institution.facilities.map((facility, index) => (
                          <li key={`${facility.name}-${index}`}>
                            <span className="font-medium text-slate-800">{facility.name}</span>
                            {facility.description ? ` — ${facility.description}` : ''}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-sm text-slate-500">No facilities added.</p>
                    )}
                  </div>
                </div>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="font-semibold text-slate-900">Gallery and achievements</h2>
                <div className="mt-5 grid gap-6 sm:grid-cols-2">
                  <div>
                    <h3 className="text-sm font-medium text-slate-700">Gallery</h3>
                    {institution.gallery.length ? (
                      <ul className="mt-2 space-y-2 text-sm text-slate-600">
                        {institution.gallery.map((item, index) => (
                          <li className="break-all" key={`${item.url}-${index}`}>
                            <span className="font-medium text-slate-800">{item.type}: </span>
                            {item.url.startsWith('data:image/') ? (
                              <img
                                alt={item.caption || `Gallery image ${index + 1}`}
                                className="mt-2 max-h-48 rounded-lg border border-slate-200 object-contain"
                                src={item.url}
                              />
                            ) : (
                              item.url
                            )}
                            {item.caption && <span className="mt-1 block">{item.caption}</span>}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-sm text-slate-500">No gallery items added.</p>
                    )}
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-slate-700">Achievements</h3>
                    {institution.achievements.length ? (
                      <ul className="mt-2 space-y-2 text-sm text-slate-600">
                        {institution.achievements.map((achievement, index) => (
                          <li key={`${achievement.title}-${index}`}>
                            {achievement.title}
                            {achievement.year ? ` (${achievement.year})` : ''}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-sm text-slate-500">No achievements added.</p>
                    )}
                  </div>
                </div>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="font-semibold text-slate-900">Recognitions and approvals</h2>
                {institution.recognitions.length ? (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[640px] text-left text-sm">
                      <thead className="bg-default-100 text-sm text-default-700">
                        <tr>
                          <th className="px-3 py-3 font-semibold">Type</th>
                          <th className="px-3 py-3 font-semibold">Body</th>
                          <th className="px-3 py-3 font-semibold">Reference</th>
                          <th className="px-3 py-3 font-semibold">Validity</th>
                          <th className="px-3 py-3 font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-default-200">
                        {institution.recognitions.map((recognition, index) => (
                          <tr key={`${recognition.body_name}-${index}`}>
                            <td className="px-3 py-3 capitalize text-slate-600">
                              {recognition.kind}
                            </td>
                            <td className="px-3 py-3 text-slate-900">
                              {recognition.body_name}
                              {recognition.body_type && (
                                <span className="ml-1 text-xs text-slate-500">
                                  ({recognition.body_type})
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-3 text-slate-600">
                              {recognition.reference_no || '—'}
                            </td>
                            <td className="px-3 py-3 text-slate-600">
                              {recognition.valid_from || recognition.valid_to
                                ? `${recognition.valid_from || '—'} to ${recognition.valid_to || '—'}`
                                : '—'}
                            </td>
                            <td className="px-3 py-3 text-slate-600">
                              {recognition.is_active ? 'Active' : 'Inactive'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-slate-500">No recognitions added.</p>
                )}
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="font-semibold text-slate-900">Other settings</h2>
                {Object.entries(institution.settings || {}).length ? (
                  <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                    {Object.entries(institution.settings || {}).map(([key, value]) => (
                      <Detail
                        key={key}
                        label={key}
                        value={typeof value === 'string' ? value : JSON.stringify(value)}
                      />
                    ))}
                  </dl>
                ) : (
                  <p className="mt-2 text-sm text-slate-500">No additional settings.</p>
                )}
              </section>
            </div>
          ) : null}
        </div>
      </SuperAdminLayout>
    </>
  );
};

export default InstitutionView;
