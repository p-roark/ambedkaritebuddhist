import { sendEmail } from '@/lib/email';
import { getOrgContact, resolveSender } from '@/lib/email-senders-server';
import { ctaButton, escapeHtml, infoRow, layout, multilineText, paragraph } from '@/lib/email-templates';
import { DECLARATIONS } from '@/lib/elections';

export type NominationEmailData = {
  id: string;
  electionTitle: string;
  postTitle: string;
  fullName: string;
  email: string;
  ballotName: string;
  phone: string;
  city: string;
  about: string;
  goals: string;
  submittedAtToronto: string;
};

function submissionHtml(n: NominationEmailData, { includePhone }: { includePhone: boolean }) {
  return `<table style="border-collapse:collapse;margin-bottom:16px">
      ${infoRow('Position', n.postTitle)}
      ${infoRow('Full name', n.fullName)}
      ${infoRow('Email', n.email)}
      ${infoRow('Name on ballot', n.ballotName)}
      ${includePhone ? infoRow('Phone', n.phone) : ''}
      ${infoRow('City or area', n.city)}
      ${infoRow('Submitted', n.submittedAtToronto)}
    </table>
    <h3 style="margin:16px 0 8px;font-size:15px">About you</h3>
    ${multilineText(n.about)}
    <h3 style="margin:16px 0 8px;font-size:15px">What you would like to work on for ABCC</h3>
    ${multilineText(n.goals)}
    <h3 style="margin:16px 0 8px;font-size:15px">Declarations (all confirmed)</h3>
    <ul style="margin:0 0 16px;padding-left:20px;font-size:14px;color:#374151">
      ${DECLARATIONS.map((d) => `<li style="margin-bottom:4px">${escapeHtml(d.text)}</li>`).join('')}
    </ul>
    <p style="margin:0 0 16px;font-size:14px;color:#374151">Photo: received.</p>`;
}

/** Copy of the nomination for the candidate, sent from the Elections address. */
export async function sendNominationCopyToCandidate(n: NominationEmailData, thankYouMessage: string) {
  const branding = await getOrgContact();
  return sendEmail('elections', {
    to: n.email,
    subject: `Your nomination: ${n.electionTitle}`,
    html: layout(
      branding,
      `<h2 style="margin:0 0 16px;font-size:18px">We received your nomination</h2>
      ${paragraph(`Jai Bhim ${n.fullName.split(' ')[0] || n.fullName},`)}
      ${paragraph(thankYouMessage || 'Thank you. The Election Commissioners will confirm your eligibility.')}
      ${paragraph('Here is a copy of what you submitted. To change or withdraw your nomination, reply to this email; changes go through the Election Commissioners.')}
      ${submissionHtml(n, { includePhone: true })}`,
    ),
  });
}

/** Copy for the Election Commissioners (the Elections address in Settings → Email). */
export async function sendNominationNoticeToCommissioners(n: NominationEmailData, origin: string) {
  const [branding, { address }] = await Promise.all([getOrgContact(), resolveSender('elections')]);
  const reviewUrl = `${origin.replace(/\/+$/, '')}/elections/review?nomination=${encodeURIComponent(n.id)}`;
  return sendEmail('elections', {
    to: address,
    replyTo: n.email,
    subject: `New nomination: ${n.ballotName} (${n.postTitle})`,
    html: layout(
      branding,
      `<h2 style="margin:0 0 16px;font-size:18px">New nomination: ${escapeHtml(n.electionTitle)}</h2>
      ${submissionHtml(n, { includePhone: true })}
      <p style="margin:24px 0 8px">${ctaButton(reviewUrl, 'Review nominations')}</p>
      <p style="margin:0;font-size:13px;color:#6B7280">The photo is on the review page. Replying to this email goes to ${escapeHtml(n.email)}.</p>`,
    ),
  });
}
