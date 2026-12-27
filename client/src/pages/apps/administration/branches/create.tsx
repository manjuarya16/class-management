import { useState, useEffect, type FormEvent } from 'react';
import { FormStepFooter, FormStepSection as FormSection, FormStepTabs } from '@/components/FormStepWizard';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  LuArrowLeft,
  LuBuilding2,
  LuMapPin,
  LuUserRound,
  LuClock,

  LuSave,
  LuSparkles,
} from 'react-icons/lu';
import type { IconType } from 'react-icons';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import { showSuccess, showError, showWarning } from '@/utils/swal';
import type { Branch } from '@/interfaces/branchInterface';
import { useBranchStore } from '@/store';

const getBranches = (params?: { for_dropdown?: boolean; for_transfer?: boolean }) =>
  useBranchStore.getState().fetchBranches(params);
const createBranch = (data: Partial<Branch>) => useBranchStore.getState().createBranch(data);
const updateBranch = (id: string, data: Partial<Branch>) => useBranchStore.getState().updateBranch(id, data);

type FormSectionDefinition = {
  id: string;
  title: string;
  icon: IconType;
};

const formSections: FormSectionDefinition[] = [
  { id: 'branch-identity', title: '1. Branch Identity & Code', icon: LuBuilding2 },
  { id: 'branch-location', title: '2. Location & Campus Address', icon: LuMapPin },
  { id: 'branch-contact', title: '3. Campus Head & Official Contacts', icon: LuUserRound },
  { id: 'branch-capacity', title: '4. Capacity & Operations', icon: LuClock },
];

const inputClass =
  'mt-1 block w-full rounded-md border border-default-200 bg-white px-3 py-2 text-sm text-default-800 shadow-sm outline-none focus:border-primary focus:ring-0';

