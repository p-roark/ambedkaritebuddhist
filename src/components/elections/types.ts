import type { ElectionWindow } from '@/lib/elections';
import type { RegistrationStatus } from '@/lib/registration';

export type ElectionPost = { id: string; title: string; description: string; seats: number };

export type ElectionView = {
  id: string;
  title: string;
  intro: string;
  thankYouMessage: string;
  opensAt: string;
  closesAt: string;
  opensAtText: string;
  closesAtText: string;
  window: ElectionWindow;
  completed: boolean;
  candidatesPublished: boolean;
  commissionersEmail: string;
};

export type MyNomination = {
  id: string;
  postTitle: string;
  fullName: string;
  email: string;
  ballotName: string;
  phone: string;
  city: string;
  about: string;
  goals: string;
  submittedAtToronto: string;
  photoUrl: string;
};

export type ElectionsResponse = {
  enabled: boolean;
  election: ElectionView | null;
  posts?: ElectionPost[];
  viewer?: {
    fullName?: string;
    email?: string;
    registrationStatus?: RegistrationStatus;
    isVoter?: boolean;
    isCommissioner: boolean;
  };
  nomination?: MyNomination | null;
};
