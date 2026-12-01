import { AUTH_COPY } from "@/features/auth/constants/auth-copy";

export const SETTINGS_COPY = {
  title: AUTH_COPY.settings,
  yourAccount: "Your account",
  account: {
    title: "Security",
    signInWith: "Sign in with",
    current: "This device",
    methods: {
      email: "Email",
      google: "Google",
      passkey: "Passkey",
      emailAndGoogle: "Email and Google",
    },
    passkeyAdded: (date: string, where: string | null) =>
      where ? `${where}, added ${date}` : `Added ${date}`,
    passkeyUsed: (date: string, where: string | null) =>
      where ? `${where}, last used ${date}` : `Last used ${date}`,
    addPasskey: "Add a passkey",
    passkeyHint: "Use your face, fingerprint or PIN instead of a code.",
    passkeyFailed: "The passkey was not added. Try again.",
    passkeyDone: "Passkey added",
    remove: "Remove",
    removeLabel: (name: string) => `Remove ${name}`,
    namedOn: (name: string, where: string) => `${name}, ${where}`,
    removeTitle: "Remove this passkey?",
    removeBody:
      "You won't sign in to Forwend with it anymore, and your password manager stops offering it.",
    keep: "Keep it",
    removed: "Passkey removed",
    removeFailed: "The passkey was not removed. Try again.",
    onlyWay: "It's your only way to sign in. Add another first.",
    twoStepPasskey: "Two-step uses this passkey. Remove it from two-step first.",
    twoStepBadge: "Two-step",
    twoStep: "Two-step verification",
    twoStepNote: "Confirms each send and each key export.",
    twoStepOn: "On",
    setUp: "Set up",
    addMethod: (name: string) => `Add ${name.toLowerCase()}`,
    passkeyMethodHint: "Face, fingerprint or PIN",
    appMethodHint: "Codes from an authenticator app",
    twoStepNeeded: "Needed to send money or export a key.",
    removeMethodTitle: (name: string) => `Remove ${name.toLowerCase()} from two-step?`,
    removeMethodLeft: (other: string) =>
      `You'll confirm sends and key exports with your ${other.toLowerCase()} instead.`,
    turnOffRequired: "You won't be able to send money or export a key until you set it up again.",
    turnOffOptional:
      "It's your only method: sends and key exports will ask for an emailed code instead.",
    keepOn: "Keep it",
    methodRemoved: (name: string) => `${name} removed from two-step`,
    turnOffFailed: "It's still on. Try again.",
    device: "Sessions",
    signOut: "Sign out",
    everywhere: "Sign out of all devices",
  },
  wallet: {
    title: "Wallet",
    addressNote: "One address on every network.",
    yourAddress: "This profile's address",
    exportHint:
      "Use this wallet in another app, such as MetaMask. Privy shows the key on its own page; Forwend never sees it.",
    export: "Export private key",
    setUpMfa: "To export a key, set up a passkey and an authenticator app once.",
    warningTitle: "Export this wallet's private key?",
    warningBody:
      "Anyone with this key controls this wallet and its money. Never share it. Forwend can't undo an export or recover a key.",
    cancel: "Cancel",
    show: "Show the key",
    failed: "The export page didn't open. Try again.",
    noWallet: "This profile's wallet isn't ready yet.",
  },
} as const;