const BranchCreate = () => {
  const navigate = useNavigate();
  const { branchId } = useParams<{ branchId?: string }>();
  const isEditing = Boolean(branchId);

  const [activeSection, setActiveSection] = useState(formSections[0].id);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form Fields
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [city, setCity] = useState('Pune');
  const [state, setState] = useState('Maharashtra');
  const [pincode, setPincode] = useState('');
  const [capacity, setCapacity] = useState(250);
  const [operatingHours, setOperatingHours] = useState('08:00 AM - 08:00 PM');
  const [status, setStatus] = useState<'active' | 'inactive' | 'under_renovation' | 'closed'>('active');

  useEffect(() => {
    const init = async () => {
      if (isEditing && branchId) {
        setIsLoading(true);
        try {
          const list = await getBranches();
          const found = list.find(b => b.id === branchId);
          if (found) {
            setName(found.name);
            setCode(found.code || '');
            setContactPerson(found.contact_person || '');
            setPhone(found.phone || '');
            setEmail(found.email || '');
            setAddressLine(found.address_line || '');
            setCity(found.city || '');
            setState(found.state || '');
            setPincode(found.pincode || '');
            setCapacity(found.capacity || 200);
            setOperatingHours(found.operating_hours || '08:00 AM - 08:00 PM');
            setStatus((found.status as any) || 'active');
          } else {
            showError('Branch Not Found', 'Could not locate branch details.');
            navigate('/administration/branches');
          }
        } catch (err: unknown) {
          showError('Load Failed', err instanceof Error ? err.message : 'Error loading branch');
        } finally {
          setIsLoading(false);
        }
      } else {
        setCode(`BR-${Math.floor(100 + Math.random() * 900)}`);
      }
    };
    init();
  }, [isEditing, branchId, navigate]);

  const handleGenerateCode = () => {
    const prefix = name ? name.slice(0, 4).toUpperCase().replace(/[^A-Z]/g, '') : 'BR';
    const rand = Math.floor(100 + Math.random() * 900);
    setCode(`BR-${prefix || 'LOC'}-${rand}`);
  };

  const goToSection = (section: FormSectionDefinition) => {
    setActiveSection(section.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      showWarning('Branch Name Required', 'Please enter a valid branch or center name.');
      return;
    }
    if (name.trim().length > 150 || code.trim().length > 40 || contactPerson.trim().length > 150
      || addressLine.trim().length > 500 || city.trim().length > 100 || state.trim().length > 100
      || pincode.trim().length > 20 || operatingHours.trim().length > 100) {
      showWarning('Input Too Long', 'Please shorten the branch details to fit their field limits.');
      return;
    }
    if (phone.trim() && !/^[+()\d\s.-]{1,40}$/.test(phone.trim())) {
      showWarning('Invalid Phone Number', 'Use digits and standard phone punctuation such as +, spaces, parentheses, dots, or hyphens.');
      return;
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      showWarning('Invalid Email', 'Enter a valid email address.');
      return;
    }
    if (pincode.trim() && !/^[A-Za-z0-9 -]{1,20}$/.test(pincode.trim())) {
      showWarning('Invalid Postal Code', 'Use letters, numbers, spaces, or hyphens in the postal code.');
      return;
    }
    if (!Number.isInteger(Number(capacity)) || Number(capacity) < 10 || Number(capacity) > 1_000_000) {
      showWarning('Invalid Capacity', 'Enter a whole-number capacity between 10 and 1,000,000.');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload: Partial<Branch> = {
        name: name.trim(),
        code: code.trim() || undefined,
        contact_person: contactPerson.trim() || null,
        phone: phone.trim() || null,
        email: email.trim() || null,
        address_line: addressLine.trim() || null,
        city: city.trim() || null,
        state: state.trim() || null,
        pincode: pincode.trim() || null,
        capacity: Number(capacity) || 200,
        operating_hours: operatingHours.trim() || '08:00 AM - 08:00 PM',
        is_main: false,
        status,
      };

      if (isEditing && branchId) {
        await updateBranch(branchId, payload);
        showSuccess('Branch Updated', `Branch "${payload.name}" updated successfully.`);
      } else {
        await createBranch(payload);
        showSuccess('Branch Created', `New branch "${payload.name}" created successfully.`);
      }

      navigate('/administration/branches');
    } catch (err: unknown) {
      showError('Submission Failed', err instanceof Error ? err.message : 'Error saving branch');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <PageMeta title={isEditing ? 'Edit Branch | Administration' : 'Add New Branch | Administration'} />
      <main className="space-y-5">
        {/* Header with Breadcrumb and Actions */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center justify-end">
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/administration/branches"
              className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 shadow-sm transition hover:bg-default-50"
            >
              <LuArrowLeft className="size-4" />
              Back to List
            </Link>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleSubmit}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-primary/90 disabled:opacity-50"
            >
              <LuSave className="size-4" />
              {isSubmitting ? 'Saving...' : isEditing ? 'Update Branch Profile' : 'Save Branch'}
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="py-20 text-center text-sm text-default-500">Loading branch information...</div>
        ) : (
          <div className="space-y-4">
            <FormStepTabs
              sections={formSections}
              activeSection={activeSection}
              onSelect={goToSection}
            />

            {/* Main Form Body */}
            <form onSubmit={handleSubmit} className="min-w-0">
              {/* SECTION 1: IDENTITY & CODE */}
              {activeSection === formSections[0].id && (
              <FormSection id="branch-identity" title="1. Branch Identity & Code" icon={LuBuilding2}>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-default-700">
                      Branch / Center Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={150}
                      value={name}
                      onChange={e => setName(e.target.value)}
                      placeholder="e.g. Kothrud Academic Center"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-semibold text-default-700">Branch Code</label>
                      <button
                        type="button"
                        onClick={handleGenerateCode}
                        className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-primary hover:underline"
                      >
                        <LuSparkles className="size-3" /> Auto Generate
                      </button>
                    </div>
                    <input
                      type="text"
                      maxLength={40}
                      value={code}
                      onChange={e => setCode(e.target.value.toUpperCase())}
                      placeholder="e.g. BR-KOTH-01"
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Operating Status</label>
                    <SearchableSelect
                      value={status}
                      onChange={e => setStatus(e.target.value as any)}
                      className={inputClass}
                    >
                      <option value="active">Active (Fully Operational)</option>
                      <option value="inactive">Inactive</option>
                      <option value="under_renovation">Under Renovation</option>
                      <option value="closed">Closed</option>
                    </SearchableSelect>
                  </div>
                </div>
                <FormStepFooter sections={formSections} stepIndex={0} onSelect={goToSection} />
              </FormSection>
              )}

              {/* SECTION 2: LOCATION & ADDRESS */}
              {activeSection === formSections[1].id && (
              <FormSection id="branch-location" title="2. Location & Campus Address" icon={LuMapPin}>
                <div>
                  <label className="block text-xs font-semibold text-default-700">Campus Street Address</label>
                  <textarea
                    rows={2}
                  maxLength={500}
                    value={addressLine}
                    onChange={e => setAddressLine(e.target.value)}
                    placeholder="e.g. 2nd Floor, Karve Road, Near Metro Station"
                    className={inputClass}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-default-700">City</label>
                    <input
                      type="text"
                      maxLength={100}
                      value={city}
                      onChange={e => setCity(e.target.value)}
                      placeholder="Pune"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-default-700">State / Province</label>
                    <input
                      type="text"
                      maxLength={100}
                      value={state}
                      onChange={e => setState(e.target.value)}
                      placeholder="Maharashtra"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Postal / ZIP Code</label>
                    <input
                      type="text"
                      maxLength={20}
                      value={pincode}
                      onChange={e => setPincode(e.target.value)}
                      placeholder="411038"
                      className={inputClass}
                    />
                  </div>
                </div>
                <FormStepFooter sections={formSections} stepIndex={1} onSelect={goToSection} />
              </FormSection>
              )}

              {/* SECTION 3: CAMPUS HEAD & CONTACTS */}
              {activeSection === formSections[2].id && (
              <FormSection id="branch-contact" title="3. Campus Head & Official Contacts" icon={LuUserRound}>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Campus Director / Head</label>
                    <input
                      type="text"
                      maxLength={150}
                      value={contactPerson}
                      onChange={e => setContactPerson(e.target.value)}
                      placeholder="e.g. Prof. Sunita Deshmukh"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Official Phone Number</label>
                    <input
                      type="tel"
                      maxLength={40}
                      value={phone}
                      onChange={e => setPhone(e.target.value)}
                      placeholder="+91 98230 44556"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Official Campus Email</label>
                    <input
                      type="email"
                      maxLength={254}
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      placeholder="kothrud@classroom.edu"
                      className={inputClass}
                    />
                  </div>
                </div>
                <FormStepFooter sections={formSections} stepIndex={2} onSelect={goToSection} />
              </FormSection>
              )}

              {/* SECTION 4: CAPACITY & OPERATIONS */}
              {activeSection === formSections[3].id && (
              <FormSection id="branch-capacity" title="4. Capacity & Operations" icon={LuClock}>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Total Student / Seat Capacity</label>
                    <input
                      type="number"
                      min={10}
                      max={1000000}
                      step={1}
                      value={capacity}
                      onChange={e => setCapacity(Number(e.target.value))}
                      className={inputClass}
                    />
                    <p className="text-[11px] text-default-500 mt-1">Configures maximum concurrent student enrollment.</p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-default-700">Operating Hours</label>
                    <input
                      type="text"
                      maxLength={100}
                      value={operatingHours}
                      onChange={e => setOperatingHours(e.target.value)}
                      placeholder="08:00 AM - 08:00 PM"
                      className={inputClass}
                    />
                  </div>
                </div>
                <FormStepFooter
                  sections={formSections}
                  stepIndex={3}
                  onSelect={goToSection}
                  finalActions={
                    <>
                      <Link
                        to="/administration/branches"
                        className="rounded-lg border border-default-200 bg-white px-5 py-2 text-sm font-medium text-default-700 shadow-xs hover:bg-default-50 transition"
                      >
                        Cancel
                      </Link>
                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="rounded-lg bg-primary px-5 py-2 text-sm font-medium text-white shadow-xs hover:bg-primary/90 disabled:opacity-50 transition flex items-center gap-1.5"
                      >
                        <LuSave className="size-4" />
                        {isSubmitting ? 'Saving...' : isEditing ? 'Update Branch Profile' : 'Save & Publish Branch'}
                      </button>
                    </>
                  }
                />
              </FormSection>
              )}
            </form>
          </div>
        )}
      </main>
    </>
  );
};

export default BranchCreate;
