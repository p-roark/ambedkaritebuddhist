'use client';

import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useFeature } from '@/lib/use-feature';
import { PROVINCE_OPTIONS, RESIDENCY_STATUS_OPTIONS } from '@/lib/registration-config';
import { AddressSearch } from '@/components/auth/address-search';

type Profile = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  phone: string | null;
  altPhone: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  province: string | null;
  postalCode: string | null;
  residencyStatus: string | null;
  education: string | null;
  interests: string | null;
  notes: string | null;
  /** Null for admins who were let in without the registration form */
  registrationCompletedAt?: string | null;
};

type FamilyMember = {
  id: string;
  userId: string;
  name: string;
  relationship: string;
  age: number | null;
  notes: string | null;
  email: string | null;
  inviteStatus: string;
  linkedUserId: string | null;
};

const RELATIONSHIP_OPTIONS = [
  'Spouse',
  'Father',
  'Mother',
  'Son',
  'Daughter',
  'Brother',
  'Sister',
  'Grandparent',
  'Grandchild',
  'Other',
];

export default function ProfilePage() {
  const { data: session, status } = useSession();
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [showDetails, setShowDetails] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [familyMembers, setFamilyMembers] = useState<FamilyMember[]>([]);
  const familyEnabled = useFeature('family');
  // Street, city and province are filled from the address search; members whose
  // address isn't found can type it instead (it's then saved as not verified)
  const addressSearchEnabled = useFeature('addressLookup');
  const [manualAddress, setManualAddress] = useState(false);
  const addressLocked = addressSearchEnabled === true && !manualAddress;
  const lockedClass = addressLocked ? ' bg-slate-50 text-slate-700 cursor-not-allowed' : '';

  const [newMember, setNewMember] = useState({
    name: '',
    relationship: '',
    age: '',
    notes: '',
    email: '',
  });

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/auth/login');
  }, [status, router]);

  const loadData = async () => {
    const profileRes = await fetch('/api/profile', { cache: 'no-store' });
    if (!profileRes.ok) throw new Error('Failed to load profile');
    const profileData = (await profileRes.json()) as { profile: Profile };
    setProfile(profileData.profile);

    if (familyEnabled) {
      const familyRes = await fetch('/api/profile/family', { cache: 'no-store' });
      if (!familyRes.ok) throw new Error('Failed to load family members');
      const familyData = (await familyRes.json()) as { familyMembers: FamilyMember[] };
      setFamilyMembers(familyData.familyMembers);
    }
  };

  useEffect(() => {
    if (status !== 'authenticated' || familyEnabled === null) return;
    let alive = true;
    const run = async () => {
      try {
        await loadData();
      } catch (error) {
        console.error(error);
      } finally {
        if (alive) setLoading(false);
      }
    };
    void run();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, familyEnabled]);

  const saveProfile = async () => {
    if (!profile) return;
    setMessage('');
    const res = await fetch('/api/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profile),
    });
    const data = (await res.json()) as { error?: string; fieldErrors?: Record<string, string> };
    if (!res.ok) {
      const details = Object.values(data.fieldErrors ?? {}).join(' ');
      setMessage([data.error ?? 'Failed to save profile', details].filter(Boolean).join(' '));
      return;
    }
    setMessage('Profile saved.');
  };

  const addFamilyMember = async () => {
    if (!newMember.name.trim() || !newMember.relationship.trim()) {
      setMessage('Family member name and relationship are required.');
      return;
    }

    const res = await fetch('/api/profile/family', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: newMember.name.trim(),
        relationship: newMember.relationship.trim(),
        age: newMember.age ? Number(newMember.age) : null,
        notes: newMember.notes.trim(),
        email: newMember.email.trim() || undefined,
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setMessage(data.error ?? 'Failed to add family member');
      return;
    }

    setNewMember({ name: '', relationship: '', age: '', notes: '', email: '' });
    await loadData();
    setMessage('Family member added.');
  };

  const saveFamilyMember = async (member: FamilyMember) => {
    const res = await fetch('/api/profile/family', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(member),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setMessage(data.error ?? 'Failed to update family member');
      return;
    }
    setMessage('Family member updated.');
  };

  const removeFamilyMember = async (id: string) => {
    const res = await fetch('/api/profile/family', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setMessage(data.error ?? 'Failed to remove family member');
      return;
    }
    await loadData();
    setMessage('Family member removed.');
  };

  if (status === 'loading' || loading || !profile) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background-light">
      {/* Page Header */}
      <div
        className="py-12 md:py-16 relative overflow-hidden"
        style={{ background: 'linear-gradient(135deg, #2D4D9B 0%, #7F56D9 55%, #FF6B35 100%)' }}
      >
        <div className="absolute -top-16 -right-16 w-64 h-64 rounded-full bg-white/5" />
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center gap-5 relative z-10">
          {profile.image ? (
            <img
              src={profile.image}
              alt={profile.name}
              className="w-16 h-16 rounded-full object-cover ring-4 ring-white/30 flex-shrink-0"
            />
          ) : (
            <div className="w-16 h-16 rounded-full bg-white/20 flex items-center justify-center text-2xl font-bold text-white flex-shrink-0">
              {profile.name.charAt(0).toUpperCase()}
            </div>
          )}
          <div>
            <h1 className="text-2xl md:text-3xl font-bold text-white font-poppins">{profile.name}</h1>
            <p className="text-sm text-white/80 mt-0.5">
              {familyEnabled ? 'Manage your profile settings and family members' : 'Manage your profile settings'}
            </p>
          </div>
        </div>
      </div>

      {familyEnabled && session?.user?.pendingFamilyInvite && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-3">
          <div className="max-w-6xl mx-auto flex items-center gap-3 text-sm text-amber-800">
            <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M12 2a10 10 0 100 20A10 10 0 0012 2z" />
            </svg>
            <span>You&apos;ve been added as a family member.</span>
            <Link
              href={`/family/accept-invite?code=${session.user.pendingFamilyInvite}`}
              className="font-semibold underline hover:text-amber-900"
            >
              Click here to link your account
            </Link>
          </div>
        </div>
      )}

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {profile && profile.registrationCompletedAt === null && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 sm:p-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-amber-900">Complete your member registration</h2>
              <p className="mt-1 text-sm text-amber-900">
                You were let in without the registration form. Fill it in so your details and consent are on record, the same as every member.
              </p>
            </div>
            <Link
              href="/join?complete=1"
              className="shrink-0 inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-primary-blue text-white text-sm font-semibold hover:bg-primary-blue/90 focus:outline-none focus-visible:ring-4 focus-visible:ring-primary-saffron"
            >
              Complete my registration
            </Link>
          </div>
        )}

        <div className="bg-white rounded-2xl border border-background-gray shadow-sm p-6">
          <div className="mb-5">
            <h2 className="text-xl font-bold text-text-dark">Personal Details</h2>
            <p className="text-sm text-text-medium mt-0.5">Update your contact and profile information.</p>
          </div>

          {message && <p role="status" className="mt-3 text-sm text-primary-blue bg-blue-50 px-4 py-2 rounded-lg border border-blue-100">{message}</p>}

          <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="text-sm">
              <span className="mb-1 block font-medium text-slate-700">Full Name<span className="text-red-700" aria-hidden="true"> *</span></span>
              <input autoComplete="name" required value={profile.name ?? ''} onChange={(e) => setProfile({ ...profile, name: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-blue/30 focus:border-primary-blue transition-colors" />
            </label>
            <label className="text-sm">
              <span className="mb-1 block font-medium text-slate-700">Email</span>
              <input value={profile.email ?? ''} disabled className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm bg-slate-50 text-slate-400 cursor-not-allowed" />
            </label>
              <label className="text-sm">
                <span className="mb-1 block font-medium text-slate-700">Phone<span className="text-red-700" aria-hidden="true"> *</span></span>
                <input type="tel" autoComplete="tel" required value={profile.phone ?? ''} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-blue/30 focus:border-primary-blue transition-colors" />
              </label>
              <label className="text-sm">
                <span className="mb-1 block font-medium text-slate-700">Residency Status in Canada<span className="text-red-700" aria-hidden="true"> *</span></span>
                <select required value={profile.residencyStatus ?? ''} onChange={(e) => setProfile({ ...profile, residencyStatus: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-blue/30 focus:border-primary-blue transition-colors">
                  <option value="">Select residency status</option>
                  {RESIDENCY_STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </label>
              <div className="text-sm md:col-span-2">
                <AddressSearch
                  inputClassName="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-blue/30 focus:border-primary-blue transition-colors"
                  manualEntry={manualAddress}
                  onManualEntry={() => setManualAddress(true)}
                  onSelect={(address) => setProfile((prev) => prev && { ...prev, addressLine1: address.addressLine1, city: address.city, province: address.province })}
                />
                {addressLocked && <p className="mt-1 text-text-medium">Street, city and province are filled in when you choose your address above, or type them after choosing “Type it in instead”.</p>}
              </div>
              <label className="text-sm md:col-span-2">
                <span className="mb-1 block font-medium text-slate-700">Street Address<span className="text-red-700" aria-hidden="true"> *</span></span>
                <input autoComplete="address-line1" required readOnly={addressLocked} value={profile.addressLine1 ?? ''} onChange={(e) => setProfile({ ...profile, addressLine1: e.target.value })} className={`w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-blue/30 focus:border-primary-blue transition-colors${lockedClass}`} />
              </label>
              <label className="text-sm md:col-span-2">
                <span className="mb-1 block font-medium text-slate-700">Apartment, unit, etc.</span>
                <input autoComplete="address-line2" value={profile.addressLine2 ?? ''} onChange={(e) => setProfile({ ...profile, addressLine2: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-blue/30 focus:border-primary-blue transition-colors" />
              </label>
              <label className="text-sm">
                <span className="mb-1 block font-medium text-slate-700">City<span className="text-red-700" aria-hidden="true"> *</span></span>
                <input autoComplete="address-level2" required readOnly={addressLocked} value={profile.city ?? ''} onChange={(e) => setProfile({ ...profile, city: e.target.value })} className={`w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-blue/30 focus:border-primary-blue transition-colors${lockedClass}`} />
              </label>
              <label className="text-sm">
                <span className="mb-1 block font-medium text-slate-700">Province / Territory<span className="text-red-700" aria-hidden="true"> *</span></span>
                <select autoComplete="address-level1" required disabled={addressLocked} value={profile.province ?? ''} onChange={(e) => setProfile({ ...profile, province: e.target.value })} className={`w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-blue/30 focus:border-primary-blue transition-colors${addressLocked ? lockedClass : ' bg-white'}`}>
                  <option value="">Select province or territory</option>
                  {PROVINCE_OPTIONS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                </select>
              </label>
              <label className="text-sm">
                <span className="mb-1 block font-medium text-slate-700">Postal Code<span className="text-red-700" aria-hidden="true"> *</span></span>
                <input autoComplete="postal-code" required value={profile.postalCode ?? ''} onChange={(e) => setProfile({ ...profile, postalCode: e.target.value.toUpperCase() })} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-blue/30 focus:border-primary-blue transition-colors" />
              </label>
          </div>

          <button
            type="button"
            onClick={() => setShowDetails((v) => !v)}
            aria-expanded={showDetails}
            className="mt-4 flex items-center gap-1.5 text-sm text-blue-600 hover:text-blue-800 font-medium"
          >
            <svg
              className={`w-4 h-4 transition-transform ${showDetails ? 'rotate-90' : ''}`}
              fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
            {showDetails ? 'Hide details' : 'More details'}
          </button>

          {showDetails && (
            <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="text-sm md:col-span-2">
                <span className="mb-1 block font-medium text-slate-700">Alternate Phone</span>
                <input type="tel" value={profile.altPhone ?? ''} onChange={(e) => setProfile({ ...profile, altPhone: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-blue/30 focus:border-primary-blue transition-colors" />
              </label>
              <label className="text-sm md:col-span-2">
                <span className="mb-1 block font-medium text-slate-700">Education</span>
                <input value={profile.education ?? ''} onChange={(e) => setProfile({ ...profile, education: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-blue/30 focus:border-primary-blue transition-colors" />
              </label>
              <label className="text-sm md:col-span-2">
                <span className="mb-1 block font-medium text-slate-700">Hobbies / Interests</span>
                <input value={profile.interests ?? ''} onChange={(e) => setProfile({ ...profile, interests: e.target.value })} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-blue/30 focus:border-primary-blue transition-colors" />
              </label>
              <label className="text-sm md:col-span-2">
                <span className="mb-1 block font-medium text-slate-700">Other Notes</span>
                <textarea value={profile.notes ?? ''} onChange={(e) => setProfile({ ...profile, notes: e.target.value })} rows={3} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-blue/30 focus:border-primary-blue transition-colors" />
              </label>
            </div>
          )}

          <div className="mt-5 flex justify-end">
            <button onClick={saveProfile} className="px-6 py-2.5 rounded-xl bg-primary-blue text-white text-sm font-bold hover:bg-primary-blue/90 transition-colors">
              Save Profile
            </button>
          </div>
        </div>

        {familyEnabled && (
        <div className="bg-white rounded-2xl border border-background-gray shadow-sm p-6">
          <h2 className="text-xl font-bold text-text-dark">Family Members</h2>
          <p className="text-sm text-text-medium mt-1">Add and manage family members for registrations and planning.</p>

          <div className="mt-4 rounded-xl border border-background-gray bg-background-light p-4">
            <h3 className="text-sm font-semibold text-text-dark mb-3">Add Family Member</h3>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <label className="text-sm">
                <span className="mb-1 block font-medium text-slate-700">Full Name</span>
                <input
                  value={newMember.name}
                  onChange={(e) => setNewMember((prev) => ({ ...prev, name: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-blue/30 focus:border-primary-blue transition-colors"
                />
              </label>
              <label className="text-sm">
                <span className="mb-1 block font-medium text-slate-700">Relationship</span>
                <select
                  value={newMember.relationship}
                  onChange={(e) => setNewMember((prev) => ({ ...prev, relationship: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-blue/30 focus:border-primary-blue transition-colors"
                >
                  <option value="">Select relationship</option>
                  {RELATIONSHIP_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm">
                <span className="mb-1 block font-medium text-slate-700">Age</span>
                <input
                  type="number"
                  min={0}
                  value={newMember.age}
                  onChange={(e) => setNewMember((prev) => ({ ...prev, age: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-blue/30 focus:border-primary-blue transition-colors"
                />
              </label>
              <label className="text-sm md:col-span-2">
                <span className="mb-1 block font-medium text-slate-700">Email (Optional — sends a link invite)</span>
                <input
                  type="email"
                  disabled={Boolean(newMember.age && Number(newMember.age) < 16)}
                  value={newMember.email}
                  onChange={(e) => setNewMember((prev) => ({ ...prev, email: e.target.value }))}
                  placeholder="family.member@email.com"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-blue/30 focus:border-primary-blue transition-colors disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
                />
              </label>
              <label className="text-sm md:col-span-2">
                <span className="mb-1 block font-medium text-slate-700">Notes (Optional)</span>
                <input
                  value={newMember.notes}
                  onChange={(e) => setNewMember((prev) => ({ ...prev, notes: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-blue/30 focus:border-primary-blue transition-colors"
                />
              </label>
              <div className="md:col-span-4 flex justify-end">
                <button onClick={addFamilyMember} className="px-6 py-2.5 bg-primary-blue text-white text-sm font-bold rounded-xl hover:bg-primary-blue/90 transition-colors">
                  Add Member
                </button>
              </div>
            </div>
          </div>

          <div className="mt-5 space-y-3">
            {familyMembers.map((member, idx) => (
              <div key={member.id} className="border border-background-gray rounded-2xl p-4 bg-white">
                <div className="flex items-center gap-2 mb-3">
                  {member.linkedUserId && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-green-700 bg-green-50 border border-green-200 px-2 py-0.5 rounded-full">
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                      Linked
                    </span>
                  )}
                  {!member.linkedUserId && member.inviteStatus === 'pending' && (
                    <span className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                      Invite Sent
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <label className="text-sm">
                    <span className="mb-1 block font-medium text-slate-700">Full Name</span>
                    <input
                      value={member.name}
                      onChange={(e) =>
                        setFamilyMembers((prev) =>
                          prev.map((m, i) => (i === idx ? { ...m, name: e.target.value } : m)),
                        )
                      }
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-blue/30 focus:border-primary-blue transition-colors"
                    />
                  </label>
                  <label className="text-sm">
                    <span className="mb-1 block font-medium text-slate-700">Relationship</span>
                    <select
                      value={member.relationship}
                      onChange={(e) =>
                        setFamilyMembers((prev) =>
                          prev.map((m, i) => (i === idx ? { ...m, relationship: e.target.value } : m)),
                        )
                      }
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-blue/30 focus:border-primary-blue transition-colors"
                    >
                      <option value="">Select relationship</option>
                      {RELATIONSHIP_OPTIONS.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-sm">
                    <span className="mb-1 block font-medium text-slate-700">Age</span>
                    <input
                      type="number"
                      min={0}
                      value={member.age ?? ''}
                      onChange={(e) =>
                        setFamilyMembers((prev) =>
                          prev.map((m, i) => (i === idx ? { ...m, age: e.target.value ? Number(e.target.value) : null } : m)),
                        )
                      }
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-blue/30 focus:border-primary-blue transition-colors"
                    />
                  </label>
                  <label className="text-sm md:col-span-2">
                    <span className="mb-1 block font-medium text-slate-700">Email (Optional — sends a link invite)</span>
                    <input
                      type="email"
                      disabled={Boolean(member.age && member.age < 16)}
                      value={member.email ?? ''}
                      onChange={(e) =>
                        setFamilyMembers((prev) =>
                          prev.map((m, i) => (i === idx ? { ...m, email: e.target.value || null } : m)),
                        )
                      }
                      placeholder="family.member@email.com"
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-blue/30 focus:border-primary-blue transition-colors disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
                    />
                  </label>
                  <label className="text-sm md:col-span-2">
                    <span className="mb-1 block font-medium text-slate-700">Notes (Optional)</span>
                    <input
                      value={member.notes ?? ''}
                      onChange={(e) =>
                        setFamilyMembers((prev) =>
                          prev.map((m, i) => (i === idx ? { ...m, notes: e.target.value } : m)),
                        )
                      }
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-blue/30 focus:border-primary-blue transition-colors"
                    />
                  </label>
                  <div className="md:col-span-4 flex gap-2 justify-end">
                    <button onClick={() => saveFamilyMember(member)} className="px-6 py-2.5 text-sm bg-primary-blue text-white rounded-xl font-bold hover:bg-primary-blue/90 transition-colors">
                      Save
                    </button>
                    <button onClick={() => removeFamilyMember(member.id)} className="px-6 py-2.5 text-sm bg-red-50 text-red-600 border border-red-100 rounded-xl font-bold hover:bg-red-100 transition-colors">
                      Remove
                    </button>
                  </div>
                </div>
              </div>
            ))}
            {familyMembers.length === 0 && <p className="text-sm text-slate-500">No family members added yet.</p>}
          </div>
        </div>
        )}
      </div>
    </div>
  );
}
