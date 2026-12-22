import type { Profile } from "@/features/profiles/types/profile";

export interface AppSession {
  profile: Profile;
  profiles: Profile[];
  /** Opens the profile at href, or at its overview. */
  chooseProfile: (profileId: string, href?: string) => void;
  openReceive: () => void;
  openSend: (() => void) | null; // null when the role can't move money
  openTransfer: (() => void) | null;
  openRequest: () => void;
  signOut: () => Promise<void>;
}
